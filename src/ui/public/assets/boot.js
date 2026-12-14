/* EmberDeck phone page: start guard (remote.html loads it as a classic script before the entry module).
 *
 * Plain ES5 on purpose: it has to run on browsers too old for the interface, to say so. It never runs inline (the page's
 * Content Security Policy allows only its own files: script-src 'self'). Codes and the start signal: src/remote/bootCodes.ts.
 * - Too old a browser (no modules, Object.hasOwn, structuredClone or Array#at; about Chrome 98 / Samsung Internet 18):
 *   E-BROWSER-OLD, and <html data-boot="old"> so the entry starts nothing over it.
 * - An error before the interface is there (the entry or one of its scripts failed): E-BOOT-ERROR. Once the entry runs
 *   (data-boot="module") it handles its own load failure (reload, E-LOAD-FAILED); then only a script file that fails to
 *   load counts at once, and any other uncaught error only if the entry is still not further after TIMEOUT_MS (a passing
 *   error while the interface still loads never replaces the start screen).
 * - The entry never ran within 15 s (its file is missing or hangs): E-BOOT-TIMEOUT. Once it runs it signals
 *   data-boot="module" and watches its own load (E-LOAD-TIMEOUT, remoteMain.tsx).
 * The texts fit the way: an iPhone or iPad updates iOS (every browser there is Safari's engine), others the browser; the
 * page over the USB cable (localhost) does not ask about the Wi-Fi. <html lang> follows the language of the texts.
 * Only fixed texts, set with textContent: never the address, its fragment (#pair=, the pairing secret) or an error message
 * (only the host name is read, to tell the cable from the Wi-Fi).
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
  /* iPhone, iPad (iPadOS reports a Mac with touch) and iPod: every browser there uses Safari's engine. */
  function apple() {
    var agent = String(navigator.userAgent || "");
    return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && (navigator.maxTouchPoints || 0) > 1);
  }
  /* Over the USB cable the phone opens its own localhost (adb reverse). */
  function cable() {
    var name = "";
    try { name = String(window.location.hostname || ""); } catch (e) { name = ""; }
    return name === "localhost" || name === "127.0.0.1" || name === "[::1]";
  }
  var de = german();
  html.setAttribute("lang", de ? "de" : "en");
  var ios = apple(), wire = cable();
  var texts = de ? {
    loading: "EmberDeck lädt …",
    reload: "Neu laden",
    "E-BOOT-ERROR": ["EmberDeck konnte nicht starten.", "Beim Laden ist ein Fehler aufgetreten. Bitte neu laden. Hilft das nicht, EmberDeck am PC neu starten."],
    "E-BOOT-TIMEOUT": ["EmberDeck lädt nicht.", wire
      ? "Die Seite kam an, ihre Dateien aber nicht. Bitte neu laden. Bleibt es so: Steckt das USB-Kabel noch? Ist „Per USB (Android)“ am PC an? Läuft EmberDeck am PC?"
      : "Die Seite kam an, ihre Dateien aber nicht. Bitte neu laden. Bleibt es so: Sind Handy und PC im selben WLAN? Läuft EmberDeck am PC?"],
    "E-BROWSER-OLD": ["Dieser Browser ist zu alt für EmberDeck.", ios
      ? "Bitte iOS bzw. iPadOS aktualisieren (mindestens Version 15.4; Safari kommt mit dem System) und die Seite neu laden."
      : "Bitte den Browser aktualisieren (mindestens Chrome 98 oder Samsung Internet 18) und die Seite neu laden."]
  } : {
    loading: "Loading EmberDeck …",
    reload: "Reload",
    "E-BOOT-ERROR": ["EmberDeck could not start.", "An error occurred while loading. Please reload. If that does not help, restart EmberDeck on the PC."],
    "E-BOOT-TIMEOUT": ["EmberDeck does not load.", wire
      ? "The page arrived, but its files did not. Please reload. If it stays like this: is the USB cable still plugged in? Is “Per USB (Android)” on at the PC? Is EmberDeck running on the PC?"
      : "The page arrived, but its files did not. Please reload. If it stays like this: are the phone and the PC on the same Wi-Fi? Is EmberDeck running on the PC?"],
    "E-BROWSER-OLD": ["This browser is too old for EmberDeck.", ios
      ? "Please update iOS or iPadOS (at least version 15.4; Safari comes with the system) and reload the page."
      : "Please update the browser (at least Chrome 98 or Samsung Internet 18) and reload the page."]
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

  /* An uncaught error while the entry runs: shown only if the entry got no further after TIMEOUT_MS. */
  var later = false;
  function failedLater() {
    if (later) return;
    later = true;
    window.setTimeout(function () { if (state() === "module") show("E-BOOT-ERROR"); }, TIMEOUT_MS);
  }
  function failed() {
    if (settled()) return;
    if (state() === "module") failedLater();
    else show("E-BOOT-ERROR");
  }

  /* Capture phase: a script element that fails to load (the entry or a module it imports) reports here, too. */
  window.addEventListener("error", function (event) {
    if (settled()) return;
    var tag = event.target && event.target.tagName;
    if (tag && tag !== "SCRIPT") return; /* an image or stylesheet that failed: not the start */
    if (tag) { show("E-BOOT-ERROR"); return; } /* a script file that did not load */
    failed();
  }, true);
  window.addEventListener("unhandledrejection", failed);
  window.setTimeout(function () {
    if (state() === null) show("E-BOOT-TIMEOUT");
  }, TIMEOUT_MS);
})();
