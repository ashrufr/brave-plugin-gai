const MENU_ID = "search-google-ai-selection";
const TOGGLE_CLOSE_MENU_ID = "toggle-close-popup-on-click";
const TOGGLE_PREVIOUS_MENU_ID = "toggle-close-previous-popup-on-new";
const CLOSE_POPUP_MESSAGE = "close-google-ai-results-popup";
const CURRENT_POPUP_WINDOW_KEY = "currentPopupWindow";
const GOOGLE_AI_SEARCH_URL = "https://www.google.com/search?udm=50&q=";
const POPUP_WIDTH = 1000;
const POPUP_HEIGHT = 750;
const openingPopups = new Set();

const MAX_QUERY_LENGTH = 1200;

function buildGoogleAISearchURL(selectedText) {
  return GOOGLE_AI_SEARCH_URL + encodeURIComponent(selectedText.trim());
}

function normalizePageQuery(page, tab) {
  const selection = page?.selection?.trim();
  if (selection) {
    return selection.slice(0, MAX_QUERY_LENGTH);
  }

  const parts = [page?.title || tab?.title, page?.text]
    .map((value) => (value || "").trim())
    .filter(Boolean);
  const query = parts.join("\n\n").replace(/\s+/g, " ").trim();
  return (query || tab?.title || tab?.url || "").slice(0, MAX_QUERY_LENGTH);
}

async function scanActiveTab(tab) {
  if (!tab?.id) {
    return;
  }

  let page = {
    title: tab.title || "",
    selection: "",
    text: ""
  };

  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        title: document.title || "",
        selection: window.getSelection ? window.getSelection().toString() : "",
        text: document.body ? document.body.innerText : ""
      })
    });
    if (result?.result) {
      page = result.result;
    }
  } catch (error) {
    console.error("Could not scan the active tab:", error);
  }

  const query = normalizePageQuery(page, tab);
  if (!query.trim()) {
    console.error("No readable content was found in the active tab.");
    return;
  }

  await startBackgroundSearch(query, tab);
}

function pendingSearchKey(tabId) {
  return `pendingSearch:${tabId}`;
}

function resultsPopupKey(tabId) {
  return `resultsPopup:${tabId}`;
}

async function openResultsPopup(tabId) {
  if (openingPopups.has(tabId)) {
    return;
  }

  openingPopups.add(tabId);
  const key = pendingSearchKey(tabId);

  try {
    const pending = await chrome.storage.session.get(key);
    if (!pending[key]) {
      return;
    }

    await chrome.storage.session.remove(key);
    await chrome.storage.session.set({ [resultsPopupKey(tabId)]: true });

    const { closePreviousPopupOnNew = false } = await chrome.storage.local.get(
      "closePreviousPopupOnNew"
    );
    const previousPopupWindowId = (
      await chrome.storage.session.get(CURRENT_POPUP_WINDOW_KEY)
    )[CURRENT_POPUP_WINDOW_KEY];

    if (
      closePreviousPopupOnNew === true &&
      typeof previousPopupWindowId === "number"
    ) {
      try {
        await chrome.windows.remove(previousPopupWindowId);
      } catch {
        // The previous popup was already closed.
      }
      await chrome.storage.session.remove(CURRENT_POPUP_WINDOW_KEY);
    }

    try {
      const popupWindow = await chrome.windows.create({
        tabId,
        type: "popup",
        width: POPUP_WIDTH,
        height: POPUP_HEIGHT,
        focused: true
      });
      await chrome.storage.session.set({
        [CURRENT_POPUP_WINDOW_KEY]: popupWindow.id
      });
    } catch (error) {
      console.error("Could not open the Google AI results popup:", error);
      await chrome.storage.session.remove(resultsPopupKey(tabId));

      try {
        await chrome.tabs.update(tabId, { active: true });
      } catch {
        // The search tab was closed before the popup could be shown.
      }
    }
  } catch (error) {
    console.error("Could not open the Google AI results popup:", error);
    await chrome.storage.session.remove(key);
    await chrome.storage.session.remove(resultsPopupKey(tabId));

    try {
      await chrome.tabs.update(tabId, { active: true });
    } catch {
      // The search tab was closed before the popup could be shown.
    }
  } finally {
    openingPopups.delete(tabId);
  }
}

async function startBackgroundSearch(selectedText, sourceTab) {
  const searchTab = await chrome.tabs.create({
    url: buildGoogleAISearchURL(selectedText),
    active: false,
    index: sourceTab ? sourceTab.index + 1 : undefined
  });

  const key = pendingSearchKey(searchTab.id);
  await chrome.storage.session.set({ [key]: true });

  const currentTab = await chrome.tabs.get(searchTab.id);
  if (currentTab.status === "complete") {
    await openResultsPopup(searchTab.id);
  }
}

async function closeResultsPopup(tab) {
  if (!tab || typeof tab.id !== "number" || typeof tab.windowId !== "number") {
    return;
  }

  const key = resultsPopupKey(tab.id);
  const tracked = await chrome.storage.session.get(key);
  if (!tracked[key]) {
    return;
  }

  const { closePopupOnClick = true } = await chrome.storage.local.get(
    "closePopupOnClick"
  );
  if (closePopupOnClick === false) {
    return;
  }

  const popupWindow = await chrome.windows.get(tab.windowId);
  if (popupWindow.type !== "popup") {
    return;
  }

  await chrome.storage.session.remove(key);
  const currentPopupWindowId = (
    await chrome.storage.session.get(CURRENT_POPUP_WINDOW_KEY)
  )[CURRENT_POPUP_WINDOW_KEY];
  if (currentPopupWindowId === tab.windowId) {
    await chrome.storage.session.remove(CURRENT_POPUP_WINDOW_KEY);
  }
  await chrome.windows.remove(tab.windowId);
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== CLOSE_POPUP_MESSAGE) {
    return false;
  }

  return closeResultsPopup(sender.tab).catch((error) => {
    console.error("Could not close the Google AI results popup:", error);
  });
});

chrome.action.onClicked.addListener((tab) => {
  return scanActiveTab(tab).catch((error) => {
    console.error("Could not search the active tab:", error);
  });
});

async function syncPopupSettingsMenuItems() {
  const settings = await chrome.storage.local.get([
    "closePopupOnClick",
    "closePreviousPopupOnNew"
  ]);

  try {
    await chrome.contextMenus.update(TOGGLE_CLOSE_MENU_ID, {
      checked: settings.closePopupOnClick !== false
    });
  } catch {
    // The menu item may not exist yet during early startup.
  }

  try {
    await chrome.contextMenus.update(TOGGLE_PREVIOUS_MENU_ID, {
      checked: settings.closePreviousPopupOnNew === true
    });
  } catch {
    // The menu item may not exist yet during early startup.
  }
}

chrome.runtime.onStartup.addListener(() => {
  syncPopupSettingsMenuItems().catch((error) => {
    console.error("Could not sync the close-on-click menu item:", error);
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    (changes.closePopupOnClick || changes.closePreviousPopupOnNew)
  ) {
    syncPopupSettingsMenuItems().catch((error) => {
      console.error("Could not sync the close-on-click menu item:", error);
    });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Search Google AI for "%s"',
      contexts: ["selection"]
    });

    chrome.contextMenus.create({
      id: TOGGLE_CLOSE_MENU_ID,
      title: "Close popup on click",
      type: "checkbox",
      contexts: ["action"]
    });

    chrome.contextMenus.create({
      id: TOGGLE_PREVIOUS_MENU_ID,
      title: "Close previous popup on new search",
      type: "checkbox",
      contexts: ["action"]
    });

    syncPopupSettingsMenuItems();
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === TOGGLE_CLOSE_MENU_ID) {
    chrome.storage.local.set({ closePopupOnClick: info.checked });
    return undefined;
  }

  if (info.menuItemId === TOGGLE_PREVIOUS_MENU_ID) {
    chrome.storage.local.set({ closePreviousPopupOnNew: info.checked });
    return undefined;
  }

  if (info.menuItemId !== MENU_ID || !info.selectionText?.trim()) {
    return undefined;
  }

  return startBackgroundSearch(info.selectionText, tab).catch((error) => {
    console.error("Could not start the Google AI search:", error);
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== "complete") {
    return undefined;
  }

  return openResultsPopup(tabId).catch((error) => {
    console.error("Could not display the Google AI results:", error);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  openingPopups.delete(tabId);
  return chrome.storage.session.remove([
    pendingSearchKey(tabId),
    resultsPopupKey(tabId)
  ]);
});

chrome.windows.onRemoved.addListener((windowId) => {
  return chrome.storage.session.get(CURRENT_POPUP_WINDOW_KEY).then((state) => {
    if (state[CURRENT_POPUP_WINDOW_KEY] === windowId) {
      return chrome.storage.session.remove(CURRENT_POPUP_WINDOW_KEY);
    }
  });
});
