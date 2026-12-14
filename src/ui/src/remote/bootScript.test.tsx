// The phone page's start guard (public/assets/boot.js, a classic ES5 script before the entry): instead of a dark empty
// page a notice with a code when the browser is too old, when the start fails or when the entry never runs. Run here in
// happy-dom with the page's own start screen (remote.html).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOOT_CODES, BOOT_TIMEOUT_MS, bootGerman, markBoot } from "./bootCodes";

const ui = join(__dirname, "..", "..");
const source = readFileSync(join(ui, "public", "assets", "boot.js"), "utf8");
const page = readFileSync(join(ui, "remote.html"), "utf8");
const body = /<body>([\s\S]*?)<script/.exec(page)?.[1] ?? "";

/** Runs boot.js like the page does: after the start screen, before the entry. Listeners it adds are removed afterwards. */
const added: [string, EventListenerOrEventListenerObject, boolean | AddEventListenerOptions | undefined][] = [];
function runBoot(without?: string) {
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, "addEventListener").mockImplementation((type, listener, options) => { added.push([type, listener, options]); add(type, listener, options); });
  // `without`: a global the script sees missing (an older engine); happy-dom itself keeps it.
  const seen = new Proxy(window, { get: (target, key) => {
    if (key === without) return undefined;
    const value = Reflect.get(target, key) as unknown;
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
  } });
  new Function("window", source)(seen);
  spy.mockRestore();
}
const notice = () => document.querySelector("#root [role=alert]");

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.removeAttribute("data-boot");
  document.body.innerHTML = body;
  localStorage.clear();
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
    // The fragment carries the pairing secret: never read, shown or logged; no error message shown either.
    expect(source).not.toMatch(/location\.(hash|href|search)|console\.|\.message\b|\.filename\b/);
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

  it("says E-BROWSER-OLD on a browser without what the interface needs, in English for an English phone", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
    runBoot("structuredClone");
    expect(document.documentElement.getAttribute("data-boot")).toBe("old");
    expect(notice()?.textContent).toContain("This browser is too old for EmberDeck.");
    expect(notice()?.textContent).toContain("Chrome 98");
    expect(notice()?.textContent).toContain("Code: E-BROWSER-OLD");
    expect(notice()?.querySelector("button")?.textContent).toBe("Reload");
  });

  it("translates the loading text for an English phone", () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    runBoot();
    expect(document.getElementById("boot-text")?.textContent).toBe("Loading EmberDeck …");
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
