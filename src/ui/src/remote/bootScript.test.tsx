// The phone page's start guard (public/assets/boot.js, a classic ES5 script before the entry): instead of a dark empty
// page a notice with a code when the browser is too old, when the start fails or when the entry never runs. Run here in
// happy-dom with the page's own start screen (remote.html).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOOT_CODES, BOOT_TIMEOUT_MS, TOO_OLD_EVENT, bootGerman, markBoot } from "./bootCodes";
import { BOOT_LOG_KEY, readBootLog } from "./bootLog";

const ui = join(__dirname, "..", "..");
const source = readFileSync(join(ui, "public", "assets", "boot.js"), "utf8");
const page = readFileSync(join(ui, "remote.html"), "utf8");
const body = /<body>([\s\S]*?)<script/.exec(page)?.[1] ?? "";

/** Runs boot.js like the page does: after the start screen, before the entry. Listeners it adds are removed afterwards. */
const added: [string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined][] = [];
let lastLocation: { hash: string } = { hash: "" };
/** What the script did to the address, in order: "replace <url>" (history.replaceState) and "hash <value>" (set). */
let addressLog: string[] = [];
/** An engine whose regular expressions know no lookbehind (Safari before 16.4), while `run` runs. */
function withoutLookbehind(run: () => void) {
  const Real = RegExp;
  vi.stubGlobal("RegExp", function OldRegExp(pattern: string, flags?: string) {
    if (/\(\?<[=!]/.test(String(pattern))) throw new SyntaxError("Invalid regular expression: invalid group specifier name");
    return new Real(pattern, flags);
  });
  try { run(); } finally { vi.stubGlobal("RegExp", Real); }
}
/** How often the script read location.hash (the fragment may hold the pairing secret). */
let hashReads = 0;
function runBoot(without?: string, hostname = "192.0.2.20", page: { hash?: string; search?: string; replace?: (url: string) => void } = {}) {
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => { added.push([type, listener, options]); add(type, listener, options); });
  // `without`: a global the script sees missing (an older engine); happy-dom itself keeps it. `hostname`: the address
  // the page was opened at (the PC's Wi-Fi address, or 127.0.0.1 over the cable). `page.hash`: its fragment.
  let hash = page.hash ?? "";
  const where = {
    hostname, pathname: "/", search: page.search ?? "", protocol: "http:", host: hostname,
    get hash() { hashReads++; return hash; },
    set hash(value: string) { addressLog.push(`hash ${value}`); hash = value; },
    reload: () => window.location.reload(), replace: page.replace ?? (() => undefined),
  };
  const history = { replaceState: (_data: unknown, _unused: string, url: string) => { addressLog.push(`replace ${url}`); } };
  lastLocation = where;
  const seen = new Proxy(window, { get: (target, key) => {
    if (key === without) return undefined;
    if (key === "location") return where;
    if (key === "history") return history;
    const value = Reflect.get(target, key) as unknown;
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  } });
  new Function("window", source)(seen);
  spy.mockRestore();
}
const notice = () => document.querySelector("#root [role=alert]");

beforeEach(() => {
  vi.useFakeTimers();
  addressLog = [];
  hashReads = 0;
  document.documentElement.removeAttribute("data-boot");
  document.body.innerHTML = body;
  localStorage.clear();
  // The page has loaded anew for a missing file just now (else it does that first), and nothing is ever really asked for.
  sessionStorage.setItem("emberdeck.remote.anew", String(Date.now()));
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
});
afterEach(() => {
  for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-boot");
});

describe("boot.js", () => {
  it("is plain ES5 that writes only fixed texts and never reads the address", () => {
    expect(source).not.toMatch(/=>|`|\blet\s|\bconst\s|\bclass\s|\basync\b|\?\?|\?\./);
    expect(source).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
    // The fragment carries the pairing secret: never read, shown or logged; no error message shown either. The only
    // exceptions, exactly these: comparing it with "#diag" (the diagnosis view), setting it to "diag" to open it, and
    // dropping it after a failed start by setting the address to its path and query (the query is no secret).
    const allowed = ['var diagWanted = String(window.location.hash || "") === "#diag";', 'window.location.hash = "diag";',
      'window.history.replaceState(null, "", window.location.pathname + window.location.search);'];
    for (const line of allowed) expect(source).toContain(line);
    expect(allowed.reduce((text, line) => text.split(line).join(""), source)).not.toMatch(/location\.(hash|href|search)|console\.|\.message\b|\.filename\b/);
    expect(source).toContain(`TIMEOUT_MS = ${BOOT_TIMEOUT_MS}`);
    for (const code of [BOOT_CODES.bootError, BOOT_CODES.bootTimeout, BOOT_CODES.browserOld]) expect(source).toContain(`"${code}"`);
  });

  it("leaves the start screen alone while the entry starts in time", () => {
    runBoot();
    expect(document.getElementById("boot-text")?.textContent).toBe("EmberDeck lädt …");
    markBoot("module");
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 1000);
    expect(notice()).toBeNull();
  });

  it("says E-BOOT-TIMEOUT with Neu laden when the entry never runs", () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    runBoot();
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS - 100);
    expect(notice()).toBeNull();
    vi.advanceTimersByTime(200);
    expect(notice()?.textContent).toContain("EmberDeck lädt nicht.");
    expect(notice()?.textContent).toContain("Code: E-BOOT-TIMEOUT");
    const button = notice()!.querySelector("button")!;
    expect(button.textContent).toBe("Neu laden");
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("says E-BOOT-ERROR on an error or a script that fails before the interface is there, not after", () => {
    runBoot();
    window.dispatchEvent(new ErrorEvent("error", { message: "x" }));
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");

    document.body.innerHTML = body;
    runBoot();
    const img = document.createElement("img");
    document.body.append(img);
    img.dispatchEvent(new Event("error"));
    expect(notice()).toBeNull(); // an image is not the start
    const script = document.createElement("script");
    document.body.append(script);
    script.dispatchEvent(new Event("error"));
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");

    document.body.innerHTML = body;
    markBoot("mounted");
    runBoot();
    window.dispatchEvent(new ErrorEvent("error", { message: "later" }));
    expect(notice()).toBeNull();
  });

  it("loads anew once when a script of a page from the browser's own store is gone, then says so", async () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    const fetched = vi.fn((_path: string, _init?: RequestInit) => Promise.resolve({}));
    vi.stubGlobal("fetch", fetched);
    sessionStorage.clear();
    const missing = async (hostname?: string) => {
      document.body.innerHTML = body;
      runBoot(undefined, hostname);
      const script = document.createElement("script");
      document.body.append(script);
      script.dispatchEvent(new Event("error"));
      for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
      await vi.advanceTimersByTimeAsync(0);
    };
    await missing();
    // What the browser kept is asked for anew first: the page alone would come with the old start script.
    expect(fetched.mock.calls).toEqual([["/", { cache: "no-cache", credentials: "omit" }], ["/assets/boot.js", { cache: "no-cache", credentials: "omit" }]]);
    expect(reload).toHaveBeenCalledOnce();
    expect(notice()).toBeNull();
    // Still gone after that: no loop, the notice with its button.
    await missing();
    expect(reload).toHaveBeenCalledOnce();
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");
    vi.setSystemTime(Date.now() + 61_000);
    // The page came and this script hangs: that holds nothing up for long.
    fetched.mockImplementation((path) => (path === "/" ? Promise.resolve({}) : new Promise(() => undefined)));
    await missing();
    expect(reload).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(reload).toHaveBeenCalledTimes(2);
    // Over the cable nothing is ever kept.
    sessionStorage.clear();
    await missing("127.0.0.1");
    expect(reload).toHaveBeenCalledTimes(2);
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");
  });

  it("a script of the kept page is gone and the PC does not answer: it says so and never loads anew, which would leave nothing on the screen", async () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    const start = async (answer: (path: string) => Promise<unknown>) => {
      sessionStorage.clear();
      document.body.innerHTML = body;
      for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
      vi.stubGlobal("fetch", vi.fn(answer));
      runBoot();
      const script = document.createElement("script");
      document.body.append(script);
      script.dispatchEvent(new Event("error"));
      await vi.advanceTimersByTimeAsync(0);
    };
    // Refused: at once, also when nothing is heard of the other file.
    await start((path) => (path === "/" ? Promise.reject(new TypeError("offline")) : new Promise(() => undefined)));
    expect(notice()?.textContent).toContain("Code: E-BOOT-TIMEOUT");
    // What it may be, in the words of a page whose files do not come.
    expect(notice()?.textContent).toContain("Die Seite kam an, ihre Dateien aber nicht.");
    expect(notice()?.textContent).toContain("Läuft EmberDeck am PC?");
    // Asleep: silent.
    await start(() => new Promise(() => undefined));
    expect(notice()).toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(notice()?.textContent).toContain("Code: E-BOOT-TIMEOUT");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it("says E-BROWSER-OLD on a browser without what the interface needs, in English for an English phone", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
    runBoot("structuredClone");
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");
    expect(notice()?.textContent).toContain("This browser is too old for EmberDeck.");
    expect(notice()?.textContent).toContain("Chrome 122");
    expect(notice()?.textContent).toContain("EmberDeck app");
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(notice()?.querySelector("button")?.textContent).toBe("Reload");
  });

  it("translates the loading text for an English phone and sets the page's language to match", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    runBoot();
    expect(document.getElementById("boot-text")?.textContent).toBe("Loading EmberDeck …");
    expect(document.documentElement.lang).toBe("en");
    document.body.innerHTML = body;
    vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
    runBoot();
    expect(document.documentElement.lang).toBe("de");
  });

  it("says E-BROWSER-OLD where the interface's scripts cannot be read (no lookbehind), although every method is there", () => {
    withoutLookbehind(() => runBoot());
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    // The diagnosis view of the same browser says so, too.
    document.body.innerHTML = body;
    document.documentElement.removeAttribute("data-boot");
    vi.stubGlobal("WebSocket", class { onopen = null; onerror = null; onclose = null; close() { /* nothing */ } });
    withoutLookbehind(() => runBoot(undefined, "192.0.2.20", { hash: "#diag" }));
    const labels = [...document.querySelectorAll("#root dt")];
    expect(labels.find((dt) => dt.textContent === "Browser aktuell genug")?.nextElementSibling?.textContent).toBe("nein");
    // It says what is needed instead of sending the person to check the connection.
    expect(document.querySelector("#root main")?.textContent).toContain("Chrome 122");
    expect(document.querySelector("#root main")?.textContent).not.toContain("prüft die Verbindung");
  });

  it("does not turn away a browser for what only the look needs (container queries, color-mix, relative colours)", () => {
    vi.stubGlobal("CSS", { supports: () => false });
    runBoot();
    expect(document.documentElement.getAttribute("data-boot")).toBeNull();
    expect(notice()).toBeNull();
  });

  it("does not send a device that is too old to check its connection", () => {
    withoutLookbehind(() => runBoot());
    expect(notice()?.textContent).not.toContain("prüft die Verbindung");
    // The diagnosis view stays, and reloading (after an update).
    expect([...notice()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Neu laden", "Diagnose anzeigen"]);
  });

  it("says too old when the entry cannot be read (a syntax error before it ran), but not for one while it runs", () => {
    runBoot();
    window.dispatchEvent(new ErrorEvent("error", { message: "x", error: new SyntaxError("Unexpected token") }));
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");

    // While the entry runs, a SyntaxError may be any text it could not read (JSON.parse): as every passing error.
    document.body.innerHTML = body;
    document.documentElement.removeAttribute("data-boot");
    for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
    runBoot();
    markBoot("module");
    window.dispatchEvent(new ErrorEvent("error", { message: "x", error: new SyntaxError("Unexpected token") }));
    expect(notice()).toBeNull();
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");
  });

  it("shows the notice for the entry when the interface's file cannot be read (TOO_OLD_EVENT)", () => {
    runBoot();
    markBoot("failed");
    const event = new Event(TOO_OLD_EVENT, { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true); // the entry shows no notice of its own
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");
  });

  it("replaces the notice that the start takes long once the interface's file turns out to be unreadable", () => {
    runBoot();
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(notice()?.textContent).toContain("Code: E-BOOT-TIMEOUT");
    window.dispatchEvent(new Event(TOO_OLD_EVENT, { cancelable: true }));
    expect(document.querySelectorAll("#root [role=alert]")).toHaveLength(1);
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
  });

  it("asks an iPhone or iPad to update iOS, every other phone the browser", () => {
    const agent = vi.spyOn(navigator, "userAgent", "get");
    agent.mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1");
    runBoot("structuredClone");
    expect(notice()?.textContent).toContain("Das System dieses Geräts ist zu alt für EmberDeck.");
    expect(notice()?.textContent).toContain("EmberDeck braucht iOS bzw. iPadOS 17 oder neuer.");
    expect(notice()?.textContent).toContain("Lässt sich das Gerät nicht auf Version 17 aktualisieren, kann es EmberDeck nicht anzeigen.");
    expect(notice()?.textContent).not.toContain("Chrome");
    // iPadOS says it is a Mac, with touch.
    document.body.innerHTML = body;
    agent.mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Safari/605.1.15");
    vi.spyOn(navigator, "maxTouchPoints", "get").mockReturnValue(5);
    runBoot("structuredClone");
    expect(notice()?.textContent).toContain("iPadOS");
    document.body.innerHTML = body;
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    withoutLookbehind(() => runBoot());
    expect(notice()?.textContent).toContain("This device's system is too old for EmberDeck.");
    expect(notice()?.textContent).toContain("EmberDeck needs iOS or iPadOS 17 or later.");
    expect(notice()?.textContent).toContain("A device that cannot be updated to version 17 cannot show EmberDeck.");
    document.body.innerHTML = body;
    vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
    agent.mockReturnValue("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/97.0.0.0 Mobile Safari/537.36");
    runBoot("structuredClone");
    expect(notice()?.textContent).toContain("Dieser Browser ist zu alt für EmberDeck.");
    expect(notice()?.textContent).toContain("Chrome 122 oder neuer");
    expect(notice()?.textContent).toContain("EmberDeck-App");
    expect(notice()?.textContent).not.toContain("iOS");
  });

  it("asks about the USB cable instead of the Wi-Fi when the page came over the cable", () => {
    runBoot(undefined, "127.0.0.1");
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(notice()?.textContent).toContain("Steckt das USB-Kabel noch?");
    expect(notice()?.textContent).not.toContain("WLAN");
    document.body.innerHTML = body;
    for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
    runBoot(undefined, "192.0.2.20");
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(notice()?.textContent).toContain("Sind Handy und PC im selben WLAN?");
  });

  it("leaves a running entry's own errors to the entry: a passing error shows nothing, a stuck start does after a while", () => {
    runBoot();
    markBoot("module");
    // The entry's own report of a failed interface file (it marks itself failed first) and a passing rejection.
    window.dispatchEvent(new ErrorEvent("error", { message: "passing" }));
    window.dispatchEvent(new Event("unhandledrejection"));
    expect(notice()).toBeNull();
    markBoot("mounted");
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(notice()).toBeNull();

    // The entry threw and got no further: E-BOOT-ERROR, but only after the wait.
    document.body.innerHTML = body;
    document.documentElement.removeAttribute("data-boot");
    for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
    runBoot();
    markBoot("module");
    window.dispatchEvent(new ErrorEvent("error", { message: "stuck" }));
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS - 100);
    expect(notice()).toBeNull();
    vi.advanceTimersByTime(200);
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");

    // A script file that fails to load still counts at once.
    document.body.innerHTML = body;
    document.documentElement.removeAttribute("data-boot");
    for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
    runBoot();
    markBoot("module");
    const script = document.createElement("script");
    document.body.append(script);
    script.dispatchEvent(new Event("error"));
    expect(notice()?.textContent).toContain("Code: E-BOOT-ERROR");
  });

  it("keeps the shown code on the device (code, stage, time only) and offers the next step and the diagnosis view", () => {
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    runBoot();
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    const kept = JSON.parse(localStorage.getItem(BOOT_LOG_KEY) ?? "[]") as Record<string, unknown>[];
    expect(kept).toHaveLength(1);
    expect(Object.keys(kept[0]).sort()).toEqual(["at", "code", "stage"]);
    expect(kept[0]).toMatchObject({ code: "E-BOOT-TIMEOUT", stage: "boot" });
    expect(notice()?.textContent).toContain("Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“");
    const diag = [...notice()!.querySelectorAll("button")].find((b) => b.textContent === "Diagnose anzeigen")!;
    diag.click();
    expect(lastLocation.hash).toBe("diag");
    expect(reload).toHaveBeenCalledTimes(1);
    // What bootLog.ts reads back (and sends after the next sign-in).
    expect(readBootLog(Date.now())).toEqual([{ code: "E-BOOT-TIMEOUT", stage: "boot", at: kept[0].at }]);
  });

  it("drops the fragment (the pairing secret) from the address and the history with every notice, without reading it", () => {
    vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    const secret = { hash: "#pair=AAAAAAAAAAAAAAAAAAAAAA", search: "?v=1" };
    // E-BOOT-TIMEOUT: nothing while the start may still go on, then the address without its fragment.
    runBoot(undefined, "192.0.2.20", secret);
    expect(hashReads).toBe(1); // the one comparison with "#diag"
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS - 100);
    expect(addressLog).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(notice()?.textContent).toContain("Code: E-BOOT-TIMEOUT");
    expect(addressLog).toEqual(["replace /?v=1"]);
    // The way to the diagnosis view: dropped (again) before "#diag" is set, so no history entry keeps the secret.
    [...notice()!.querySelectorAll("button")].find((b) => b.textContent === "Diagnose anzeigen")!.click();
    expect(addressLog).toEqual(["replace /?v=1", "replace /?v=1", "hash diag"]);
    expect(hashReads).toBe(1);

    // E-BROWSER-OLD and E-BOOT-ERROR alike.
    for (const run of [() => runBoot("structuredClone", "192.0.2.20", secret), () => { runBoot(undefined, "127.0.0.1", secret); window.dispatchEvent(new ErrorEvent("error", { message: "x" })); }]) {
      document.body.innerHTML = body;
      document.documentElement.removeAttribute("data-boot");
      for (const [type, listener, options] of added.splice(0)) window.removeEventListener(type, listener, options);
      addressLog = [];
      hashReads = 0;
      run();
      expect(notice()?.textContent).toMatch(/Code: E-(BROWSER-OLD|BOOT-ERROR)/);
      expect(addressLog).toEqual(["replace /?v=1"]);
      expect(hashReads).toBe(1);
    }
  });

  it("leaves the address alone for the diagnosis view itself and in the device centre's preview", () => {
    vi.stubGlobal("WebSocket", class { onopen = null; onerror = null; onclose = null; close() { /* nothing */ } });
    runBoot(undefined, "192.0.2.20", { hash: "#diag" });
    expect(document.documentElement.getAttribute("data-boot")).toBe("diag");
    expect(addressLog).toEqual([]);
    // The preview frame's own fragment (#preview) is no secret and must stay for its reload.
    document.body.innerHTML = body;
    document.documentElement.removeAttribute("data-boot");
    runBoot("structuredClone", "emberdeck.local", { hash: "#preview" });
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(addressLog).toEqual([]);
  });

  it("keeps nothing in the device centre's preview (the panel's own storage)", () => {
    runBoot("structuredClone", "emberdeck.local");
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(localStorage.getItem(BOOT_LOG_KEY)).toBeNull();
  });

  it("shows the diagnosis view for #diag: no start, no pairing, the socket opened and closed, the kept codes", () => {
    const sockets: { url: string; closed: number | null; onopen: (() => void) | null }[] = [];
    vi.stubGlobal("WebSocket", class {
      url: string; closed: number | null = null; onopen: (() => void) | null = null; onerror = null; onclose = null;
      constructor(url: string) { this.url = url; sockets.push(this); }
      close(code: number) { this.closed = code; }
    });
    localStorage.setItem(BOOT_LOG_KEY, JSON.stringify([{ code: "E-INIT-TIMEOUT", stage: "init", at: Date.now() }, { code: "<b>x</b>", at: 1 }]));
    const replace = vi.fn();
    runBoot(undefined, "192.0.2.20", { hash: "#diag", replace });
    expect(document.documentElement.getAttribute("data-boot")).toBe("diag");
    const view = document.querySelector("#root main")!;
    expect(view.querySelector("h1")?.textContent).toBe("Diagnose");
    expect(view.textContent).toContain("WLAN");
    expect(view.textContent).toContain("nein (im WLAN normal)");
    expect(view.textContent).toContain("E-INIT-TIMEOUT · Erste Daten");
    expect(view.textContent).not.toContain("<b>");
    // Never the address of the page.
    expect(view.textContent).not.toContain("192.0.2.20");
    expect(view.textContent).toContain("wird geprüft …");
    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe("ws://192.0.2.20/ws");
    sockets[0].onopen?.();
    expect(sockets[0].closed).toBe(1000);
    expect(view.textContent).toContain("erreichbar");
    expect(view.textContent).not.toContain("nicht erreichbar");
    // A later error or the start's timer changes nothing; the entry starts nothing over it (remoteMain.tsx).
    window.dispatchEvent(new ErrorEvent("error", { message: "x" }));
    vi.advanceTimersByTime(BOOT_TIMEOUT_MS + 100);
    expect(document.querySelector("#root h1")?.textContent).toBe("Diagnose");
    view.querySelector("button")!.click();
    expect(replace).toHaveBeenCalledWith("/");
  });

  it("names the system of an iPhone only as far as it says so: from iOS 26 on it stays at 18 for good", () => {
    const agent = vi.spyOn(navigator, "userAgent", "get");
    vi.stubGlobal("WebSocket", class { onopen = null; onerror = null; onclose = null; close() { /* nothing */ } });
    const says = (ua: string) => { agent.mockReturnValue(ua); document.body.innerHTML = body; runBoot(undefined, "192.0.2.20", { hash: "#diag" }); return document.querySelector("#root dd")!.textContent; };
    const phone = (system: string, tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${system} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}Mobile/15E148`;
    expect(says(phone("17_5", "Version/17.5 ") + " Safari/604.1")).toBe("Safari 17.5 · iOS 17.5");
    expect(says(phone("18_6", "Version/26.1 ") + " Safari/604.1")).toBe("Safari 26.1 · iOS 26.1");
    // The Home Screen app says no version of its own.
    expect(says(phone("18_7", ""))).toBe("Unbekannt · iOS 18.7 oder neuer".replace("Unbekannt", "unbekannt"));
    expect(says(phone("18_5", ""))).toBe("unbekannt · iOS 18.5");
    expect(says(phone("18_6", "CriOS/140.0.0.0 "))).toBe("Chrome 140 · iOS 18.6 oder neuer");
  });

  it("shows in the diagnosis view how the page is opened and how large it is, in numbers only", () => {
    vi.stubGlobal("WebSocket", class { onopen = null; onerror = null; onclose = null; close() { /* nothing */ } });
    vi.stubGlobal("innerWidth", 402); vi.stubGlobal("innerHeight", 812);
    vi.stubGlobal("screen", { width: 402, height: 874 });
    const rows = () => Object.fromEntries([...document.querySelectorAll("#root dt")].map((dt) => [dt.textContent, dt.nextElementSibling!.textContent]));
    runBoot(undefined, "192.0.2.20", { hash: "#diag" });
    expect(rows()).toMatchObject({ "Vom Home-Bildschirm geöffnet": "nein", "Seite und Bildschirm": "402 × 812 von 402 × 874" });
    expect(rows()["Freie Ränder"]).toMatch(/^\d+ · \d+ · \d+ · \d+$/);
  });

  it("says when the PC's socket does not answer in the diagnosis view", () => {
    vi.stubGlobal("WebSocket", class { onopen = null; onerror = null; onclose = null; close() { /* nothing */ } });
    runBoot(undefined, "127.0.0.1", { hash: "#diag" });
    expect(document.querySelector("#root main")?.textContent).toContain("USB-Kabel");
    vi.advanceTimersByTime(5100);
    expect(document.querySelector("#root main")?.textContent).toContain("nicht erreichbar");
  });
});

describe("start codes", () => {
  it("are distinct and stable in form", () => {
    const codes = Object.values(BOOT_CODES);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^E-[A-Z]+-[A-Z]+$/);
  });

  it("follow the language last used on the device, else the browser's", () => {
    const store = (value: string | null) => ({ getItem: () => value });
    expect(bootGerman(store("en"), "de-DE")).toBe(false);
    expect(bootGerman(store("de"), "en-US")).toBe(true);
    expect(bootGerman(store(null), "de-AT")).toBe(true);
    expect(bootGerman(undefined, "fr-FR")).toBe(false);
    expect(bootGerman({ getItem: () => { throw new Error("blocked"); } }, "de")).toBe(true);
  });
});
