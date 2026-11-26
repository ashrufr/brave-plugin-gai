# Google AI Selection Search

A small Brave extension that can search Google AI Mode from selected text or by scanning the active tab. It loads Google AI Mode in an inactive background tab, then moves the results into a popup window without interrupting your current tab. Clicking anywhere inside that popup closes it.

## Install from source

If you cloned this repository, run:

```sh
./install.sh
```

The script builds `google-ai-selection-search.crx`, generates `key.pem` if needed, and registers the extension with Brave or Chrome. Restart the browser and accept the installation prompt. Use `./install.sh --crx-only` to build the package without installing it.

## Install or update

1. Open `brave://extensions`.
2. Enable **Developer mode**.
3. For a new installation, click **Load unpacked** and select `/home/rodrig_a/brave-google-ai-search`.
4. If an earlier version is already installed, click its **Reload** button instead.

## Use

- Highlight text, right-click it, and choose **Search Google AI for "..."**.
- Or click the extension icon to scan the active tab. If text is selected, that selection is used; otherwise the page title and visible page text are used.

## Options

Open the extension's **Options** page from `brave://extensions`, or right-click the extension icon, to configure:

- **Close popup on click**: close the results popup when it is clicked.
- **Close previous popup on new search**: close the previous results popup when a new one finishes loading.

Both settings are stored locally in Brave.

The extension uses `https://www.google.com/search?udm=50&q=...`, where `udm=50` selects Google's AI Mode. AI Mode availability can depend on your Google account and region.

The extension requests only:

- `contextMenus` to add the selection action.
- `storage` to track background searches and popup windows temporarily while their results load.
- `activeTab` and `scripting` to read the active tab only when you click the extension icon.

It does not scrape or modify Google results, and it does not read page content except when you explicitly click the extension icon.
