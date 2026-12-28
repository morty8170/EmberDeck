// The phone page whose interface file does not load (finding E-6): it reloads once for the current files, never in a
// loop, and otherwise shows a plain notice with "Neu laden" instead of an empty page. The entry (remoteMain.tsx) wires
// it to its dynamic import.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOO_OLD_EVENT } from "./bootCodes";
import { BOOT_LOG_KEY, readBootLog } from "./bootLog";
import { handleLoadFailure, showLoadTimeout, startHelp } from "./loadFailure";
import { RELOAD_KEY } from "./reloadGuard";

vi.mock("./RemoteApp", () => { throw new Error("Failed to fetch dynamically imported module: ./RemoteApp-AbCdEfGh.js"); });

function memory(): Pick<Storage, "getItem" | "setItem"> {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

beforeEach(() => { document.body.innerHTML = '<div id="root"></div>'; sessionStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("the phone page's interface does not load", () => {
  it("reloads once, then shows the notice with the way to reload by hand", () => {
    const storage = memory();
    const reload = vi.fn();
    const root = document.getElementById("root");
    expect(handleLoadFailure({ root, storage, reload, language: "de-DE", now: 1_000 })).toBe("reloaded");
    expect(handleLoadFailure({ root, storage, reload, language: "de-DE", now: 2_000 })).toBe("reloaded");
    expect(reload).toHaveBeenCalledTimes(2);
    // A third failure within the minute: no loop, the notice instead.
    expect(handleLoadFailure({ root, storage, reload, language: "de-DE", now: 3_000 })).toBe("notice");
    expect(reload).toHaveBeenCalledTimes(2);
    const notice = root!.querySelector("[role=alert]")!;
    expect(notice.textContent).toContain("EmberDeck ließ sich nicht laden. Bitte die Seite neu laden.");
    expect(notice.textContent).toContain("Code: E-LOAD-FAILED");
    expect(document.documentElement.getAttribute("data-boot")).toBe("failed");
    notice.querySelector("button")!.click();
    expect(reload).toHaveBeenCalledTimes(3);
    // In English, and without a usable storage (it cannot count): the notice at once.
    expect(handleLoadFailure({ root, storage: undefined, reload, language: "en-GB", now: 4_000 })).toBe("notice");
    expect(root!.textContent).toContain("EmberDeck could not be loaded. Please reload the page.");
  });

  it("asks for the start anew first, and stays with the notice when the PC does not answer: a reload would leave nothing", async () => {
    const root = document.getElementById("root")!, reload = vi.fn();
    const fails = (there: boolean) => handleLoadFailure({ root, storage: memory(), reload, renew: async () => there, language: "de-DE", now: Date.now() });
    expect(fails(true)).toBe("reloaded");
    expect(reload).not.toHaveBeenCalled();
    await flush();
    expect(reload).toHaveBeenCalledOnce();
    expect(root.textContent).toBe("");
    expect(fails(false)).toBe("reloaded");
    await flush();
    expect(reload).toHaveBeenCalledOnce();
    expect(root.textContent).toContain("Code: E-LOAD-FAILED");
    expect(root.textContent).toContain("Läuft EmberDeck am PC?");
    // By hand it loads whatever the PC says.
    root.querySelector("button")!.click();
    await flush();
    expect(reload).toHaveBeenCalledTimes(2);
    localStorage.removeItem(BOOT_LOG_KEY);
  });

  it("keeps the code for the PC and names the next step there and the diagnosis view", () => {
    localStorage.removeItem(BOOT_LOG_KEY);
    const root = document.getElementById("root")!;
    handleLoadFailure({ root, storage: undefined, reload: vi.fn(), language: "de-DE", now: Date.now() });
    expect(readBootLog(Date.now()).map((e) => [e.code, e.stage])).toEqual([["E-LOAD-FAILED", "load"]]);
    expect(root.textContent).toContain("Am PC: Einstellungen → Handy & Tablet → „Es klappt nicht?“");
    showLoadTimeout(root, false, vi.fn());
    expect(root.textContent).toContain("Settings → Phone & tablet → “Not working?”");
    expect([...root.querySelectorAll("button")].some((b) => b.textContent === "Show diagnostics")).toBe(true);
    expect(readBootLog(Date.now()).map((e) => e.code)).toEqual(["E-LOAD-FAILED", "E-LOAD-TIMEOUT"]);
    const open = vi.fn();
    expect(startHelp(true, open).onDiag).toBe(open);
    localStorage.removeItem(BOOT_LOG_KEY);
  });

  it("over the USB cable asks about the cable and the PC's USB switch, never about the Wi-Fi", () => {
    const root = document.getElementById("root")!;
    handleLoadFailure({ root, storage: undefined, reload: vi.fn(), language: "de-DE", now: Date.now(), cable: true });
    expect(root.textContent).toContain("Hilft das nicht: Steckt das USB-Kabel noch? Ist „USB-Verbindung erlauben“ am PC an? Läuft EmberDeck am PC?");
    expect(root.textContent).not.toContain("WLAN");
    handleLoadFailure({ root, storage: undefined, reload: vi.fn(), language: "en-GB", now: Date.now(), cable: true });
    expect(root.textContent).toContain("If that does not help: is the USB cable still plugged in? Is “Allow the USB connection” on at the PC? Is EmberDeck running on the PC?");
    expect(root.textContent).not.toContain("Wi-Fi");
    showLoadTimeout(root, true, vi.fn(), true);
    expect(root.textContent).toContain("Steckt das USB-Kabel noch?");
    expect(root.textContent).not.toContain("WLAN");
    showLoadTimeout(root, false, vi.fn(), true);
    expect(root.textContent).toContain("Is the USB cable still plugged in?");
    expect(root.textContent).not.toContain("Wi-Fi");
    // Over the Wi-Fi as before.
    showLoadTimeout(root, true, vi.fn());
    expect(root.textContent).toContain("Ist das WLAN schwach");
    localStorage.removeItem(BOOT_LOG_KEY);
  });

  it("a file the browser cannot read (SyntaxError) is a browser too old: boot.js says so, not E-LOAD-FAILED", () => {
    const root = document.getElementById("root")!, reload = vi.fn(), bootSays = vi.fn((event: Event) => event.preventDefault());
    const failed = (error: unknown, storage?: ReturnType<typeof memory>) => handleLoadFailure({ root, storage, reload, language: "de-DE", now: Date.now(), error });
    window.addEventListener(TOO_OLD_EVENT, bootSays);
    try {
      // The file may only have arrived damaged: the reloads it is allowed come first.
      expect(failed(new SyntaxError("x"), memory())).toBe("reloaded");
      expect(bootSays).not.toHaveBeenCalled();
      expect(failed(new SyntaxError("x"))).toBe("notice");
      expect(bootSays).toHaveBeenCalledTimes(1);
      expect(root.textContent).not.toContain("E-LOAD-FAILED");
      // A fault of the network stays what it was.
      expect(failed(new TypeError("Importing a module script failed."))).toBe("notice");
      expect(bootSays).toHaveBeenCalledTimes(1);
      expect(root.textContent).toContain("Code: E-LOAD-FAILED");
    } finally { window.removeEventListener(TOO_OLD_EVENT, bootSays); }
    // A start page without that part (kept from an older version): the entry's own notice, never an empty page.
    root.replaceChildren();
    expect(failed(new SyntaxError("x"))).toBe("notice");
    expect(root.textContent).toContain("Code: E-LOAD-FAILED");
    localStorage.removeItem(BOOT_LOG_KEY);
  });

  it("names the button on the PC in both languages (the phone's language may not be the PC's)", () => {
    for (const german of [true, false]) {
      const text = startHelp(german).text;
      expect(text).toContain("„Es klappt nicht?“");
      expect(text).toContain("“Not working?”");
    }
  });

  it("the entry stays on its page with the notice while the PC is off, although it may still load anew", async () => {
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL("http://192.0.2.10:47823/remote.html");
    document.body.innerHTML = '<div id="root"></div>';
    vi.stubGlobal("reportError", vi.fn());
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    const reload = vi.spyOn(window.location, "reload").mockImplementation(() => undefined);
    vi.resetModules();
    await import("../remoteMain");
    await flush();
    await flush();
    expect(reload).not.toHaveBeenCalled();
    expect(document.querySelector("#root [role=alert]")?.textContent).toContain("Code: E-LOAD-FAILED");
    reload.mockRestore();
  });

  it("the entry shows the notice when its interface file is missing (after the reloads it was allowed)", async () => {
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL("http://192.0.2.10:47823/remote.html");
    document.body.innerHTML = '<div id="root"></div>';
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify([Date.now() - 2_000, Date.now() - 1_000]));
    vi.stubGlobal("reportError", vi.fn());
    vi.resetModules();
    await import("../remoteMain");
    await flush();
    expect(document.querySelector("#root [role=alert]")?.querySelector("button")).not.toBeNull();
  });
});
