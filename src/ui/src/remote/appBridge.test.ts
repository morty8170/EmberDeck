// The Android app's bridge (window.EmberDeckApp): absent in a browser; in the app every method may be missing (an older
// app) or throw, and the page keeps working.
import { afterEach, describe, expect, it, vi } from "vitest";
import { appBridge, appNeedsUpdate, helloClient, readAppInfo, requiredBridgeApi, type RawAppBridge } from "./appBridge";

// The page's window is its globalThis (this test runs without a DOM).
const install = (raw: RawAppBridge | undefined) => { (globalThis as { EmberDeckApp?: RawAppBridge }).EmberDeckApp = raw; };
afterEach(() => { delete (globalThis as { EmberDeckApp?: RawAppBridge }).EmberDeckApp; });

const info = { api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" };

describe("app bridge", () => {
  it("is none in a browser or without info()", () => {
    expect(appBridge()).toBeNull();
    install({ setKeepAwake: () => undefined } as RawAppBridge);
    expect(appBridge()).toBeNull();
  });

  it("passes calls on and makes missing or failing methods no-ops", () => {
    const setKeepAwake = vi.fn();
    install({ info: () => JSON.stringify(info), setKeepAwake, saveKey: () => { throw new Error("storage"); } });
    const bridge = appBridge()!;
    bridge.setKeepAwake(true);
    expect(setKeepAwake).toHaveBeenCalledWith(true);
    // Missing in this app: nothing happens, the answers say "nothing there".
    expect(() => bridge.setOrientation("portrait")).not.toThrow();
    expect(() => bridge.setBrightness(-1)).not.toThrow();
    expect(() => bridge.clearKey()).not.toThrow();
    expect(bridge.loadKey()).toBe("");
    // Failing in the app: false, never an exception in the page.
    expect(bridge.saveKey(JSON.stringify({ device: "d", key: "k" }))).toBe(false);
  });

  it("reads info() only in its shape", () => {
    install({ info: () => JSON.stringify(info) });
    expect(readAppInfo(appBridge()!)).toEqual(info);
    // App 1.1 names the remote access's VPN as its way.
    install({ info: () => JSON.stringify({ ...info, via: "vpn" }) });
    expect(readAppInfo(appBridge()!)?.via).toBe("vpn");
    for (const text of ["", "not json", "null", JSON.stringify({ ...info, api: "1" }), JSON.stringify({ ...info, via: "bluetooth" }), JSON.stringify({ ...info, version: 7 })]) {
      install({ info: () => text });
      expect([text, readAppInfo(appBridge()!)]).toEqual([text, null]);
    }
    install({ info: () => { throw new Error("gone"); } });
    expect(readAppInfo(appBridge()!)).toBeNull();
  });
});

describe("what the page needs of the app", () => {
  it("appBridgeMissingMethodsAreIgnored: an old app with a new page does nothing instead of breaking", () => {
    // An app from before orientation and brightness existed: only the first three methods are there.
    install({ info: () => JSON.stringify(info), setKeepAwake: () => undefined, loadKey: () => "" });
    const bridge = appBridge()!;
    expect(() => { bridge.setOrientation("landscape"); bridge.setBrightness(0.15); bridge.setBrightness(-1); bridge.clearKey(); }).not.toThrow();
    expect(bridge.saveKey("{}")).toBe(false);
  });

  it("names the bridge level it needs and says when the app is older, only where the PC says its version", () => {
    expect(requiredBridgeApi).toBe(1);
    expect(appNeedsUpdate(3)).toBe(false); // a browser: no app, nothing to update
    install({ info: () => JSON.stringify({ ...info, api: 1, code: 3 }) });
    expect(appNeedsUpdate(3)).toBe(false);
    expect(appNeedsUpdate(4)).toBe(true);
    install({ info: () => JSON.stringify({ ...info, api: 0, code: 9 }) });
    expect(appNeedsUpdate(1)).toBe(true);
    // Without the PC's version (an older PC, or it says nothing) there is no notice, whatever the app is.
    for (const shipped of [undefined, null, 0, 1.5, Number.NaN]) expect(appNeedsUpdate(shipped as number | null | undefined)).toBe(false);
    // An answer that is not info is no reason for a notice.
    install({ info: () => "rubbish" });
    expect(appNeedsUpdate(5)).toBe(false);
  });

  it("helloCarriesClientInfo: the client of the hello is the bridge level, the app's version and the WebView", () => {
    expect(helloClient()).toBeUndefined();
    install({ info: () => JSON.stringify({ ...info, api: 1, version: "1.2.3", webview: "126" }) });
    expect(helloClient()).toEqual({ app: 1, version: "1.2.3", webview: "126" });
    install({ info: () => "rubbish" });
    expect(helloClient()).toBeUndefined();
  });
});