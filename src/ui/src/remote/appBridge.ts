// The EmberDeck app on Android (android/, Java addJavascriptInterface): a thin native shell around a WebView that loads
// this phone page from the PC. It gives the page a small bridge, `window.EmberDeckApp` – keep the screen on, orientation,
// brightness, a key store shared by cable and Wi-Fi, and what the app is. Methods answer strings and booleans like
// addJavascriptInterface does. In a browser there is none; in an older app a method may be missing, and a method may
// throw from Java: the wrapper makes both a no-op, so an old app with a new page (and the other way round) breaks
// nothing (review focus 2). The interface, rights and projection stay on the PC.

/** What `info()` answers, as JSON. `api`: the bridge's level (android/version.properties `bridgeApi`); `version`/`code`:
 * the app's versionName/versionCode; `webview`: the WebView's major version; `via`: whether the page came over the cable
 * (adb reverse to 127.0.0.1), Wi-Fi or (app 1.1) the address for on the road of the PC's remote access over a private
 * VPN. */
export interface AppBridgeInfo { api: number; version: string; code: number; webview: string; via: "cable" | "wifi" | "vpn";
  /** App 1.2: whether this phone shares its notifications with the PC; "none": it cannot. Missing in an older app. */
  notices?: "on" | "off" | "none" }

/** The orientations `setOrientation` takes. */
export type AppOrientation = "auto" | "portrait" | "landscape";

/** The object the app puts on `window` (every method may be missing in an older app). */
export interface RawAppBridge {
  info?(): string;
  setKeepAwake?(on: boolean): void;
  setOrientation?(mode: AppOrientation): void;
  /** 0…1, or -1 for the system's brightness. */
  setBrightness?(level: number): void;
  /** JSON `{device,key}` (credentials.ts), "pending" while the app holds a key for this page that it cannot hand over
   * yet (credentials.ts `keyPendingAnswer`, review RA M-4), or "" when none is stored or this page may not have it. */
  loadKey?(): string;
  saveKey?(json: string): boolean;
  clearKey?(): void;
  /** App 1.1: the address for on the road the PC's signed-in session named (handover.ts appVpnUrl, "http://host:port/";
   * "" drops it). The app checks it (Connection.validVpn) and keeps it only from a page it trusts with the key. */
  setVpn?(url: string): boolean;
  /** App 1.2: opens the app's own screen where the person chooses which notifications the PC shows. Nothing is switched by it. */
  openNotificationSetup?(): void;
}

/** The bridge as the page uses it: every method there, a missing or failing one does nothing (`loadKey` then answers
 * "", `saveKey` and `setVpn` false). */
export interface AppBridge {
  info(): string;
  setKeepAwake(on: boolean): void;
  setOrientation(mode: AppOrientation): void;
  setBrightness(level: number): void;
  loadKey(): string;
  saveKey(json: string): boolean;
  clearKey(): void;
  setVpn(url: string): boolean;
}

/** The phone page's hello carries this in the app (`client`; host: RemoteDevice.LastClient after filtering, display and
 * diagnosis only, never a security decision). `app`: the bridge's level (`info().api`); `version`: the app's
 * versionName; `webview`: the WebView's major version. */
export interface HelloClient { app: number; version: string; webview: string }

declare global {
  interface Window { EmberDeckApp?: RawAppBridge }
}

function attempt<T>(call: (() => T) | undefined, fallback: T): T {
  if (typeof call !== "function") return fallback;
  try { return call(); } catch { return fallback; }
}

/** The app's bridge, or null in a browser (no `window.EmberDeckApp` with an `info()` method; `window` is the page's
 * globalThis). */
export function appBridge(): AppBridge | null {
  const raw = (globalThis as { EmberDeckApp?: RawAppBridge }).EmberDeckApp;
  if (typeof raw?.info !== "function") return null;
  const bind = <K extends keyof RawAppBridge>(name: K) => (typeof raw[name] === "function" ? (raw[name] as (...args: never[]) => unknown).bind(raw) : undefined);
  const info = bind("info") as (() => string) | undefined;
  const setKeepAwake = bind("setKeepAwake") as ((on: boolean) => void) | undefined;
  const setOrientation = bind("setOrientation") as ((mode: AppOrientation) => void) | undefined;
  const setBrightness = bind("setBrightness") as ((level: number) => void) | undefined;
  const loadKey = bind("loadKey") as (() => string) | undefined;
  const saveKey = bind("saveKey") as ((json: string) => boolean) | undefined;
  const clearKey = bind("clearKey") as (() => void) | undefined;
  const setVpn = bind("setVpn") as ((url: string) => boolean) | undefined;
  return {
    info: () => { const text = attempt(info, ""); return typeof text === "string" ? text : ""; },
    setKeepAwake: (on) => attempt(setKeepAwake && (() => setKeepAwake(on)), undefined),
    setOrientation: (mode) => attempt(setOrientation && (() => setOrientation(mode)), undefined),
    setBrightness: (level) => attempt(setBrightness && (() => setBrightness(level)), undefined),
    loadKey: () => { const text = attempt(loadKey, ""); return typeof text === "string" ? text : ""; },
    saveKey: (json) => attempt(saveKey && (() => saveKey(json)), false) === true,
    clearKey: () => attempt(clearKey, undefined),
    setVpn: (url) => attempt(setVpn && (() => setVpn(url)), false) === true,
  };
}

/** An Android phone or tablet that shows the page in a browser, not in the EmberDeck app: a new one is not paired there
 * (AndroidApp.tsx), one paired before works on. */
export const androidBrowser = (device: { platform: string }) => device.platform === "android" && appBridge() === null;

/** The bridge level this page needs (android/version.properties `bridgeApi`). An app below it still works, as far as its
 * methods go; the page then says a cable visit brings the update (E4: updates travel over the cable). */
export const requiredBridgeApi = 1;

/** `info()` read and checked field by field; null when it is not that shape. */
export function readAppInfo(bridge: AppBridge): AppBridgeInfo | null {
  let value: unknown;
  try { value = JSON.parse(bridge.info()); } catch { return null; }
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
  if (!whole(v.api) || typeof v.version !== "string" || !whole(v.code) || typeof v.webview !== "string" || (v.via !== "cable" && v.via !== "wifi" && v.via !== "vpn")) return null;
  const notices = v.notices === "on" || v.notices === "off" || v.notices === "none" ? v.notices : undefined;
  return { api: v.api, version: v.version, code: v.code, webview: v.webview, via: v.via, ...(notices ? { notices } : {}) };
}

/** The app's screen for the phone's notifications on the PC, and whether they are on; null in a browser, in an app from before
 * 1.2 and on a phone that cannot share them. */
export function noticeSetup(): { on: boolean; open: () => void } | null {
  const bridge = appBridge(), raw = (globalThis as { EmberDeckApp?: RawAppBridge }).EmberDeckApp;
  if (!bridge || typeof raw?.openNotificationSetup !== "function") return null;
  const notices = readAppInfo(bridge)?.notices;
  return notices === "none" ? null : { on: notices === "on", open: () => attempt(() => raw.openNotificationSetup!(), undefined) };
}

/** What the hello of the phone page tells the PC about the app (undefined in a browser, or when the app's `info()` is not
 * readable: the hello then has no `client`). Display and diagnosis only. */
export function helloClient(): HelloClient | undefined {
  const bridge = appBridge();
  const info = bridge && readAppInfo(bridge);
  return info ? { app: info.api, version: info.version, webview: info.webview } : undefined;
}

/** The way this page came to the app (undefined in a browser): over the cable the update runs by itself or from the PC,
 * over Wi-Fi and on the road the phone has to be plugged in first. */
export function appVia(): AppBridgeInfo["via"] | undefined {
  const bridge = appBridge();
  return (bridge && readAppInfo(bridge)?.via) || undefined;
}

/** The app is older than the one in this EmberDeck: the PC's `ready` says the versionCode of its APK (`shipped`) and the
 * app's own code is lower, or its bridge level is below the page's. Without `shipped` (the PC does not say) there is no
 * notice; a browser (iPhone, iPad), or an answer that is not `info()`, is none either. */
export function appNeedsUpdate(shipped?: number | null): boolean {
  if (typeof shipped !== "number" || !Number.isInteger(shipped) || shipped <= 0) return false;
  const bridge = appBridge();
  const info = bridge && readAppInfo(bridge);
  return !!info && (info.api < requiredBridgeApi || info.code < shipped);
}