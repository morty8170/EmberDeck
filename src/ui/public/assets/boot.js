/* EmberDeck phone page: start guard (remote.html loads it as a classic script before the entry module).
 *
 * Plain ES5 on purpose: it has to run on browsers too old for the interface, to say so. It never runs inline (the page's
 * Content Security Policy allows only its own files: script-src 'self'). Codes and the start signal: src/remote/bootCodes.ts.
 * - Too old a browser: E-BROWSER-OLD, and <html data-boot="old"> so the entry starts nothing over it. Asked for is only what
 *   the page cannot start without: modules, Object.hasOwn, structuredClone, Array#at (about Chrome 98 / Samsung Internet
 *   18) and lookbehind in regular expressions (Safari 16.4): an engine without it cannot read the interface's scripts at
 *   all (src/builtScripts.test.ts holds this against the build). Never the version, and not what only the look needs
 *   (container queries, color-mix, relative colours): such a device starts and says so itself (OldBrowserNotice).
 *   A script that still cannot be read (SyntaxError) is the same: the entry's own, seen here before it ran, or the
 *   interface's, which the entry reports with the event "emberdeck-too-old" (TOO_OLD_EVENT in bootCodes.ts).
 * - An error before the interface is there (the entry or one of its scripts failed): E-BOOT-ERROR. Once the entry runs
 *   (data-boot="module") it handles its own load failure (reload, E-LOAD-FAILED); then only a script file that fails to
 *   load counts at once, and any other uncaught error only if the entry is still not further after TIMEOUT_MS (a passing
 *   error while the interface still loads never replaces the start screen).
 *   At home the browser keeps this page (RemoteStatic.StartCache) and may start an older one whose script files are gone
 *   after an update: then it asks for the start anew and loads it, once a minute at most, before the notice shows. A PC that
 *   does not answer (it is off, and the icon opened the kept page) leaves this page where it is, with E-BOOT-TIMEOUT: a
 *   reload would end in the browser's own error page.
 * - The entry never ran within 15 s (its file is missing or hangs): E-BOOT-TIMEOUT. Once it runs it signals
 *   data-boot="module" and watches its own load (E-LOAD-TIMEOUT, remoteMain.tsx).
 * The texts fit the way: an iPhone or iPad updates iOS (every browser there is Safari's engine), others the browser; they
 * name the supported minimum (docs/phone-and-tablet.md), and too old a device is not sent to check its connection; the
 * page over the USB cable (127.0.0.1) does not ask about the Wi-Fi. <html lang> follows the language of the texts.
 * Only fixed texts, set with textContent: never the address, its fragment (#pair=, the pairing secret) or an error message
 * (only the host name is read, to tell the cable from the Wi-Fi). Every notice (and the way from it to the diagnosis view)
 * first drops the fragment from the address bar and the history, without reading it (history.replaceState to the path
 * and query): a failed start never leaves the pairing secret in the history.
 * - Every notice keeps its code on the device (local storage "emberdeck.remote.bootlog": code, stage, time; nothing else;
 *   src/remote/bootLog.ts sends it to the PC after the next sign-in) and offers the diagnosis view.
 * - The address with #diag shows the diagnosis view instead of the interface (<html data-boot="diag">: the entry starts
 *   nothing, so nothing pairs or signs in): the browser's short name and version, whether it was opened from the Home Screen,
 *   the size of the page and the screen with the free edges, secure context, cable or Wi-Fi, whether
 *   the PC's socket answers (opened and closed again at once, before any sign-in: the PC sends only its public challenge)
 *   and the codes kept on this device. It works on browsers too old for the interface, too.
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
  /* Over the USB cable the phone opens its own 127.0.0.1 (adb reverse; never the name localhost, ruling R44). */
  function cable() {
    var name = "";
    try { name = String(window.location.hostname || ""); } catch (e) { name = ""; }
    return name === "127.0.0.1" || name === "[::1]";
  }
  var de = german();
  html.setAttribute("lang", de ? "de" : "en");
  var ios = apple(), wire = cable();
  var LOG_KEY = "emberdeck.remote.bootlog", LOG_MAX = 5;
  var texts = de ? {
    loading: "EmberDeck lädt …",
    reload: "Neu laden",
    help: "Klappt es weiter nicht? Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“ prüft die Verbindung (am englischen PC: Settings → Phone & tablet → “Not working?”).",
    diag: "Diagnose anzeigen",
    diagTitle: "Diagnose",
    diagIntro: "Was dieses Gerät über die Verbindung zum PC weiß. Es wird nichts gekoppelt und nichts gesendet.",
    browser: "Browser", modern: "Browser aktuell genug", secure: "Sicherer Kontext", way: "Verbindung", socket: "Verbindung zum PC (WebSocket)",
    codes: "Gespeicherte Fehler", none: "keine", yes: "ja", no: "nein", secureNo: "nein (im WLAN normal)",
    cable: "USB-Kabel", wifi: "WLAN", checking: "wird geprüft …", reached: "erreichbar", unreached: "nicht erreichbar",
    back: "Zurück zu EmberDeck", unknown: "unbekannt",
    newer: " oder neuer", home: "Vom Home-Bildschirm geöffnet", size: "Seite und Bildschirm", of: " von ", edges: "Freie Ränder",
    stages: { boot: "Start", load: "Laden", init: "Erste Daten" },
    "E-BOOT-ERROR": ["EmberDeck konnte nicht starten.", "Beim Laden ist ein Fehler aufgetreten. Bitte neu laden. Hilft das nicht, EmberDeck am PC neu starten."],
    "E-BOOT-TIMEOUT": ["EmberDeck lädt nicht.", wire
      ? "Die Seite kam an, ihre Dateien aber nicht. Bitte neu laden. Bleibt es so: Steckt das USB-Kabel noch? Ist „USB-Verbindung erlauben“ am PC an? Läuft EmberDeck am PC?"
      : "Die Seite kam an, ihre Dateien aber nicht. Bitte neu laden. Bleibt es so: Sind Handy und PC im selben WLAN? Läuft EmberDeck am PC?"],
    "E-BROWSER-OLD": [ios ? "Das System dieses Geräts ist zu alt für EmberDeck." : "Dieser Browser ist zu alt für EmberDeck.", ios
      ? "EmberDeck braucht iOS bzw. iPadOS 17 oder neuer. Bitte unter Einstellungen → Allgemein → Softwareupdate nach einem Update suchen und danach diese Seite neu laden. Lässt sich das Gerät nicht auf Version 17 aktualisieren, kann es EmberDeck nicht anzeigen."
      : "EmberDeck braucht Chrome 122 oder neuer. Bitte den Browser aktualisieren und diese Seite neu laden. Auf Android geht es auch mit der EmberDeck-App: am PC unter Einstellungen → Handy & Tablet."]
  } : {
    loading: "Loading EmberDeck …",
    reload: "Reload",
    help: "Still not working? On the PC: Settings → Phone & tablet → “Not working?” checks the connection (on a German PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“).",
    diag: "Show diagnostics",
    diagTitle: "Diagnostics",
    diagIntro: "What this device knows about its connection to the PC. Nothing is paired and nothing is sent.",
    browser: "Browser", modern: "Browser recent enough", secure: "Secure context", way: "Connection", socket: "Connection to the PC (WebSocket)",
    codes: "Saved errors", none: "none", yes: "yes", no: "no", secureNo: "no (normal on Wi-Fi)",
    cable: "USB cable", wifi: "Wi-Fi", checking: "checking …", reached: "reachable", unreached: "not reachable",
    back: "Back to EmberDeck", unknown: "unknown",
    newer: " or later", home: "Opened from the Home Screen", size: "Page and screen", of: " of ", edges: "Free edges",
    stages: { boot: "start", load: "loading", init: "first data" },
    "E-BOOT-ERROR": ["EmberDeck could not start.", "An error occurred while loading. Please reload. If that does not help, restart EmberDeck on the PC."],
    "E-BOOT-TIMEOUT": ["EmberDeck does not load.", wire
      ? "The page arrived, but its files did not. Please reload. If it stays like this: is the USB cable still plugged in? Is “Allow the USB connection” on at the PC? Is EmberDeck running on the PC?"
      : "The page arrived, but its files did not. Please reload. If it stays like this: are the phone and the PC on the same Wi-Fi? Is EmberDeck running on the PC?"],
    "E-BROWSER-OLD": [ios ? "This device's system is too old for EmberDeck." : "This browser is too old for EmberDeck.", ios
      ? "EmberDeck needs iOS or iPadOS 17 or later. Please look for an update in Settings → General → Software Update, then reload this page. A device that cannot be updated to version 17 cannot show EmberDeck."
      : "EmberDeck needs Chrome 122 or later. Please update the browser and reload this page. On Android the EmberDeck app works, too: on the PC in Settings → Phone & tablet."]
  };

  function state() { return html.getAttribute("data-boot"); }
  /* The entry took over (or showed its own notice): errors and the timer are no longer the start's. */
  function settled() { var s = state(); return s === "mounted" || s === "failed" || s === "idle" || s === "old" || s === "diag"; }

  function el(tag, css, text) {
    var node = doc.createElement(tag);
    node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  }
  var BOX_CSS = "min-height:100vh;min-height:100dvh;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;"
    + "padding:24px;background:#101114;color:#f1f1f3;font:16px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center";
  var PRIMARY_CSS = "min-height:48px;min-width:48px;padding:12px 24px;border-radius:12px;border:0;background:#ff7a59;color:#160f0c;font:inherit;font-weight:600";
  var LINK_CSS = "min-height:44px;min-width:44px;margin-top:8px;padding:10px 16px;border:0;background:none;color:#c4c7ce;font:inherit;text-decoration:underline";
  function button(css, text, onclick) {
    var node = el("button", css, text);
    node.type = "button";
    node.onclick = onclick;
    return node;
  }
  function replaceRoot(root, box) {
    while (root.firstChild) root.removeChild(root.firstChild);
    root.appendChild(box);
  }
  /* The device centre's preview (the panel's own origin) keeps nothing: its storage is the panel's. */
  function onPanel() {
    try { return String(window.location.hostname || "") === "emberdeck.local"; } catch (e) { return true; }
  }
  function readLog() {
    var list = [];
    try { list = JSON.parse(window.localStorage.getItem(LOG_KEY) || "[]"); } catch (e) { list = []; }
    return Object.prototype.toString.call(list) === "[object Array]" ? list : [];
  }
  /* The code, its stage and the time; the same code again within a minute counts once (bootLog.ts reads it). */
  function keep(code) {
    if (onPanel()) return;
    try {
      var list = readLog(), now = new Date().getTime(), last = list[list.length - 1];
      if (last && last.code === code && now - last.at < 60000) return;
      list.push({ code: code, stage: "boot", at: now });
      window.localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
    } catch (e) { /* storage blocked or full: not kept */ }
  }
  /* A start that failed leaves no fragment in the address bar or the history: the QR code's #pair= secret would stay
   * there, since only the entry removes it (src/remote/pairing.ts). The fragment is not read for this: the address is
   * set to its path and query. Not at the panel's origin (its preview frame's #preview is no secret and must stay). */
  function dropFragment() {
    if (onPanel()) return;
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) { /* history unavailable: the secret expires anyway */ }
  }
  function openDiag() {
    dropFragment();
    try { window.location.hash = "diag"; } catch (e) { /* nothing */ }
    window.location.reload();
  }

  function show(code) {
    var root = doc.getElementById("root");
    if (shown || !root) return;
    shown = true;
    dropFragment();
    keep(code);
    var box = el("main", BOX_CSS);
    box.setAttribute("role", "alert");
    box.setAttribute("lang", de ? "de" : "en");
    box.appendChild(el("p", "margin:0 0 12px;max-width:30em;font-size:18px;font-weight:600", texts[code][0]));
    box.appendChild(el("p", "margin:0 0 12px;max-width:30em;color:#c4c7ce", texts[code][1]));
    box.appendChild(el("p", "margin:0 0 16px;color:#a4a8b2;font-family:ui-monospace,Consolas,monospace", "Code: " + code));
    box.appendChild(button(PRIMARY_CSS, texts.reload, function () { window.location.reload(); }));
    if (code !== "E-BROWSER-OLD") box.appendChild(el("p", "margin:16px 0 0;max-width:30em;color:#c4c7ce", texts.help));
    box.appendChild(button(LINK_CSS, texts.diag, openDiag));
    replaceRoot(root, box);
  }

  /* The last word on this start: it also replaces a notice that only said it takes long (E-BOOT-TIMEOUT). */
  function tooOld() {
    html.setAttribute("data-boot", "old");
    shown = false;
    show("E-BROWSER-OLD");
  }

  /* ---------- diagnosis view (#diag) ---------- */

  /* The browser's short name and major version (iOS: the system's version, it brings the engine); never the full agent.
   * From iOS 26 on the system stays at 18_6 or 18_7 for good: Safari's own version tells it, a Home Screen app has none. */
  function browserName() {
    var a = String(navigator.userAgent || ""), m, own, os = "";
    if (ios && (m = a.match(/iP(?:hone|ad|od).* OS (\d+)_(\d+)/))) {
      own = a.match(/Version\/(\d+)(?:\.(\d+))?/);
      if (own && +own[1] >= 26) os = " · iOS " + own[1] + "." + (own[2] || "0");
      else os = " · iOS " + m[1] + "." + m[2] + (!own && +m[1] === 18 && +m[2] >= 6 ? texts.newer : "");
    }
    if ((m = a.match(/SamsungBrowser\/(\d+)/))) return "Samsung Internet " + m[1] + os;
    if ((m = a.match(/EdgA?\/(\d+)/)) || (m = a.match(/EdgiOS\/(\d+)/))) return "Edge " + m[1] + os;
    if ((m = a.match(/Firefox\/(\d+)/)) || (m = a.match(/FxiOS\/(\d+)/))) return "Firefox " + m[1] + os;
    if ((m = a.match(/CriOS\/(\d+)/)) || (m = a.match(/Chrome\/(\d+)/))) return "Chrome " + m[1] + os;
    if ((m = a.match(/Version\/(\d+(?:\.\d+)?).*Safari/))) return "Safari " + m[1] + os;
    return texts.unknown + os;
  }

  /* The edges the page keeps free (top, right, bottom, left), asked of the browser itself. */
  function freeEdges() {
    var probe = el("div", "position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)");
    var sides = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"], found = [], i, style;
    html.appendChild(probe);
    style = window.getComputedStyle(probe);
    for (i = 0; i < sides.length; i++) found.push(String(Math.round(parseFloat(style[sides[i]]) || 0)));
    html.removeChild(probe);
    return found.join(" · ");
  }

  /* Opens the PC's socket on this page's own host and closes it at once: answered (open) or not within 5 s. */
  function probeSocket(done) {
    var finished = false, socket = null, timer;
    function end(ok) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      try { if (socket) socket.close(1000); } catch (e) { /* closed */ }
      done(ok);
    }
    try {
      socket = new window.WebSocket((window.location.protocol === "https:" ? "wss://" : "ws://") + window.location.host + "/ws");
      socket.onopen = function () { end(true); };
      socket.onerror = function () { end(false); };
      socket.onclose = function () { end(false); };
    } catch (e) { end(false); return; }
    timer = window.setTimeout(function () { end(false); }, 5000);
  }

  function showDiag(modern) {
    var root = doc.getElementById("root");
    if (!root) return;
    shown = true;
    var box = el("main", BOX_CSS);
    box.setAttribute("lang", de ? "de" : "en");
    box.appendChild(el("h1", "margin:0 0 8px;font-size:22px", texts.diagTitle));
    box.appendChild(el("p", "margin:0 0 16px;max-width:30em;color:#c4c7ce", texts.diagIntro));
    var list = el("dl", "margin:0 0 16px;width:100%;max-width:30em;text-align:left");
    function row(label, value) {
      list.appendChild(el("dt", "margin:12px 0 2px;color:#a4a8b2", label));
      var dd = el("dd", "margin:0;font-weight:600", value);
      list.appendChild(dd);
      return dd;
    }
    var secure = window.isSecureContext === true;
    row(texts.browser, browserName());
    row(texts.modern, modern ? texts.yes : texts.no);
    row(texts.home, navigator.standalone === true ? texts.yes : texts.no);
    row(texts.size, window.innerWidth + " × " + window.innerHeight + (window.screen ? texts.of + window.screen.width + " × " + window.screen.height : ""));
    row(texts.edges, freeEdges());
    row(texts.secure, secure ? texts.yes : wire ? texts.no : texts.secureNo);
    row(texts.way, wire ? texts.cable : texts.wifi);
    var socketRow = row(texts.socket, texts.checking);
    socketRow.setAttribute("aria-live", "polite");
    var log = readLog(), lines = [], i, entry, when;
    for (i = log.length - 1; i >= 0; i--) {
      entry = log[i];
      if (!entry || typeof entry.code !== "string" || !/^E-[A-Z-]{1,24}$/.test(entry.code) || typeof entry.at !== "number") continue;
      try { when = new Date(entry.at).toLocaleString(de ? "de" : "en"); } catch (e) { when = ""; }
      lines.push(entry.code + " · " + (texts.stages[entry.stage] || texts.stages.boot) + (when ? " · " + when : ""));
    }
    var codes = row(texts.codes, lines.length ? "" : texts.none);
    for (i = 0; i < lines.length; i++) codes.appendChild(el("span", "display:block;font-family:ui-monospace,Consolas,monospace;font-weight:400", lines[i]));
    box.appendChild(list);
    /* On a browser that is too old checking the connection helps nobody: what is needed instead. */
    box.appendChild(el("p", "margin:0 0 16px;max-width:30em;color:#c4c7ce", modern ? texts.help : texts["E-BROWSER-OLD"][1]));
    box.appendChild(button(PRIMARY_CSS, texts.back, function () {
      window.location.replace(window.location.pathname);
    }));
    replaceRoot(root, box);
    if (typeof window.WebSocket === "undefined") { socketRow.textContent = texts.unreached; return; }
    probeSocket(function (ok) { socketRow.textContent = ok ? texts.reached : texts.unreached; });
  }

  /* The loading text in the page's language (remote.html carries the German one). */
  var loading = doc.getElementById("boot-text");
  if (loading && !de) { loading.textContent = texts.loading; loading.parentNode.setAttribute("lang", "en"); }

  /* From a string, inside try: written as /…/ this file itself could not be read there. */
  function lookbehind() {
    try { return new RegExp("(?<=a)b").test("ab"); } catch (e) { return false; }
  }
  var script = doc.createElement("script");
  var modern = "noModule" in script && typeof Object.hasOwn === "function" && typeof window.structuredClone === "function"
    && typeof Array.prototype.at === "function" && lookbehind();
  /* #diag: only the diagnosis view; the entry sees data-boot="diag" and starts nothing (no pairing, no sign-in). */
  /* The only look at the fragment: equal to "#diag" or not (it is never kept, shown or sent; #pair= is the entry's). */
  var diagWanted = String(window.location.hash || "") === "#diag";
  if (diagWanted && !onPanel()) {
    html.setAttribute("data-boot", "diag");
    showDiag(modern);
    return;
  }
  if (!modern) { tooOld(); return; }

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

  /* This page may come from the browser's own store (never over the cable). A reload renews the page, but not always this
   * script beside it, so both are asked for anew first, for 5 s at most. Only a PC that gave the page is loaded from. */
  function loadsAnew() {
    if (wire || onPanel()) return false;
    try {
      var now = new Date().getTime();
      if (now - Number(window.sessionStorage.getItem("emberdeck.remote.anew") || 0) < 60000) return false;
      window.sessionStorage.setItem("emberdeck.remote.anew", String(now));
    } catch (e) { return false; }
    var over = false, waiting = 2, there = false;
    function end() {
      if (over) return;
      over = true;
      if (there) window.location.reload();
      else if (!settled()) show("E-BOOT-TIMEOUT");
    }
    function came() { if (--waiting === 0) end(); }
    if (typeof window.fetch !== "function") return false;
    window.fetch("/", { cache: "no-cache", credentials: "omit" }).then(function () { there = true; came(); }, end);
    window.fetch("/assets/boot.js", { cache: "no-cache", credentials: "omit" }).then(came, came);
    window.setTimeout(end, 5000);
    return true;
  }

  /* The interface's file could not be read (loadFailure.ts); prevented: the notice is shown here, the entry adds none. */
  window.addEventListener("emberdeck-too-old", function (event) { event.preventDefault(); tooOld(); });

  /* Capture phase: a script element that fails to load (the entry or a module it imports) reports here, too. */
  window.addEventListener("error", function (event) {
    if (settled()) return;
    var tag = event.target && event.target.tagName;
    if (tag && tag !== "SCRIPT") return; /* an image or stylesheet that failed: not the start */
    if (tag) { if (!loadsAnew()) show("E-BOOT-ERROR"); return; } /* a script file that did not load */
    /* Before the entry ran only its own scripts can be at fault; later a SyntaxError may be any text (JSON.parse). */
    if (state() === null && event.error && event.error.name === "SyntaxError") { tooOld(); return; }
    failed();
  }, true);
  window.addEventListener("unhandledrejection", failed);
  window.setTimeout(function () {
    if (state() === null) show("E-BOOT-TIMEOUT");
  }, TIMEOUT_MS);
})();
