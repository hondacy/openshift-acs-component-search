/*
 * Filler Pro — popup
 *
 *  - "Fill current tab now": runs the matching saved-site on the active tab.
 *  - Saved-sites list: clicking one opens it in a new tab; the background
 *    worker auto-runs its sequence once that tab finishes loading.
 */

const statusEl = document.getElementById("status");
const listEl = document.getElementById("siteList");

function setStatus(text) {
  statusEl.textContent = text || "";
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Fill the current tab. Injects the content script first if needed, so it
// works even on tabs that were open before the extension loaded/reloaded.
async function fillCurrentTab() {
  setStatus("Filling current tab…");
  const tab = await getActiveTab();
  if (!tab || !tab.id) {
    setStatus("No active tab.");
    return;
  }

  const send = () => chrome.tabs.sendMessage(tab.id, { action: "runMatch" });

  try {
    const res = await send();
    reportRun(res);
  } catch {
    // Content script not present — inject and retry once.
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content.js"],
      });
      const res = await send();
      reportRun(res);
    } catch (err) {
      setStatus("Can't run here (restricted page?).");
      console.warn("[FillerPro:popup]", err);
    }
  }
}

function reportRun(res) {
  if (res && res.ok && res.ran > 0) {
    setStatus(`Ran ${res.ran} saved-site(s) on this tab.`);
  } else if (res && res.ok) {
    setStatus("No saved-site matches this page.");
  } else {
    setStatus("Done.");
  }
}

// Run a saved-site: reuse the current tab if it already matches, else the
// background worker opens it in a new tab and runs it once loaded.
function openSite(url) {
  setStatus("Opening site…");
  chrome.runtime.sendMessage({ action: "openSite", url }, (res) => {
    if (res && res.reused) {
      setStatus("Filling the current tab (already on this site)…");
    } else {
      setStatus("Opened in a new tab — it will fill once loaded.");
    }
    window.close();
  });
}

function renderSites(sites) {
  listEl.innerHTML = "";
  if (!sites.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "No saved sites in sites.json.";
    listEl.appendChild(li);
    return;
  }

  for (const site of sites) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "site";

    const name = document.createElement("span");
    name.className = "name";
    name.textContent = site.name || site.url;

    const url = document.createElement("span");
    url.className = "url";
    url.textContent = site.url;

    const steps = Array.isArray(site.elements) ? site.elements.length : 0;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = `${steps} step${steps === 1 ? "" : "s"}`;

    btn.appendChild(name);
    if (site.name) btn.appendChild(url);
    btn.appendChild(meta);
    btn.addEventListener("click", () => openSite(site.url));

    li.appendChild(btn);
    listEl.appendChild(li);
  }
}

// Live config from storage; falls back to bundled sites.json before seeding.
async function loadSites() {
  const stored = await chrome.storage.local.get("saved-sites");
  if (Array.isArray(stored["saved-sites"])) return stored["saved-sites"];
  const res = await fetch(chrome.runtime.getURL("sites.json"));
  const config = await res.json();
  return config["saved-sites"] || config.savedSites || [];
}

async function init() {
  document
    .getElementById("fillCurrent")
    .addEventListener("click", fillCurrentTab);
  document
    .getElementById("manageSites")
    .addEventListener("click", () => chrome.runtime.openOptionsPage());

  try {
    const sites = await loadSites();
    renderSites(sites);
  } catch (err) {
    listEl.innerHTML = "";
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Could not load saved sites.";
    listEl.appendChild(li);
    console.warn("[FillerPro:popup]", err);
  }
}

init();
