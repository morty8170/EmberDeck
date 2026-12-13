// What kind of device the phone page runs on: platform (for the right help texts), phone or tablet, and whether it runs
// as a home-screen app. iPadOS Safari introduces itself as a Mac, so an iPad is a "Macintosh" with a touch screen.
export type Platform = "iphone" | "ipad" | "android" | "other";
export interface DeviceInfo {
  platform: Platform;
  form: "phone" | "tablet";
  /** Opened from the home screen (no browser bar; on iOS its own storage). */
  standalone: boolean;
}

export interface DeviceEnv {
  userAgent: string;
  maxTouchPoints: number;
  width: number;
  height: number;
  /** navigator.standalone (iOS Safari) or display-mode: standalone. */
  standalone: boolean;
}

/** Phone or tablet by the short side of the viewport (600 CSS pixels and more: tablet). */
export const viewportForm = (width: number, height: number): DeviceInfo["form"] => (Math.min(width, height) >= 600 ? "tablet" : "phone");

export function deviceInfo(env: DeviceEnv): DeviceInfo {
  const ua = env.userAgent;
  const platform: Platform = /iPad/.test(ua) || (/Macintosh/.test(ua) && env.maxTouchPoints > 1) ? "ipad"
    : /iPhone|iPod/.test(ua) ? "iphone"
    : /Android/.test(ua) ? "android" : "other";
  const form = platform === "ipad" ? "tablet" : platform === "iphone" ? "phone" : viewportForm(env.width, env.height);
  return { platform, form, standalone: env.standalone };
}

/** The values of this browser (undefined pieces count as nothing). */
export function currentDevice(): DeviceInfo {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { standalone?: boolean });
  let displayStandalone = false;
  try { displayStandalone = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches; } catch { /* no media queries */ }
  return deviceInfo({
    userAgent: nav?.userAgent ?? "",
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    width: typeof window === "undefined" ? 0 : window.innerWidth,
    height: typeof window === "undefined" ? 0 : window.innerHeight,
    standalone: nav?.standalone === true || displayStandalone,
  });
}

/** iOS keeps a home-screen app's storage apart from Safari's: pairing in Safari would not reach the home-screen app, so
 * the page asks to add it to the home screen first and to pair there with the short code (decision A6). Spike S2 (on the
 * user's devices) may show that the QR fragment survives "Zum Home-Bildschirm"; then this switch turns the step off. */
export const FRAGMENT_REACHES_HOME_SCREEN = false;
export const needsHomeScreen = (info: DeviceInfo) => !FRAGMENT_REACHES_HOME_SCREEN && (info.platform === "iphone" || info.platform === "ipad") && !info.standalone;

/** The pre-filled name of this device (product names, not translated). */
export const defaultDeviceName = (info: DeviceInfo): string | null =>
  info.platform === "iphone" ? "iPhone" : info.platform === "ipad" ? "iPad" : info.platform === "android" ? "Android" : null;

/** CSS relative colours (EmberDeck's themes need them): missing in browsers older than iOS 17 / Chrome 122. */
export function browserSupported(): boolean {
  try { return typeof CSS !== "undefined" && CSS.supports("color", "oklch(from red l c h)"); } catch { return false; }
}
