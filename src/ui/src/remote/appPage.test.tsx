// The phone page in the Android app: the screen stays on by itself (also over Wi-Fi), the device's orientation is turned
// by the app, and an app older than the page needs says so calmly. In a browser none of this exists.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, render } from "../test/dom";
import { AppUpdateNotice, forgetAppNoticeDismissal } from "./AppUpdateNotice";
import { KeepAwakeHelp, useWakeLock } from "./KeepAwakeHelp";
import { useAppOrientation } from "./orientation";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const info = (api = 1, code = 1) => JSON.stringify({ api, version: "1.0.0", code, webview: "124", via: "wifi" });

function Wake({ auto }: { auto: boolean }) {
  const wake = useWakeLock(auto);
  return <output>{wake.available ? "available" : "none"}|{wake.held ? "held" : "free"}</output>;
}

describe("the phone page in the Android app", () => {
  it("keepAwakeUsesBridgeOverWifi: the app keeps the screen on without a secure link, and lets go with the page", async () => {
    const setKeepAwake = vi.fn();
    vi.stubGlobal("EmberDeckApp", { info: () => info(), setKeepAwake });
    // An unencrypted Wi-Fi link: the page's own Wake Lock would not exist here.
    expect(globalThis.isSecureContext).not.toBe(true);
    const host = await render(<Wake auto />);
    expect(setKeepAwake).toHaveBeenCalledWith(true);
    expect(host.textContent).toBe("available|held");
    cleanup();
    expect(setKeepAwake).toHaveBeenLastCalledWith(false);
  });

  it("keepAwakeUsesBridgeOverWifi: without the app nothing is asked of it", async () => {
    const host = await render(<Wake auto />);
    expect(host.textContent).toBe("none|free");
  });

  it("iPhone and iPad (no bridge): the Wake Lock API is used as before, and the hints for the device's own setting stay", async () => {
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release, addEventListener: () => undefined }));
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("navigator", { ...globalThis.navigator, wakeLock: { request } });
    const host = await render(<Wake auto />);
    expect(request).toHaveBeenCalledWith("screen");
    expect(host.textContent).toBe("available|held");
    cleanup();
    vi.stubGlobal("isSecureContext", false);
    const help = await render(<KeepAwakeHelp platform="iphone" wake={{ available: false, held: false, toggle: () => undefined }} />);
    expect(help.textContent).toContain("Automatische Sperre: Nie");
  });

  it("hides the keep-awake hints in the app (they explain a device setting the app does not need)", async () => {
    vi.stubGlobal("EmberDeckApp", { info: () => info(), setKeepAwake: () => undefined });
    const wake = { available: true, held: true, toggle: () => undefined };
    const host = await render(<KeepAwakeHelp platform="android" wake={{ ...wake, available: false }} />);
    expect(host.textContent).toBe("");
  });

  it("orientationFollowsDeviceSetting: the layout's orientation goes to the app, and back to automatic on leaving", async () => {
    const setOrientation = vi.fn();
    vi.stubGlobal("EmberDeckApp", { info: () => info(), setOrientation });
    const seen: boolean[] = [];
    function Probe({ value }: { value: "auto" | "portrait" | "landscape" }) { seen.push(useAppOrientation(value)); return null; }
    await render(<Probe value="landscape" />, { strict: false });
    expect(setOrientation).toHaveBeenLastCalledWith("landscape");
    await render(<Probe value="auto" />, { strict: false });
    expect(setOrientation).toHaveBeenLastCalledWith("auto");
    // True: the app turns the screen, so the page needs no "turn your device" hint.
    expect(seen.every(Boolean)).toBe(true);
    cleanup();
    expect(setOrientation).toHaveBeenLastCalledWith("auto");
  });

  it("orientationFollowsDeviceSetting: in a browser the page asks for nothing and the hint stays", async () => {
    const seen: boolean[] = [];
    function Probe() { seen.push(useAppOrientation("portrait")); return null; }
    await render(<Probe />, { strict: false });
    expect(seen).toEqual([false]);
  });

  const NOTICE = "Neue Version der EmberDeck-App – verbinde das Handy per USB-Kabel mit dem PC, dann aktualisiert EmberDeck sie automatisch.";

  it("appUpdateNoticeShowsWhenOlder: the app's code is below the PC's, or its bridge is below the page's", async () => {
    vi.stubGlobal("EmberDeckApp", { info: () => info(1, 1) });
    const host = await render(<AppUpdateNotice shipped={2} />);
    expect(host.textContent).toContain(NOTICE);
    expect(host.querySelector("[role=status]")).not.toBeNull();
    vi.stubGlobal("EmberDeckApp", { info: () => info(0, 5) });
    expect((await render(<AppUpdateNotice shipped={1} />)).textContent).toContain(NOTICE);
  });

  it("appUpdateNoticeShowsWhenOlder: it goes by itself once the app reports the new code", async () => {
    let code = 1;
    vi.stubGlobal("EmberDeckApp", { info: () => info(1, code) });
    const host = await render(<AppUpdateNotice shipped={2} />);
    expect(host.textContent).toContain(NOTICE);
    code = 2;
    expect((await render(<AppUpdateNotice shipped={2} />)).textContent).toBe("");
  });

  it("appUpdateNoticeHidden: equal or newer, no shipped version, no bridge (iPhone, iPad, browser)", async () => {
    vi.stubGlobal("EmberDeckApp", { info: () => info(1, 2) });
    expect((await render(<AppUpdateNotice shipped={2} />)).textContent).toBe("");
    expect((await render(<AppUpdateNotice shipped={1} />)).textContent).toBe("");
    expect((await render(<AppUpdateNotice />)).textContent).toBe("");
    expect((await render(<AppUpdateNotice shipped={null} />)).textContent).toBe("");
    vi.unstubAllGlobals();
    // No bridge: even a PC with a newer app says nothing to a browser, and a "too old" bridge level cannot exist there.
    expect((await render(<AppUpdateNotice shipped={9} />)).textContent).toBe("");
  });

  it("appUpdateNoticeHidden: without the PC saying its version there is no notice, not even for an old bridge", async () => {
    vi.stubGlobal("EmberDeckApp", { info: () => info(0, 1) });
    expect((await render(<AppUpdateNotice />)).textContent).toBe("");
  });

  it("sits in the strip above the cards and takes the strip along, with the strip rules of the connection dot", async () => {
    vi.stubGlobal("EmberDeckApp", { info: () => info(1, 1) });
    const host = await render(<AppUpdateNotice shipped={2} />);
    const note = host.querySelector<HTMLElement>(".remote-app-notice")!;
    expect(note.dataset.place).toBe("strip");
    // Its measured height goes to CSS, so the strip grows with it (the cards start below); gone with the note.
    expect(document.documentElement.style.getPropertyValue("--app-notice-h")).toMatch(/^\d+px$/);
    const css = cssRules(readFileSync(join(__dirname, "appNotice.css"), "utf8"), "appNotice.css");
    const decl = (selector: string, prop: string) => css.find((r) => r.selector === selector && r.context.length === 0)?.declarations.find((d) => d.prop === prop)?.value;
    // In the strip, below the island row: never at the bottom, never over a card.
    expect(decl(".remote-app-notice", "position")).toBe("fixed");
    expect(decl(".remote-app-notice", "top")).toContain("--device-bar-top");
    expect(decl(".remote-app-notice", "bottom")).toBeUndefined();
    // Burn-in shift, text size, z-index under the dialogs, a 44 px close target.
    expect(decl(".remote-app-notice", "translate")).toBe("var(--device-shift-x, 0px) var(--device-shift-y, 0px)");
    expect(decl(".remote-app-notice", "font-size")).toContain("--font-scale");
    expect(decl(".remote-app-notice", "z-index")).toBe("var(--z-banner)");
    expect(decl(".remote-app-notice button", "width")).toBe("44px");
    expect(decl(".remote-app-notice button", "height")).toBe("44px");
    // The strip adds the row itself (remote.css: --device-bar ends in var(--app-notice-h, 0px)); no override here.
    expect(css.some((r) => r.declarations.some((d) => d.prop === "--device-bar"))).toBe(false);
    expect(readFileSync(join(__dirname, "remote.css"), "utf8")).toMatch(/--device-bar: calc\([^;]*var\(--app-notice-h, 0px\)\);/);
    // Steps aside while the island, a sheet or a dialog is open (the connection dot's rule).
    expect(css.some((r) => r.selector.includes("role=") && r.selector.endsWith(".remote-app-notice") && r.declarations.some((d) => d.prop === "opacity" && d.value === "0"))).toBe(true);
    cleanup();
    expect(document.documentElement.style.getPropertyValue("--app-notice-h")).toBe("");
  });

  it("can be dismissed for this session without hiding anything else", async () => {
    forgetAppNoticeDismissal();
    vi.stubGlobal("EmberDeckApp", { info: () => info(1, 1) });
    const host = await render(<AppUpdateNotice shipped={2} />);
    await click(getByRole("button", "Hinweis schließen"));
    expect(host.textContent).toBe("");
    forgetAppNoticeDismissal();
  });
});
