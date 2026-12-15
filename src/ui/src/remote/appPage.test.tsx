// The phone page in the Android app: the screen stays on by itself (also over Wi-Fi), the device's orientation is turned
// by the app, and an app older than the page needs says so calmly. In a browser none of this exists.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "../test/dom";
import { AppUpdateNotice } from "./AppUpdateNotice";
import { KeepAwakeHelp, useWakeLock } from "./KeepAwakeHelp";
import { useAppOrientation } from "./orientation";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const info = (api = 1) => JSON.stringify({ api, version: "1.0.0", code: 1, webview: "124", via: "wifi" });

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

  it("says calmly that the app is older than the page needs, only then", async () => {
    expect((await render(<AppUpdateNotice />)).textContent).toBe("");
    vi.stubGlobal("EmberDeckApp", { info: () => info(1) });
    expect((await render(<AppUpdateNotice />)).textContent).toBe("");
    vi.stubGlobal("EmberDeckApp", { info: () => info(0) });
    const host = await render(<AppUpdateNotice />);
    expect(host.textContent).toContain("App-Update verfügbar");
    expect(host.textContent).toContain("per Kabel");
    expect(host.querySelector("[role=status]")).not.toBeNull();
  });
});
