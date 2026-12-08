/*
 * Filler Pro — background service worker (MV3)
 *
 * Opens a saved-site in a new tab when the popup asks, then triggers the
 * auto-fill/click sequence once that tab has finished loading.
 */

const LOG = "[FillerPro:bg]";

// Seed chrome.storage from the bundled sites.json the first time the extension
// is installed, so the options page has something to show. After that, the
// options page is the source of truth and sites.json is ignored.
chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get("saved-sites");
  if (Array.isArray(stored["saved-sites"])) return;
  try {
    const res = await fetch(chrome.runtime.getURL("sites.json"));
    const config = await res.json();
    const sites = config["saved-sites"] || config.savedSites || [];
    await chrome.storage.local.set({ "saved-sites": sites });
    console.log(`${LOG} seeded ${sites.length} site(s) from sites.json`);
  } catch (err) {
    console.warn(`${LOG} could not seed from sites.json:`, err);
  }
});

// Tabs we opened and still need to run, keyed by tabId -> saved-site url.
const pendingRuns = new Map();

// Send a message to a tab's content script, injecting it first if it isn't
// there yet (e.g. the tab finished loading before the script registered).
async function sendToTab(tabId, message, attempt = 0) {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    if (attempt === 0) {
      // Content script may not be present/ready — inject it and retry.
      try {
        await chrome.scripting.executeScript({
          target: { tabId },
          files: ["content.js"],
        });
      } catch (injectErr) {
        console.warn(`${LOG} inject failed on tab ${tabId}:`, injectErr);
      }
    }
    if (attempt < 5) {
      setTimeout(() => sendToTab(tabId, message, attempt + 1), 300);
    } else {
      console.warn(`${LOG} gave up messaging tab ${tabId}:`, err);
    }
  }
}

// Fire the run for a pending tab once, then clear it.
function runPending(tabId) {
  const url = pendingRuns.get(tabId);
  if (url === undefined) return;
  pendingRuns.delete(tabId);
  sendToTab(tabId, { action: "runSite", url });
}

// Same match rule as the content script: the saved-site `url` is a prefix of,
// or a substring of, the tab's current URL.
function urlMatches(configuredUrl, href) {
  if (!configuredUrl || !href) return false;
  return href.startsWith(configuredUrl) || href.includes(configuredUrl);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });
  return tab;
}

// Open-site requests from the popup. If the active tab already matches the
// saved-site's url, reuse it; otherwise open the site in a new tab.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.action === "openSite" && msg.url) {
    (async () => {
      const active = await getActiveTab();
      if (active && active.id != null && urlMatches(msg.url, active.url)) {
        // Reuse the current tab — it's already on a matching page.
        sendToTab(active.id, { action: "runSite", url: msg.url });
        sendResponse({ ok: true, tabId: active.id, reused: true });
        return;
      }
      chrome.tabs.create({ url: msg.url }, (tab) => {
        pendingRuns.set(tab.id, msg.url);
        sendResponse({ ok: true, tabId: tab.id, reused: false });
      });
    })();
    return true; // async sendResponse
  }
});

// When a tab we opened finishes loading, run its sequence.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete" && pendingRuns.has(tabId)) {
    runPending(tabId);
  }
});

// Clean up if a pending tab is closed before it finishes.
chrome.tabs.onRemoved.addListener((tabId) => {
  pendingRuns.delete(tabId);
});
