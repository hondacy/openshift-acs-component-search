/*
 * Filler Pro — content script
 *
 * Reads sites.json, finds the entry whose `url` matches the current page,
 * then runs its `elements` in order: typing values into inputs and pressing
 * buttons. Each click supports a configurable `clickMethod` so a given site
 * gets the exact event sequence it needs to register the press.
 *
 * To add a new site: edit sites.json. No code changes needed.
 */
(function () {
  "use strict";

  const LOG = "[FillerPro]";

  // How long to keep polling for an element before giving up (ms).
  const ELEMENT_TIMEOUT = 15000;
  // How often to poll for an element (ms).
  const POLL_INTERVAL = 100;

  /* ------------------------------------------------------------------ *
   * Click methods
   *
   * Each key is a `clickMethod` you can name in sites.json. Pick the one
   * that makes the target page recognise the press. Add your own here.
   * ------------------------------------------------------------------ */
  const clickMethods = {
    // Plain DOM click. Works for most simple buttons/links.
    click(el) {
      el.click();
    },

    // Focus first, then click. Helps where the handler needs focus.
    focusAndClick(el) {
      el.focus();
      el.click();
    },

    // Synthetic mouse event chain. For listeners bound to mousedown/mouseup.
    mouseEvents(el) {
      ["mousedown", "mouseup", "click"].forEach((type) => {
        el.dispatchEvent(
          new MouseEvent(type, { bubbles: true, cancelable: true, view: window })
        );
      });
    },

    // Pointer + mouse chain. For frameworks that listen on pointer events.
    pointerAndMouse(el) {
      ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(
        (type) => {
          const Ctor = type.startsWith("pointer") ? PointerEvent : MouseEvent;
          el.dispatchEvent(
            new Ctor(type, { bubbles: true, cancelable: true, view: window })
          );
        }
      );
    },

    // Press Enter on the element (then click as a fallback). For search bars.
    enterKey(el) {
      el.focus();
      ["keydown", "keypress", "keyup"].forEach((type) => {
        el.dispatchEvent(
          new KeyboardEvent(type, {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
          })
        );
      });
    },

    // Submit the enclosing form. For forms that have no clickable submit.
    submit(el) {
      const form = el.form || el.closest("form");
      if (form && typeof form.requestSubmit === "function") {
        form.requestSubmit(el.type === "submit" ? el : undefined);
      } else if (form) {
        form.submit();
      } else {
        el.click();
      }
    },

    // Full hover + pointer + mouse + click sequence. The most "human-like";
    // use for stubborn SPA buttons (React/Vue/Angular) that ignore bare click.
    fullSequence(el) {
      const fire = (Ctor, type) =>
        el.dispatchEvent(
          new Ctor(type, { bubbles: true, cancelable: true, view: window })
        );
      fire(PointerEvent, "pointerover");
      fire(MouseEvent, "mouseover");
      fire(PointerEvent, "pointerenter");
      fire(MouseEvent, "mouseenter");
      fire(PointerEvent, "pointerdown");
      fire(MouseEvent, "mousedown");
      el.focus();
      fire(PointerEvent, "pointerup");
      fire(MouseEvent, "mouseup");
      fire(MouseEvent, "click");
    },
  };

  /* ------------------------------------------------------------------ */

  // Does the current page match this saved-site's `url`?
  // Matches if the configured url is a prefix of, or a substring of, href.
  function urlMatches(configuredUrl) {
    if (!configuredUrl) return false;
    const href = location.href;
    return href.startsWith(configuredUrl) || href.includes(configuredUrl);
  }

  // Resolve a selector to an element, polling until it appears or times out.
  function waitForElement(selector) {
    return new Promise((resolve) => {
      const existing = document.querySelector(selector);
      if (existing) return resolve(existing);

      const started = Date.now();
      const timer = setInterval(() => {
        const el = document.querySelector(selector);
        if (el) {
          clearInterval(timer);
          resolve(el);
        } else if (Date.now() - started > ELEMENT_TIMEOUT) {
          clearInterval(timer);
          resolve(null);
        }
      }, POLL_INTERVAL);
    });
  }

  // Set a value on an input/textarea/select and fire the events frameworks
  // listen for, so the change is registered.
  function typeValue(el, value) {
    el.focus();
    const tag = el.tagName.toLowerCase();

    if (tag === "select") {
      el.value = value;
    } else if (el.isContentEditable) {
      el.textContent = value;
    } else {
      // Use the native setter so React's value tracker notices the change.
      const proto =
        tag === "textarea"
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
    }

    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function pressButton(el, method) {
    const fn = clickMethods[method] || clickMethods.click;
    if (!clickMethods[method]) {
      console.warn(
        `${LOG} unknown clickMethod "${method}", falling back to "click"`
      );
    }
    fn(el);
  }

  // Run one element step.
  async function runStep(step, index) {
    const selector = step.selector;
    if (!selector) {
      console.warn(`${LOG} step ${index} has no selector, skipping`);
      return;
    }

    if (typeof step.delay === "number" && step.delay > 0) {
      await new Promise((r) => setTimeout(r, step.delay));
    }

    const el = await waitForElement(selector);
    if (!el) {
      console.warn(`${LOG} step ${index}: element not found: ${selector}`);
      return;
    }

    const action = step.action || (step.value != null ? "type" : "click");

    if (action === "type") {
      typeValue(el, step.value == null ? "" : String(step.value));
      console.log(`${LOG} typed into ${selector}`);
    } else if (action === "click") {
      pressButton(el, step.clickMethod || "click");
      console.log(
        `${LOG} clicked ${selector} via ${step.clickMethod || "click"}`
      );
    } else {
      console.warn(`${LOG} step ${index}: unknown action "${action}"`);
    }
  }

  async function runSite(site) {
    console.log(`${LOG} running saved-site for ${site.url}`);
    const elements = Array.isArray(site.elements) ? site.elements : [];
    for (let i = 0; i < elements.length; i++) {
      // Steps run strictly in order; each waits for its element.
      // eslint-disable-next-line no-await-in-loop
      await runStep(elements[i], i);
    }
    console.log(`${LOG} done (${elements.length} step(s))`);
  }

  // Live config lives in chrome.storage.local (edited via the options page).
  // Falls back to the bundled sites.json before the first seed.
  async function loadSites() {
    const stored = await chrome.storage.local.get("saved-sites");
    if (Array.isArray(stored["saved-sites"])) return stored["saved-sites"];
    try {
      const res = await fetch(chrome.runtime.getURL("sites.json"));
      const config = await res.json();
      return config["saved-sites"] || config.savedSites || [];
    } catch {
      return [];
    }
  }

  // Run every saved-site whose `url` matches the current page.
  async function runMatch() {
    const sites = await loadSites();
    const matches = sites.filter((s) => urlMatches(s.url));
    if (matches.length === 0) {
      console.log(`${LOG} no saved-site matches ${location.href}`);
      return { ran: 0 };
    }
    for (const site of matches) {
      // eslint-disable-next-line no-await-in-loop
      await runSite(site);
    }
    return { ran: matches.length };
  }

  // Run a specific saved-site, identified by its configured `url`.
  async function runSiteByUrl(url) {
    const sites = await loadSites();
    const site =
      sites.find((s) => s.url === url) || sites.find((s) => urlMatches(s.url));
    if (!site) {
      console.warn(`${LOG} no saved-site found for ${url}`);
      return { ran: 0 };
    }
    await runSite(site);
    return { ran: 1 };
  }

  // Runs only when asked: from the popup ("Fill current tab") or from the
  // background worker after it opens a chosen site in a new tab.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.action) return;

    if (msg.action === "runMatch") {
      runMatch()
        .then((r) => sendResponse({ ok: true, ...r }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true; // keep the message channel open for the async response
    }

    if (msg.action === "runSite") {
      runSiteByUrl(msg.url)
        .then((r) => sendResponse({ ok: true, ...r }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.action === "ping") {
      sendResponse({ ok: true });
      return; // synchronous
    }
  });
})();
