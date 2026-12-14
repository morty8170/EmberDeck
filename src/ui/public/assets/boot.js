/* EmberDeck phone page: start guard (remote.html loads it as a classic script before the entry module).
 *
 * Plain ES5 on purpose: it has to run on browsers too old for the interface, to say so. It never runs inline (the page's
 * Content Security Policy allows only its own files: script-src 'self'). Codes and the start signal: src/remote/bootCodes.ts.
 * - Too old a browser (no modules, Object.hasOwn, structuredClone or Array#at; about Chrome 98 / Samsung Internet 18):
 *   E-BROWSER-OLD, and <html data-boot="old"> so the entry starts nothing over it.
 * - An error before the interface is there (the entry or one of its scripts failed): E-BOOT-ERROR.
 * - The entry never ran within 15 s (its file is missing or hangs): E-BOOT-TIMEOUT. Once it runs it signals
 *   data-boot="module" and watches its own load (E-LOAD-TIMEOUT, remoteMain.tsx).
 * Only fixed texts, set with textContent: never the address, its fragment (#pair=, the pairing secret) or an error message.
 */
(function () {
  "use strict";
  var doc = document, html = doc.documentElement;
  var TIMEOUT_MS = 15000; /* BOOT_TIMEOUT_MS in bootCodes.ts */
  var shown = false;

  function german() {
    var saved = null;
    try { saved = window.localStorage.getItem("emberdeck-language"); } catch (e) { saved = null; }
    if (saved === "de" || saved === "en") return saved === "de";
    return String(navigator.language || "").toLowerCase().indexOf("de") === 0;
  }
  var de = german();
  var texts = de ? {
    loading: "EmberDeck lädt …",
    reload: "Neu laden",
    "E-BOOT-ERROR": ["EmberDeck konnte nicht starten.", "Beim Laden ist ein Fehler aufgetreten. Bitte neu laden. Hilft das nicht, EmberDeck am PC neu starten."],
    "E-BOOT-TIMEOUT": ["EmberDeck lädt nicht.", "Die Seite kam an, ihre Dateien aber nicht. Bitte neu laden. Bleibt es so: Sind Handy und PC im selben WLAN? Läuft EmberDeck am PC?"],
    "E-BROWSER-OLD": ["Dieser Browser ist zu alt für EmberDeck.", "Bitte Chrome oder Samsung Internet aktualisieren (mindestens Chrome 98 oder Samsung Internet 18) und die Seite neu laden."]
  } : {
    loading: "Loading EmberDeck …",
    reload: "Reload",
    "E-BOOT-ERROR": ["EmberDeck could not start.", "An error occurred while loading. Please reload. If that does not help, restart EmberDeck on the PC."],
    "E-BOOT-TIMEOUT": ["EmberDeck does not load.", "The page arrived, but its files did not. Please reload. If it stays like this: are the phone and the PC on the same Wi-Fi? Is EmberDeck running on the PC?"],
    "E-BROWSER-OLD": ["This browser is too old for EmberDeck.", "Please update Chrome or Samsung Internet (at least Chrome 98 or Samsung Internet 18) and reload the page."]
  };

  function state() { return html.getAttribute("data-boot"); }
  /* The entry took over (or showed its own notice): errors and the timer are no longer the start's. */
  function settled() { var s = state(); return s === "mounted" || s === "failed" || s === "idle" || s === "old"; }

  function el(tag, css, text) {
    var node = doc.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  }

  function show(code) {
    var root = doc.getElementById("root");
    if (shown || !root) return;
    shown = true;
    var box = el("main", "min-height:100vh;min-height:100dvh;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;"
      + "padding:24px;background:#101114;color:#f1f1f3;font:16px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center");
    box.setAttribute("role", "alert");
    box.setAttribute("lang", de ? "de" : "en");
    box.appendChild(el("p", "margin:0 0 12px;max-width:30em;font-size:18px;font-weight:600", texts[code][0]));
    box.appendChild(el("p", "margin:0 0 12px;max-width:30em;color:#c4c7ce", texts[code][1]));
    box.appendChild(el("p", "margin:0 0 16px;color:#a4a8b2;font-family:ui-monospace,Consolas,monospace", "Code: " + code));
    var button = el("button", "min-height:48px;min-width:48px;padding:12px 24px;border-radius:12px;border:0;background:#ff7a59;color:#160f0c;font:inherit;font-weight:600", texts.reload);
    button.type = "button";
    button.onclick = function () { window.location.reload(); };
    box.appendChild(button);
    while (root.firstChild) root.removeChild(root.firstChild);
    root.appendChild(box);
  }

  /* The loading text in the page's language (remote.html carries the German one). */
  var loading = doc.getElementById("boot-text");
  if (loading && !de) { loading.textContent = texts.loading; loading.parentNode.setAttribute("lang", "en"); }

  var script = doc.createElement("script");
  var modern = "noModule" in script && typeof Object.hasOwn === "function" && typeof window.structuredClone === "function"
    && typeof Array.prototype.at === "function";
  if (!modern) {
    html.setAttribute("data-boot", "old");
    show("E-BROWSER-OLD");
    return;
  }

  /* Capture phase: a script element that fails to load (the entry or a module it imports) reports here, too. */
  window.addEventListener("error", function (event) {
    if (settled()) return;
    var tag = event.target && event.target.tagName;
    if (tag && tag !== "SCRIPT") return; /* an image or stylesheet that failed: not the start */
    show("E-BOOT-ERROR");
  }, true);
  window.addEventListener("unhandledrejection", function () {
    if (!settled()) show("E-BOOT-ERROR");
  });
  window.setTimeout(function () {
    if (state() === null) show("E-BOOT-TIMEOUT");
  }, TIMEOUT_MS);
})();
