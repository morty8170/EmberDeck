// How a phone or tablet shows EmberDeck, held either way: the size of the page, the edges it keeps free and the bars that
// stand around it in a browser. Everything comes from what the device itself said (DeviceScreenInfo, remote/screenReport.ts);
// a way it was never held is worked out from the other one, as such devices do it. No model is known here and no name is
// read: what the front looks like (frontOf) follows from the numbers alone.
import type { DeviceScreenInfo, DeviceScreenSide, RemoteDeviceInfo } from "../commands";
import type { Insets } from "../shell/useSwipes";
import type { DeviceForm, DeviceSize, PreviewOrientation } from "./deviceSizes";

/** The front of a device: where its camera sits (null: in the rim around the screen), whether a round button lies below the
 * screen, and whether it is a phone folded open. */
export interface DeviceFront { camera: "pill" | "notch" | "hole" | null; button: boolean; open: boolean }
/** What the device shows, held one way. All lengths are px of the page. */
export interface ScreenView {
  /** The page: exactly the size of the preview's frame. */
  width: number; height: number;
  /** The edges the page keeps free. */
  insets: Insets;
  /** What lies around the page on the screen: the bars of a browser. */
  around: Insets;
  /** px of the page for one px of the screen: more than 1 for a page laid out for a computer, which a phone shows smaller. */
  scale: number;
  /** The edge kept free at the camera's cut-out in px of the screen, and whether it is at the right once turned. */
  cut: number; cutRight: boolean;
}

const edges = (top = 0, right = 0, bottom = 0, left = 0): Insets => ({ top, right, bottom, left });
const times = ({ top, right, bottom, left }: Insets, k: number) => (k === 1 ? edges(top, right, bottom, left) : edges(Math.round(top * k), Math.round(right * k), Math.round(bottom * k), Math.round(left * k)));

/** Screens of iPhones and iPads with a round button, and of iPhones with a notch: only where the free edges say nothing. */
const buttonScreens = ["320x568", "375x667", "414x736", "768x1024", "810x1080", "834x1112"];
const notchScreens = ["375x812", "390x844", "414x896", "428x926"];
/** The usual cut-out of each shape, how high a round button's phone keeps its status bar, the bar of gestures on Android. */
const usualCut = { pill: 59, notch: 47, hole: 32 } as const, STATUS = 20, GESTURES = 24;

/** The screen decides what is drawn: a foldable phone folded open is as large as a tablet. */
export const formOf = (size: DeviceSize): DeviceForm => (size.screen ? size.screen.w >= 600 ? "tablet" : "phone" : size.form);

const scaleOf = (side: DeviceScreenSide, across: number) => (side.w > across * 1.05 ? side.w / across : 1);
/** The free edge at the camera in px of the screen, as far as the device has said it: above when upright, at a side once
 * turned. 0: none, or not known. */
const cutOf = ({ w, h, portrait, landscape }: DeviceScreenInfo): number =>
  Math.max(portrait ? portrait.top / scaleOf(portrait, w) : 0, landscape ? Math.max(landscape.left, landscape.right) / scaleOf(landscape, h) : 0);

export function frontOf(size: DeviceSize): DeviceFront {
  const { look, screen } = size, form = formOf(size);
  const w = screen?.w ?? Math.min(size.width, size.height), h = screen?.h ?? Math.max(size.width, size.height), known = `${w}x${h}`;
  const front = (camera: DeviceFront["camera"], button = false, open = false): DeviceFront => ({ camera, button, open });
  if (look === "ios" && form === "tablet") {
    const sides = [screen?.portrait, screen?.landscape], home = sides.some((side) => !!side?.bottom);
    // From the home screen an iPad without the button keeps an edge free for its bar; one with it only the status bar's.
    return front(null, !home && (buttonScreens.includes(known) || (!!screen && !screen.bars && sides.some((side) => !!side?.top))));
  }
  if (look === "ios") {
    if (screen ? h < w * 1.9 : buttonScreens.includes(known)) return front(null, true);
    if (!screen) return front("pill");
    // The pill reaches deeper into the screen than any notch, measured by the screen's width (a larger display zoom keeps that).
    const cut = cutOf(screen);
    return front((cut ? cut >= w * .135 : !notchScreens.includes(known)) ? "pill" : "notch");
  }
  if (look !== "android") return front(null);
  if (!screen) return front(form === "phone" ? "hole" : null);
  const cut = cutOf(screen), open = form === "tablet" && h < w * 1.3;
  // A browser never says where the camera is: today's tall phones have it in the screen. Tablets have it in the rim.
  return front((form === "tablet" ? open && cut : cut || (screen.bars && h >= w * 1.95)) ? "hole" : null, false, open);
}

/** The free edges such a device usually keeps, for a typical size nobody reported: iOS 59 px for the status bar with the
 * camera and 34 for the home bar (21 turned, where both sides keep 59), Android 32 above and 24 for the gesture bar, tablets
 * 24 and 20. Android turned is worked out from upright, not measured. */
function usualEdges({ look }: DeviceSize, form: DeviceForm, { button }: DeviceFront, turned: boolean): Insets {
  if (!look) return edges();
  if (button) return edges(form === "phone" && turned ? 0 : STATUS);
  if (form === "tablet") return edges(24, 0, 20, 0);
  if (look === "ios") return turned ? edges(0, usualCut.pill, 21, usualCut.pill) : edges(usualCut.pill, 0, 34, 0);
  return turned ? edges(0, 0, GESTURES, usualCut.hole) : edges(usualCut.hole, 0, GESTURES, 0);
}

/** A way the device was never held, from the one it was. */
function workedOut(size: DeviceSize, screen: DeviceScreenInfo, front: DeviceFront, turned: boolean, cut: number): DeviceScreenSide | null {
  const from = turned ? screen.portrait : screen.landscape;
  if (!from) return null;
  const phone = formOf(size) === "phone", ios = size.look === "ios", { w, h, bars } = screen;
  const [across, along, acrossBefore, alongBefore] = turned ? [h, w, w, h] : [w, h, h, w];
  const scale = scaleOf(from, acrossBefore), taken = Math.max(0, alongBefore - from.h / scale), kept = times(from, 1 / scale);
  // What the bars leave: an iPhone's stand above and below when upright and only above once turned, a phone with Android
  // makes them smaller once turned; tablets keep them.
  const rest = !bars || !phone ? taken : ios ? turned ? 50 : front.button ? STATUS + 94 : cut + 134 : turned ? Math.min(taken, 80) : Math.max(taken, 110);
  // In a browser the camera's edge is not the page's: turned, Android leaves it free beside the page.
  const beside = bars && phone && size.look === "android" && turned && front.camera ? cut : 0;
  const free = !phone && !front.open ? kept
    : ios ? front.button ? edges(turned || bars ? 0 : STATUS) : turned ? edges(0, cut, 21, cut) : bars ? edges() : edges(cut, 0, 34, 0)
      : bars ? edges() : turned ? edges(0, 0, kept.bottom, kept.top) : edges(Math.max(kept.left, kept.right), 0, kept.bottom, 0);
  // A page laid out for a computer keeps its width.
  const width = scale === 1 ? across - beside : Math.max(from.w, across), k = scale === 1 ? 1 : width / across;
  return { w: Math.round(width), h: Math.round((along - rest) * k), ...times(free, k) };
}

/** Where the bars stand around a page of this size. */
function barsAround(size: DeviceSize, screen: DeviceScreenInfo, front: DeviceFront, turned: boolean, side: DeviceScreenSide, scale: number, cut: number): Insets {
  const phone = formOf(size) === "phone", [across, along] = turned ? [screen.h, screen.w] : [screen.w, screen.h];
  // Less than 3 px is only the rounding.
  const left = (value: number) => (value < 3 ? 0 : Math.round(value)), rest = left(along * scale - side.h), beside = left(across * scale - side.w);
  const ios = size.look === "ios", status = Math.round((front.button ? STATUS : cut) * scale), gestures = Math.round(GESTURES * scale);
  const top = ios ? phone && !turned ? Math.min(rest, status) : rest : rest >= 2 * gestures ? rest - gestures : rest;
  // Beside the page: Android leaves the camera's edge free, any other device both.
  const first = size.look === "android" && phone ? beside : Math.floor(beside / 2);
  return edges(top, beside - first, rest - top, first);
}

type Viewport = RemoteDeviceInfo["viewport"] | undefined;
/** The viewport to go on with while a device is looked at: the one from before, so turning it in the hand or a browser's bar
 * that comes and goes moves nothing; a way it is held for the first time is added, and another screen (a phone folded open,
 * the home screen instead of the browser) takes its place. The same object while nothing changes. */
export function steadyViewport(before: Viewport, now: Viewport): Viewport {
  if (!before || !now?.screen) return before ?? now;
  const was = before.screen, { screen } = now;
  if (!was || was.w !== screen.w || was.h !== screen.h || was.bars !== screen.bars) return now;
  const portrait = was.portrait ?? screen.portrait, landscape = was.landscape ?? screen.landscape;
  return portrait === was.portrait && landscape === was.landscape ? before : { ...before, screen: { ...was, portrait, landscape } };
}

/** The device held upright or turned; `front`: what its front looks like (frontOf). */
export function screenView(size: DeviceSize, orientation: PreviewOrientation, front: DeviceFront = frontOf(size)): ScreenView {
  const turned = orientation === "landscape", { screen } = size, form = formOf(size);
  const cut = (screen && cutOf(screen)) || (front.camera ? usualCut[front.camera] : 0);
  const side = screen && ((turned ? screen.landscape : screen.portrait) || workedOut(size, screen, front, turned, cut));
  if (!screen || !side) {
    const long = Math.max(size.width, size.height), short = Math.min(size.width, size.height);
    return { width: turned ? long : short, height: turned ? short : long, insets: usualEdges(size, form, front, turned), around: edges(), scale: 1, cut, cutRight: false };
  }
  const scale = scaleOf(side, turned ? screen.h : screen.w);
  return { width: side.w, height: side.h, insets: times(side, 1), around: barsAround(size, screen, front, turned, side, scale, cut), scale, cut, cutRight: turned && side.right > side.left };
}
