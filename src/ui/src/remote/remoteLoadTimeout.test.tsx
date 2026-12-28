// The phone page's interface file hangs (no answer, no error): instead of a dark page for good, the entry shows a notice
// with E-LOAD-TIMEOUT and "Neu laden" after LOAD_TIMEOUT_MS, and keeps waiting. The start signal tells boot.js that the
// entry runs (and, at the panel's origin outside the preview, that it shows nothing).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_TIMEOUT_MS } from "./bootCodes";
import { BOOT_LOG_KEY } from "./bootLog";
import { soon } from "../test/soon";

// The interface's file never arrives, unless a test lets it (`file.arrive`; the entries of earlier tests may wait on the
// same file and start with it).
const file = vi.hoisted(() => ({ arrive: (_module: object) => undefined as void }));
vi.mock("./RemoteApp", () => new Promise<object>((resolve) => { file.arrive = resolve; }));

function at(url: string) {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);
  document.body.innerHTML = '<div id="root"><main id="boot" role="status"><p id="boot-text">EmberDeck lädt …</p></main></div>';
}

beforeEach(() => {
  vi.resetModules(); localStorage.clear(); sessionStorage.clear(); document.documentElement.removeAttribute("data-boot");
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("the interface's file hangs", () => {
  it("shows E-LOAD-TIMEOUT with Neu laden after the wait, and keeps the start screen until then", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    at("http://192.0.2.10:47823/");
    await import("../remoteMain");
    expect(document.documentElement.getAttribute("data-boot")).toBe("module");
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS - 100);
    expect(document.getElementById("boot-text")).not.toBeNull();
    vi.advanceTimersByTime(200);
    const notice = document.querySelector("#root [role=alert]");
    expect(notice?.textContent).toContain("EmberDeck lädt ungewöhnlich lange.");
    expect(notice?.textContent).toContain("Code: E-LOAD-TIMEOUT");
    expect(notice?.querySelector("button")?.textContent).toBe("Neu laden");
  });

  it("over the cable asks about the cable, and forgets the code once the file arrives after all (a slow start, no failure)", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    at("http://127.0.0.1:47823/");
    // A code of an earlier page load stays: that start really did not get through.
    const earlier = { code: "E-LOAD-TIMEOUT", stage: "load", at: Date.now() - 6 * 60 * 60_000 };
    localStorage.setItem(BOOT_LOG_KEY, JSON.stringify([earlier]));
    await import("../remoteMain");
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS + 100);
    const notice = document.querySelector("#root [role=alert]");
    expect(notice?.textContent).toContain("Code: E-LOAD-TIMEOUT");
    expect(notice?.textContent).toContain("Steckt das USB-Kabel noch?");
    expect(notice?.textContent).not.toContain("WLAN");
    expect(JSON.parse(localStorage.getItem(BOOT_LOG_KEY)!)).toHaveLength(2);
    // The file arrives: the interface starts, and this load's E-LOAD-TIMEOUT is never reported.
    const startRemote = vi.fn();
    file.arrive({ startRemote });
    await soon(() => expect(document.documentElement.getAttribute("data-boot")).toBe("mounted"));
    expect(startRemote).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(BOOT_LOG_KEY)!)).toEqual([earlier]);
  });

  it("in English on a phone whose last language was English", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    at("http://192.0.2.10:47823/");
    localStorage.setItem("emberdeck-language", "en");
    await import("../remoteMain");
    vi.advanceTimersByTime(LOAD_TIMEOUT_MS + 100);
    expect(document.querySelector("#root [role=alert]")?.textContent).toContain("Code: E-LOAD-TIMEOUT");
    expect(document.querySelector("#root [role=alert] button")?.textContent).toBe("Reload");
  });

  it("a frame at the panel's origin outside the preview clears the loading text and tells boot.js it is idle", async () => {
    at("https://emberdeck.local/remote.html");
    await import("../remoteMain");
    expect(document.documentElement.getAttribute("data-boot")).toBe("idle");
    expect(document.getElementById("root")?.childElementCount).toBe(0);
  });

  it("starts nothing over boot.js's notice on a browser that is too old", async () => {
    at("http://192.0.2.10:47823/");
    document.documentElement.setAttribute("data-boot", "old");
    await import("../remoteMain");
    const { hostRole } = await import("../transport");
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");
    expect(hostRole()).toBe("panel"); // no transport chosen
    expect(document.querySelector("#root [role=alert]")).toBeNull();
  });
});
