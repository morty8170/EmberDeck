// What kind of device the phone page runs on: platform (for the right help texts), phone or tablet, and whether it runs
// as a home-screen app. iPadOS Safari introduces itself as a Mac, so an iPad is a "Macintosh" with a touch screen – and so
// is an iPhone that asks for desktop pages: only its screen is smaller. Chrome on a large Android tablet asks for desktop
// pages and calls itself "X11; Linux", like a Linux laptop or a Raspberry Pi with a touch screen: a PC's processor in
// navigator.platform settles it (Linux), the rest is only perhaps Android. Phone or tablet goes by the whole screen, not
// by the window: a tablet that shows two apps side by side stays a tablet. Only on a computer the window counts.
export type Platform = "iphone" | "ipad" | "android" | "other";
export interface DeviceInfo {
  platform: Platform;
  form: "phone" | "tablet";
  /** Opened from the home screen (no browser bar; on iOS its own storage). */
  standalone: boolean;
  /** "X11; Linux" with a touch screen and no PC processor: an Android tablet asking for desktop pages, or a small Linux
   * computer. Counts as "other" everywhere; only the pairing asks first (PairScreen.tsx). */
  maybeAndroid?: true;
}

export interface DeviceEnv {
  userAgent: string;
  maxTouchPoints: number;
  width: number;
  height: number;
  /** The whole screen in CSS pixels, either way round (iOS never turns it, Android does); missing or 0: not known. */
  screen?: { width: number; height: number };
  /** navigator.standalone (iOS Safari) or display-mode: standalone. */
  standalone: boolean;
  /** navigator.platform ("Linux x86_64" on a PC, "Linux armv81" or "Linux aarch64" on Android). */
  system?: string;
  /** navigator.userAgentData.platform (Chromium, secure contexts only). */
  hint?: string;
}

/** The processors of PCs in navigator.platform. */
const pcProcessor = /x86|i[3-6]86|amd64/i;

/** Phone or tablet by the short side of the viewport (600 CSS pixels and more: tablet). */
export const viewportForm = (width: number, height: number): DeviceInfo["form"] => (Math.min(width, height) >= 600 ? "tablet" : "phone");

/** Phone or tablet by the whole screen; null where the browser does not tell it. */
const screenForm = ({ screen }: DeviceEnv): DeviceInfo["form"] | null =>
  screen && screen.width > 0 && screen.height > 0 ? viewportForm(screen.width, screen.height) : null;

export function deviceInfo(env: DeviceEnv): DeviceInfo {
  const ua = env.userAgent;
  // Samsung's browser asks for desktop pages on tablets, but it runs on no Linux computer.
  const android = /Android/.test(ua) || env.hint === "Android" || /X11; Linux.*SamsungBrowser/.test(ua);
  const maybeAndroid = !android && /X11; Linux/.test(ua) && env.maxTouchPoints > 1 && !pcProcessor.test(env.system ?? "");
  const whole = screenForm(env);
  const mac = /Macintosh/.test(ua) && env.maxTouchPoints > 1;
  const platform: Platform = /iPad/.test(ua) || (mac && whole !== "phone") ? "ipad"
    : /iPhone|iPod/.test(ua) || mac ? "iphone"
    : android ? "android" : "other";
  const form = platform === "ipad" ? "tablet" : platform === "iphone" ? "phone"
    : (android || maybeAndroid ? whole : null) ?? viewportForm(env.width, env.height);
  return { platform, form, standalone: env.standalone, ...(maybeAndroid ? { maybeAndroid } : {}) };
}

/** The values of this browser (undefined pieces count as nothing). */
export function currentDevice(): DeviceInfo {
  const nav = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { standalone?: boolean; userAgentData?: { platform?: string } });
  let displayStandalone = false;
  try { displayStandalone = typeof matchMedia === "function" && matchMedia("(display-mode: standalone)").matches; } catch { /* no media queries */ }
  return deviceInfo({
    userAgent: nav?.userAgent ?? "",
    maxTouchPoints: nav?.maxTouchPoints ?? 0,
    width: typeof window === "undefined" ? 0 : window.innerWidth,
    height: typeof window === "undefined" ? 0 : window.innerHeight,
    screen: typeof screen === "undefined" ? undefined : { width: screen.width, height: screen.height },
    standalone: nav?.standalone === true || displayStandalone,
    system: nav?.platform,
    hint: nav?.userAgentData?.platform,
  });
}

/** Whether the icon may carry the QR code's secret to the Home Screen app, so that nothing has to be photographed or typed
 * there (homeIcon.ts). Off until a test on iOS 18, 26 and 27 has shown that the fragment of the manifest's start_url reaches
 * the app. Switching it on needs `manifest-src 'self' data:` in remote.html and in RemoteSecurity.Headers, too
 * (homeIcon.test.ts holds that together). */
export const FRAGMENT_REACHES_HOME_SCREEN: boolean = false;
/** iOS keeps a home-screen app's storage apart from Safari's: a pairing made in Safari would not reach the home-screen app,
 * so the page asks to add it to the home screen first, and the pairing happens there (decision A6). */
export const needsHomeScreen = (info: DeviceInfo) => (info.platform === "iphone" || info.platform === "ipad") && !info.standalone;

/** The pre-filled name of this device (product names, not translated). */
export const defaultDeviceName = (info: DeviceInfo): string | null =>
  info.platform === "iphone" ? "iPhone" : info.platform === "ipad" ? "iPad" : info.platform === "android" ? "Android" : null;

/** CSS relative colours (EmberDeck's themes need them): missing in browsers older than iOS 17 / Chrome 122. */
export function browserSupported(): boolean {
  try { return typeof CSS !== "undefined" && CSS.supports("color", "oklch(from red l c h)"); } catch { return false; }
}
