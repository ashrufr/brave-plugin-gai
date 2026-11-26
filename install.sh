#!/usr/bin/env bash
#
# Build and optionally install Google AI Selection Search for Chromium-based browsers.
#
# Usage:
#   ./install.sh                 # build and install for the first supported browser found
#   ./install.sh --crx-only      # only build google-ai-selection-search.crx
#   ./install.sh --browser brave
#   ./install.sh --key /path/to/key.pem --output /path/to/dir

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ ! -f manifest.json ]]; then
  echo "Run this script from the extension source directory." >&2
  exit 1
fi

BROWSER=""
KEY_PATH="$SCRIPT_DIR/key.pem"
OUTPUT_DIR="$SCRIPT_DIR"
CRX_ONLY=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --browser)
      BROWSER="$2"
      shift 2
      ;;
    --crx-only)
      CRX_ONLY=1
      shift
      ;;
    --key)
      KEY_PATH="$2"
      shift 2
      ;;
    --output)
      OUTPUT_DIR="$2"
      shift 2
      ;;
    -h|--help)
      sed -n '1,24p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ -z "$BROWSER" ]]; then
  for candidate in brave-browser brave google-chrome google-chrome-stable chromium chromium-browser; do
    if command -v "$candidate" >/dev/null 2>&1; then
      BROWSER="$candidate"
      break
    fi
  done
fi

if [[ -z "$BROWSER" ]] || ! command -v "$BROWSER" >/dev/null 2>&1; then
  echo "No supported Chromium-based browser was found." >&2
  exit 1
fi

if [[ ! -f "$KEY_PATH" ]]; then
  echo "Generating a new extension signing key: $KEY_PATH"
  openssl genrsa -out "$KEY_PATH" 2048
  chmod 600 "$KEY_PATH"
fi

VERSION="$(python3 -c 'import json,sys; print(json.load(open("manifest.json"))["version"])')"

BUILD_DIR="$(mktemp -d /tmp/google-ai-selection-search-build.XXXXXX)"
trap 'rm -rf "$BUILD_DIR"' EXIT
mkdir -p "$BUILD_DIR/google-ai-selection-search"
cp -a "$SCRIPT_DIR/." "$BUILD_DIR/google-ai-selection-search/"
rm -f "$BUILD_DIR/google-ai-selection-search/key.pem" \
      "$BUILD_DIR/google-ai-selection-search"/*.crx \
      "$BUILD_DIR/google-ai-selection-search"/*.pem

echo "Building extension with $BROWSER..."
"$BROWSER" --pack-extension="$BUILD_DIR/google-ai-selection-search" \
  --pack-extension-key="$KEY_PATH" >/dev/null 2>&1

BUILT_CRX="$BUILD_DIR/google-ai-selection-search.crx"
if [[ ! -f "$BUILT_CRX" ]]; then
  echo "Extension packing failed." >&2
  exit 1
fi

mkdir -p "$OUTPUT_DIR"
CRX_PATH="$OUTPUT_DIR/google-ai-selection-search.crx"
cp "$BUILT_CRX" "$CRX_PATH"

EXT_ID="$(python3 - "$KEY_PATH" <<'PY'
import hashlib
import subprocess
import sys

key_path = sys.argv[1]
public_key = subprocess.check_output(
    ["openssl", "rsa", "-in", key_path, "-pubout", "-outform", "DER"],
    stderr=subprocess.DEVNULL,
)
digest = hashlib.sha256(public_key).digest()
alphabet = "abcdefghijklmnop"
print("".join(alphabet[byte >> 4] + alphabet[byte & 0x0F] for byte in digest[:16]))
PY
)"

echo "Built: $CRX_PATH"
echo "Extension ID: $EXT_ID"

if [[ "$CRX_ONLY" -eq 1 ]]; then
  exit 0
fi

case "$BROWSER" in
  brave|brave-browser|brave-browser-stable)
    CONFIG_DIR="$HOME/.config/BraveSoftware/Brave-Browser"
    ;;
  google-chrome|google-chrome-stable)
    CONFIG_DIR="$HOME/.config/google-chrome"
    ;;
  chromium|chromium-browser)
    CONFIG_DIR="$HOME/.config/chromium"
    ;;
  *)
    echo "Automatic profile installation is not configured for: $BROWSER" >&2
    echo "Load $CRX_PATH manually from the browser's extensions page." >&2
    exit 0
    ;;
esac

EXTERNAL_DIR="$CONFIG_DIR/External Extensions"
mkdir -p "$EXTERNAL_DIR"
EXTERNAL_JSON="$EXTERNAL_DIR/$EXT_ID.json"

cat > "$EXTERNAL_JSON" <<JSON
{
  "external_crx": "$CRX_PATH",
  "external_version": "$VERSION"
}
JSON

echo "Registered external extension: $EXTERNAL_JSON"
echo "Restart $BROWSER and accept the installation prompt on the extensions page."
