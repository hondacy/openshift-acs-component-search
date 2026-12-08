# Filler Pro

A Chromium (Manifest V3) extension that auto-fills inputs and presses buttons on
pages you configure. Behaviour is driven entirely by [`sites.json`](sites.json) —
add or change entries there, no code edits needed.

Based on the `filler` extension, but config-driven and with selectable click
methods per site. Nothing runs automatically — you trigger it from the popup
(click the toolbar icon).

## Using it

Click the extension's toolbar icon to open the popup:

- **Fill current tab now** — runs the saved-site whose `url` matches the active
  tab. (Injects the content script if the page was already open.)
- **Saved sites** — a list built from `sites.json`. Click one to run its
  fill/click sequence. If the active tab is already on a matching page it's
  **reused** (runs immediately); otherwise the site opens in a **new tab** and
  runs automatically once the page has finished loading.

## Install (unpacked)

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right)
3. **Load unpacked** → select this `src/extension` folder
4. Edit `sites.json`, then hit the **reload** button on the extension card to
   pick up changes.

## Configuring sites — `sites.json`

```json
{
  "saved-sites": [
    {
      "name": "Google search",
      "url": "https://www.google.com",
      "elements": [
        { "selector": "textarea[name='q']", "action": "type", "value": "Hello World" },
        { "selector": "input[name='btnK']", "action": "click", "clickMethod": "focusAndClick" }
      ]
    }
  ]
}
```

Each **saved-site** has:

| Field      | Meaning |
|------------|---------|
| `name`     | Optional label shown in the popup list (falls back to `url`). |
| `url`      | Opened in a new tab from the popup; also matched against the current tab for "Fill current tab now" (prefix or substring of the URL). |
| `elements` | Steps run **in order**; each waits (up to 15s) for its element. |

Each **element** step:

| Field         | Used when      | Meaning |
|---------------|----------------|---------|
| `selector`    | always         | CSS selector copied from DevTools (right-click element → Copy → Copy selector). |
| `action`      | always         | `"type"` or `"click"`. Defaults to `type` if `value` is present, else `click`. |
| `value`       | `type`         | Text to put in the input/textarea/select/contenteditable. |
| `clickMethod` | `click`        | How to press the button (see below). |
| `delay`       | optional       | Milliseconds to wait before this step. |

## Click methods

Different sites recognise a press differently, so pick the `clickMethod` that
makes the target page react. Available methods (see `clickMethods` in
[`content.js`](content.js) to add more):

| `clickMethod`     | What it does | Use for |
|-------------------|--------------|---------|
| `click`           | `element.click()` | Simple buttons/links. |
| `focusAndClick`   | focus, then `click()` | Handlers that need focus first. |
| `mouseEvents`     | `mousedown` → `mouseup` → `click` | Listeners bound to mouse events. |
| `pointerAndMouse` | pointer + mouse chain | Frameworks listening on pointer events. |
| `enterKey`        | `Enter` keydown/press/up | Search bars that submit on Enter. |
| `submit`          | submits the enclosing `<form>` | Forms with no clickable submit. |
| `fullSequence`    | full hover→pointer→mouse→click | Stubborn React/Vue/Angular buttons. |

Unknown method names fall back to `click` (with a console warning).

## Debugging

Open the page's DevTools console — every action logs with a `[FillerPro]`
prefix, and missing elements / unknown methods log warnings.

## Files

- `manifest.json` — MV3 manifest; popup action, content script on `<all_urls>`, `sites.json` web-accessible.
- `popup.html` / `popup.js` — toolbar popup: "Fill current tab" + saved-site list.
- `background.js` — service worker: opens a chosen site in a new tab and triggers its sequence once loaded.
- `content.js` — the engine: runs on demand, waits for elements, types, clicks.
- `sites.json` — your editable config.
