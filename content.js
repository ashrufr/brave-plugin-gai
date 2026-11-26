const CLOSE_POPUP_MESSAGE = "close-google-ai-results-popup";

window.addEventListener(
  "click",
  () => {
    try {
      const result = chrome.runtime.sendMessage({ type: CLOSE_POPUP_MESSAGE });
      result?.catch(() => {});
    } catch {
      // The extension context was invalidated, so this click cannot be handled.
    }
  },
  { capture: true, passive: true }
);
