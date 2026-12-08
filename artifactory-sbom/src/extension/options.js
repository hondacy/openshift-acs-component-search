/*
 * Filler Pro — options page
 *
 * Add / edit / remove saved-sites. The live config is stored in
 * chrome.storage.local under the "saved-sites" key; sites.json is only the
 * initial seed (and the "Reset to defaults" source).
 */

// Keep in sync with the clickMethods object in content.js.
const CLICK_METHODS = [
  "click",
  "focusAndClick",
  "mouseEvents",
  "pointerAndMouse",
  "enterKey",
  "submit",
  "fullSequence",
];

const KEY = "saved-sites";

const el = (id) => document.getElementById(id);
const stepsEl = el("steps");
let editIndex = null; // null = adding a new site; number = editing that index

/* ---------------------------------------------------------------- storage */

async function loadSites() {
  const stored = await chrome.storage.local.get(KEY);
  if (Array.isArray(stored[KEY])) return stored[KEY];
  // First run / not seeded yet — read the bundled defaults.
  try {
    const res = await fetch(chrome.runtime.getURL("sites.json"));
    const config = await res.json();
    return config[KEY] || config.savedSites || [];
  } catch {
    return [];
  }
}

async function saveSites(sites) {
  await chrome.storage.local.set({ [KEY]: sites });
}

function setStatus(text) {
  el("status").textContent = text || "";
  if (text) setTimeout(() => (el("status").textContent = ""), 4000);
}

/* ------------------------------------------------------------- step editor */

// Build one editable step row. `step` is an existing element config or {}.
function makeStepRow(step = {}) {
  const wrap = document.createElement("div");
  wrap.className = "step";

  const action = step.action || (step.clickMethod ? "click" : "type");

  wrap.innerHTML = `
    <div class="step-head">
      <div class="action-wrap">
        <label>Action</label>
        <select class="f-action">
          <option value="type">type (fill a value)</option>
          <option value="click">click (press a button)</option>
        </select>
      </div>
      <button type="button" class="danger f-remove" title="Remove step">Remove</button>
    </div>

    <label>Selector</label>
    <input class="f-selector" type="text" placeholder="#username  /  button[type='submit']" />

    <div class="f-value-wrap">
      <label>Value</label>
      <input class="f-value" type="text" placeholder="text to type" />
    </div>

    <div class="row f-click-wrap">
      <div>
        <label>Click method</label>
        <select class="f-clickMethod"></select>
      </div>
      <div>
        <label>Delay ms <span class="muted">(optional)</span></label>
        <input class="f-delay" type="number" min="0" step="50" placeholder="0" />
      </div>
    </div>
  `;

  // Populate click-method options.
  const cm = wrap.querySelector(".f-clickMethod");
  for (const m of CLICK_METHODS) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    cm.appendChild(opt);
  }

  // Fill current values.
  wrap.querySelector(".f-action").value = action;
  wrap.querySelector(".f-selector").value = step.selector || "";
  wrap.querySelector(".f-value").value = step.value != null ? step.value : "";
  if (step.clickMethod) cm.value = step.clickMethod;
  wrap.querySelector(".f-delay").value =
    typeof step.delay === "number" ? step.delay : "";

  // Show value or click fields depending on the action.
  const sync = () => {
    const isClick = wrap.querySelector(".f-action").value === "click";
    wrap.querySelector(".f-value-wrap").classList.toggle("hidden", isClick);
    wrap.querySelector(".f-click-wrap").classList.toggle("hidden", !isClick);
  };
  wrap.querySelector(".f-action").addEventListener("change", sync);
  wrap.querySelector(".f-remove").addEventListener("click", () => wrap.remove());
  sync();

  return wrap;
}

function addStepRow(step) {
  stepsEl.appendChild(makeStepRow(step));
}

// Read the form into a saved-site object, or throw with a message.
function collectForm() {
  const name = el("siteName").value.trim();
  const url = el("siteUrl").value.trim();
  if (!url) throw new Error("URL is required.");

  const rows = [...stepsEl.querySelectorAll(".step")];
  if (rows.length === 0) throw new Error("Add at least one step.");

  const elements = rows.map((row, i) => {
    const selector = row.querySelector(".f-selector").value.trim();
    if (!selector) throw new Error(`Step ${i + 1}: selector is required.`);
    const action = row.querySelector(".f-action").value;

    if (action === "type") {
      return { selector, action: "type", value: row.querySelector(".f-value").value };
    }
    const step = {
      selector,
      action: "click",
      clickMethod: row.querySelector(".f-clickMethod").value,
    };
    const delay = row.querySelector(".f-delay").value;
    if (delay !== "") step.delay = Number(delay);
    return step;
  });

  const site = { url, elements };
  if (name) site.name = name;
  return site;
}

function resetForm() {
  editIndex = null;
  el("siteName").value = "";
  el("siteUrl").value = "";
  stepsEl.innerHTML = "";
  addStepRow();
  el("formTitle").textContent = "Add a site";
  el("saveSite").textContent = "Save site";
  el("cancelEdit").classList.add("hidden");
  el("formError").textContent = "";
}

function loadIntoForm(site, index) {
  editIndex = index;
  el("siteName").value = site.name || "";
  el("siteUrl").value = site.url || "";
  stepsEl.innerHTML = "";
  (site.elements || []).forEach((s) => addStepRow(s));
  if ((site.elements || []).length === 0) addStepRow();
  el("formTitle").textContent = `Edit: ${site.name || site.url}`;
  el("saveSite").textContent = "Update site";
  el("cancelEdit").classList.remove("hidden");
  el("formError").textContent = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ----------------------------------------------------------- list render */

function renderList(sites) {
  const list = el("siteList");
  list.innerHTML = "";
  el("count").textContent = sites.length;

  if (sites.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "No sites yet. Add one above.";
    list.appendChild(p);
    return;
  }

  sites.forEach((site, index) => {
    const card = document.createElement("div");
    card.className = "card site-card";

    const head = document.createElement("div");
    head.className = "site-head";

    const titleWrap = document.createElement("div");
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = site.name || site.url;
    const url = document.createElement("div");
    url.className = "url";
    url.textContent = site.url;
    titleWrap.appendChild(name);
    titleWrap.appendChild(url);

    const actions = document.createElement("div");
    actions.className = "site-actions";
    const editBtn = document.createElement("button");
    editBtn.className = "link";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => loadIntoForm(site, index));
    const removeBtn = document.createElement("button");
    removeBtn.className = "danger";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => removeSite(index));
    actions.appendChild(editBtn);
    actions.appendChild(removeBtn);

    head.appendChild(titleWrap);
    head.appendChild(actions);
    card.appendChild(head);

    const ol = document.createElement("ol");
    (site.elements || []).forEach((step) => {
      const li = document.createElement("li");
      if ((step.action || (step.value != null ? "type" : "click")) === "type") {
        li.innerHTML = `type <code>${escapeHtml(JSON.stringify(step.value ?? ""))}</code> → <code>${escapeHtml(step.selector)}</code>`;
      } else {
        li.innerHTML = `click <code>${escapeHtml(step.selector)}</code> <span class="muted">(${escapeHtml(step.clickMethod || "click")})</span>`;
      }
      ol.appendChild(li);
    });
    card.appendChild(ol);

    list.appendChild(card);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

/* --------------------------------------------------------------- actions */

async function refresh() {
  const sites = await loadSites();
  renderList(sites);
  return sites;
}

async function onSave() {
  let site;
  try {
    site = collectForm();
  } catch (err) {
    el("formError").textContent = err.message;
    return;
  }
  const sites = await loadSites();
  if (editIndex == null) sites.push(site);
  else sites[editIndex] = site;
  await saveSites(sites);
  resetForm();
  renderList(sites);
  setStatus("Saved.");
}

async function removeSite(index) {
  const sites = await loadSites();
  const site = sites[index];
  if (!confirm(`Remove "${site?.name || site?.url}"?`)) return;
  sites.splice(index, 1);
  await saveSites(sites);
  if (editIndex === index) resetForm();
  renderList(sites);
  setStatus("Removed.");
}

async function onExport() {
  const sites = await loadSites();
  el("jsonArea").value = JSON.stringify({ [KEY]: sites }, null, 2);
  setStatus("Exported to the textarea.");
}

// One-click backup: download the whole config as a timestamped .json file.
async function onDownload() {
  const sites = await loadSites();
  const json = JSON.stringify({ [KEY]: sites }, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const a = document.createElement("a");
  a.href = url;
  a.download = `filler-pro-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  setStatus(`Downloaded backup of ${sites.length} site(s).`);
}

async function onImport() {
  let parsed;
  try {
    parsed = JSON.parse(el("jsonArea").value);
  } catch (err) {
    setStatus("Import failed: invalid JSON.");
    return;
  }
  const sites = Array.isArray(parsed) ? parsed : parsed[KEY] || parsed.savedSites;
  if (!Array.isArray(sites)) {
    setStatus('Import failed: expected an array or a "saved-sites" array.');
    return;
  }
  if (!confirm(`Replace all sites with ${sites.length} imported site(s)?`))
    return;
  await saveSites(sites);
  resetForm();
  renderList(sites);
  setStatus(`Imported ${sites.length} site(s).`);
}

async function onReset() {
  if (!confirm("Reset all sites to the bundled defaults (sites.json)?")) return;
  const res = await fetch(chrome.runtime.getURL("sites.json"));
  const config = await res.json();
  const sites = config[KEY] || config.savedSites || [];
  await saveSites(sites);
  resetForm();
  renderList(sites);
  setStatus("Reset to defaults.");
}

/* ------------------------------------------------------------------ init */

function init() {
  el("addStep").addEventListener("click", () => addStepRow());
  el("saveSite").addEventListener("click", onSave);
  el("cancelEdit").addEventListener("click", resetForm);
  el("downloadTop").addEventListener("click", onDownload);
  el("downloadBtn").addEventListener("click", onDownload);
  el("exportBtn").addEventListener("click", onExport);
  el("importBtn").addEventListener("click", onImport);
  el("resetBtn").addEventListener("click", onReset);

  resetForm();
  refresh();
}

init();
