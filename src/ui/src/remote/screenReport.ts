// What a phone or tablet tells the PC about its screen, for the live preview there (preview/deviceScreen.ts): the page's
// size and, while the page has the whole screen to itself, that screen and the edges it keeps free (the camera's cut-out,
// round corners, the home bar). Numbers only – no browser, no model – and only for the preview, never for a right.
//
// A size that is not the device's own is left out, so the PC keeps what it had: a page in the background, two apps side
// by side, a page zoomed in, and the on-screen keyboard, which takes half of the page away on Android.
import { isTextField, type FocusTarget } from "../keyboardFocus";
import type { Insets } from "../shell/useSwipes";
import { appBridge } from "./appBridge";
import { currentDevice, viewportForm } from "./device";

/** The screen in a hello or vis frame (host: DeviceScreen.Read): the whole screen in CSS pixels, either way round, the
 * free edges of the page as it is held now, and whether the page stands between a browser's bars. */
export interface ScreenReport extends Insets { w: number; h: number; bars: boolean }
/** The page's size (CSS pixels) and, when it is the device's own view, its screen. */
export interface PageReport { w: number; h: number; screen?: ScreenReport }
export interface VisFrame extends PageReport { t: "vis"; visible: boolean }

/** What this reads of the page (tests pass their own; most pieces may be missing). */
export interface ScreenEnv {
  document?: { visibilityState?: string; activeElement?: unknown; documentElement?: { clientWidth?: number } | null };
  innerWidth?: number; innerHeight?: number;
  screen?: { width?: number; height?: number };
  visualViewport?: { width?: number; scale?: number } | null;
}
const page = () => globalThis as unknown as ScreenEnv;

/** Two fingers spread the page: the browser then calls the part in sight the window. */
function zoomedIn(env: ScreenEnv): boolean {
  const laidOut = env.document?.documentElement?.clientWidth ?? 0, inSight = env.visualViewport?.width ?? 0;
  return laidOut > 0 && inSight > 0 && inSight < laidOut * .98;
}

/** The whole screen, when the page of `w` × `h` covers it as this device does by itself; null when it does not or cannot
 * be told. Without bars (the home screen, the EmberDeck app) that is nearly all of it; a browser takes its bars from the
 * height, and they weigh more on a phone held sideways. A page 980 px wide (desktop pages on a phone) is shown smaller. */
function wholeScreen(env: ScreenEnv, w: number, h: number, bars: boolean): { w: number; h: number } | null {
  const width = env.screen?.width ?? 0, height = env.screen?.height ?? 0;
  if (!(width > 0 && height > 0)) return null;
  const short = Math.min(width, height), long = Math.max(width, height), phone = viewportForm(width, height) === "phone";
  // No phone is that stout: with two apps on screen some browsers call their half of it the screen.
  if (phone && long < short * 1.5) return null;
  const scale = env.visualViewport?.scale || 1, upright = h >= w;
  const across = w * scale / (upright ? short : long), along = h * scale / (upright ? long : short);
  const covers = bars ? across >= .85 && along >= (phone && !upright ? .55 : .7) : across >= .9 && along >= .9;
  return covers && across <= 1.05 && along <= 1.05 ? { w: Math.round(width), h: Math.round(height) } : null;
}

/** From iOS 26 on a Home Screen app's page can be shorter than the screen by the height of the status bar and still be told to
 * keep that room free (WebKit bug 313800, open; seen on iOS 27.0.1): it begins at the top of the screen and leaves a strip at
 * the bottom (fullHeight.ts). True only where the numbers say exactly that; on a page as high as the screen nothing is twice. */
export function statusBarTwice(w: number, h: number, screen: { width?: number; height?: number } | undefined, top: number): boolean {
  const width = screen?.width ?? 0, height = screen?.height ?? 0, short = Math.min(width, height), long = Math.max(width, height);
  return top > 0 && short > 0 && h > w && Math.abs(w - short) <= 1 && Math.abs(long - h - top) <= 1;
}

const sides = ["top", "right", "bottom", "left"] as const;
/** The free edges of the page right now, asked of the browser itself: the interface's own --safe-* (remote.css) are not
 * there yet when the page signs in. */
export function freeEdges(): Insets {
  const edges = { top: 0, right: 0, bottom: 0, left: 0 };
  if (typeof document === "undefined" || typeof getComputedStyle !== "function" || typeof document.createElement !== "function") return edges;
  const probe = document.createElement("div");
  probe.style.cssText = `position:fixed;visibility:hidden;padding:${sides.map((side) => `env(safe-area-inset-${side},0px)`).join(" ")}`;
  document.documentElement.append(probe);
  const style = getComputedStyle(probe);
  for (const side of sides) edges[side] = Math.round(parseFloat(style.getPropertyValue(`padding-${side}`))) || 0;
  probe.remove();
  return edges;
}

/** The page's last size with nothing in its way, and how wide it was laid out then. */
let calm: { across: number; w: number; h: number } | null = null;

export function pageReport(env: ScreenEnv = page(), edges: () => Insets = freeEdges): PageReport {
  const w = env.innerWidth ?? 0;
  let h = env.innerHeight ?? 0;
  const across = env.document?.documentElement?.clientWidth || w;
  // Somebody types (Android shortens the page for its keyboard) or has zoomed in: the size from before, unless the device
  // was turned meanwhile.
  if (isTextField(env.document?.activeElement as FocusTarget | null | undefined) || zoomedIn(env))
    return calm?.across === across ? { w: calm.w, h: calm.h } : { w, h };
  // For the PC's picture of it such a page is the whole screen, with the status bar's edge once.
  const { platform, standalone } = currentDevice();
  if (platform === "iphone" && standalone && statusBarTwice(w, h, env.screen, edges().top)) h = Math.max(env.screen!.width!, env.screen!.height!);
  calm = { across, w, h };
  if (env.document?.visibilityState === "hidden") return { w, h };
  const bars = !standalone && appBridge() === null;
  const whole = wholeScreen(env, w, h, bars);
  return whole ? { w, h, screen: { ...whole, ...edges(), bars } } : { w, h };
}

const visFrame = (): VisFrame => ({ t: "vis", visible: page().document?.visibilityState !== "hidden", ...pageReport() });

/** A turn or a browser bar sends many sizes in a row; the PC gets the one it ends with, this long after the last. */
export const SIZE_SETTLE_MS = 250;
/** The free edges can come after the size (an app that just started): looked at once more, this long after a report. */
export const SECOND_LOOK_MS = 1500;

type Listening = { addEventListener?: (n: string, h: () => void) => void; removeEventListener?: (n: string, h: () => void) => void };

/** Reports the page over `send`: when asked (`now`), once it has settled in a new size, and again when only its free edges
 * changed. iOS says a turn by one of the two events only, sometimes before the new size is there, so everything is read
 * when it is sent. */
export function sizeReporter(send: (frame: VisFrame) => void): { now: () => void; stop: () => void } {
  const env = globalThis as unknown as Listening;
  let timer: ReturnType<typeof setTimeout> | undefined, look: ReturnType<typeof setTimeout> | undefined;
  const now = () => {
    const frame = visFrame();
    clearTimeout(look);
    if (frame.screen) look = setTimeout(() => { const { screen } = visFrame(); if (screen && JSON.stringify(screen) !== JSON.stringify(frame.screen)) now(); }, SECOND_LOOK_MS);
    send(frame);
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(now, SIZE_SETTLE_MS); };
  const events = ["resize", "orientationchange"];
  for (const name of events) env.addEventListener?.(name, later);
  return {
    now,
    stop() {
      clearTimeout(timer);
      clearTimeout(look);
      for (const name of events) env.removeEventListener?.(name, later);
    },
  };
}
