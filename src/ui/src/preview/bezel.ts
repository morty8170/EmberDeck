// Generic phone and tablet frames around the live preview (PreviewFrame.tsx, ruling R34): drawn with CSS only, no picture,
// no logo, no product. What a device looks like comes from what it reported (deviceScreen.ts):
// - "ios": rounded body, a narrow even rim, at the top a pill-shaped cut-out or a notch, two buttons left and one right, a
//   thin home bar at the bottom; or square corners with a round button below the screen and nothing in it;
// - "android": slightly squarer corners, a round camera hole where the device keeps that edge free (or the camera in the
//   rim), the buttons on the right, a navigation bar; a phone folded open is nearly square and shows its hinge;
// - "neutral" for a paired device that did not say its platform: the Android body with nothing drawn in its screen.
// Tablets have an even rim with the camera in it and nothing in the screen but the bar.
//
// The page is exactly as large as on the device (the frame inside keeps its size). In a browser it does not fill the
// screen: the body then comes around the whole screen, with the browser's bars as calm strips beside the page. The buttons
// stand out of the body, and the whole drawing is fitted into the free space. The frame turns with the device: in
// landscape it is turned a quarter to the left (the cut-out is on the left, the side buttons on top and bottom), or to the
// right when the device keeps that side free, while the bar, drawn by the system, stays at the bottom of the screen. The
// free edges (insets) are the device's own; for a typical size they keep the page's content clear of the drawn cut-out and
// bar (previewHost.ts sends them, remote.css takes them for --safe-*).
import type { Insets } from "../shell/useSwipes";
import { formOf, frontOf, screenView } from "./deviceScreen";
import type { DeviceForm, DeviceLook, DeviceSize, PreviewOrientation } from "./deviceSizes";

export type BezelLook = DeviceLook | "neutral";
export type Edge = "top" | "right" | "bottom" | "left";
export interface Rect { x: number; y: number; width: number; height: number }

export interface BezelGeometry {
  look: BezelLook;
  form: DeviceForm;
  orientation: PreviewOrientation;
  /** The whole drawing with room for the buttons: what is fitted into the free space (CSS pixels of the device). */
  width: number;
  height: number;
  /** px of the page for one px of the screen: what bezel.css draws in fixed sizes grows with it. */
  unit: number;
  /** The body in the drawing, its corner radius and the width of the light metal band at its edge. */
  body: Rect;
  bodyRadius: number;
  band: number;
  /** The page in the drawing: exactly the viewport. Without a browser's bars it fills the screen. */
  screen: Rect;
  /** The corners of the whole screen, and what lies around the page on it: a browser's bars. */
  screenRadius: number;
  around: Insets;
  /** Those bars (page coordinates); `field`: the one with the address. */
  strips: (Rect & { edge: Edge; field: boolean })[];
  /** The camera cut-out in the screen (page coordinates, in a browser it may lie beside the page) at its edge. */
  cutout: (Rect & { shape: "pill" | "notch" | "hole"; edge: Edge }) | null;
  /** The home or navigation bar (page coordinates), at the bottom of the screen in either orientation. */
  bar: Rect | null;
  /** The camera in the rim (drawing coordinates) where it is not in the screen. */
  camera: Rect | null;
  /** The round button below the screen, and the ends of a hinge (drawing coordinates). */
  home: Rect | null;
  hinge: Rect[];
  /** The side buttons (drawing coordinates) with the edge of the body they stand out of. */
  buttons: (Rect & { edge: Edge })[];
  /** The safe area the page gets in the preview (CSS pixels). */
  insets: Insets;
}

/** A button on an edge of the body in portrait: from `at` along the edge (a share of its length, from the top or left
 * end) for `length`. */
interface Segment { edge: Edge; at: number; length: number }
/** All in px of the screen, upright. */
interface Spec {
  /** The rim at the sides, and above and below the screen. */
  rim: number;
  ends?: number;
  screenRadius: number;
  /** Without one: the screen's and the rim. */
  bodyRadius?: number;
  buttons: readonly Segment[];
  /** The camera in the middle of the rim of this edge. */
  camera?: { edge: Edge; size: number };
  bar?: { portrait: number; landscape: number; height: number; bottom: number };
  /** The size of the round button. */
  home?: number;
}

/** Room around the body for the buttons, so the drawing stays centred whichever sides have buttons. */
const PAD = 3;
/** The light metal band at the body's edge, inside it the black glass around the screen. */
const BAND = 3;

const iosButtons: readonly Segment[] = [{ edge: "left", at: .2, length: .07 }, { edge: "left", at: .29, length: .07 }, { edge: "right", at: .24, length: .11 }];
const androidButtons: readonly Segment[] = [{ edge: "right", at: .22, length: .06 }, { edge: "right", at: .31, length: .12 }];
const tabletButtons: readonly Segment[] = [{ edge: "top", at: .8, length: .07 }, { edge: "right", at: .07, length: .05 }, { edge: "right", at: .13, length: .05 }];

const specs = {
  phone: {
    ios: { rim: 12, screenRadius: 48, buttons: iosButtons, bar: { portrait: 134, landscape: 200, height: 5, bottom: 8 } },
    android: { rim: 11, screenRadius: 30, buttons: androidButtons, camera: { edge: "top", size: 5 }, bar: { portrait: 108, landscape: 140, height: 4, bottom: 9 } },
    neutral: { rim: 11, screenRadius: 30, buttons: androidButtons, camera: { edge: "top", size: 5 } },
  },
  tablet: {
    ios: { rim: 20, screenRadius: 18, buttons: tabletButtons, camera: { edge: "right", size: 7 }, bar: { portrait: 300, landscape: 300, height: 5, bottom: 7 } },
    android: { rim: 22, screenRadius: 12, buttons: tabletButtons, camera: { edge: "top", size: 7 }, bar: { portrait: 160, landscape: 160, height: 4, bottom: 8 } },
    neutral: { rim: 22, screenRadius: 12, buttons: tabletButtons, camera: { edge: "top", size: 7 } },
  },
} satisfies Record<DeviceForm, Record<BezelLook, Spec>>;
/** With a round button below the screen: a square screen with room above and below it. */
const buttonSpecs: Record<DeviceForm, Spec> = {
  phone: { rim: 14, ends: 76, screenRadius: 2, bodyRadius: 54, buttons: iosButtons, camera: { edge: "top", size: 6 }, home: 48 },
  tablet: { rim: 26, ends: 62, screenRadius: 2, bodyRadius: 30, buttons: tabletButtons, camera: { edge: "top", size: 7 }, home: 42 },
};
/** A phone folded open: a phone's rim around a screen as large as a tablet's. */
const openSpec: Spec = { rim: 12, screenRadius: 20, buttons: androidButtons, bar: { portrait: 160, landscape: 160, height: 4, bottom: 8 } };

/** The platform's frame, or a neutral one when the device did not identify its platform. */
export function bezelLook(size: DeviceSize): BezelLook {
  return size.look ?? "neutral";
}

/** Where the body ends on each edge turns to after a quarter turn to the left, and to the right. */
const turnedLeft: Readonly<Record<Edge, Edge>> = { left: "bottom", right: "top", top: "left", bottom: "right" };
const turnedRight: Readonly<Record<Edge, Edge>> = { left: "top", right: "bottom", top: "right", bottom: "left" };

/** The camera's cut-out in a screen `across` px wide (upright), `deep` as the edge it keeps free. The pill has a phone's
 * proportions (126 × 37 at 393 px across), 11 px below the edge of a screen that keeps 59 px free. */
function cutoutIn(shape: "pill" | "notch" | "hole", across: number, deep: number, open: boolean): Rect {
  if (shape === "pill") return { x: (across - 126) / 2, y: Math.round((deep - 37) / 2), width: 126, height: 37 };
  if (shape === "notch") { const width = Math.round(across * .21) * 2; return { x: (across - width) / 2, y: 0, width, height: Math.round(deep * .68) }; }
  // Folded open, a phone has its hole above the half on the right.
  return { x: (open ? across * .75 : across / 2) - 6.5, y: Math.round((deep - 13) / 2), width: 13, height: 13 };
}

/** The frame of a device in the orientation shown. */
export function bezelGeometry(size: DeviceSize, orientation: PreviewOrientation): BezelGeometry {
  const look = bezelLook(size), form = formOf(size), front = frontOf(size), landscape = orientation === "landscape";
  const spec: Spec = front.button ? buttonSpecs[form] : front.open ? openSpec : specs[form][look];
  const { width, height, insets, around, scale: unit, cut, cutRight } = screenView(size, orientation, front);
  const px = (value: number) => value * unit, rim = px(spec.rim), ends = px(spec.ends ?? spec.rim), pad = px(PAD), radius = spec.bodyRadius ?? spec.screenRadius + spec.rim;
  // The whole screen as it is held, then upright: everything is laid out in portrait first, then turned.
  const whole = { width: width + around.left + around.right, height: height + around.top + around.bottom };
  const [sw, sh] = landscape ? [whole.height, whole.width] : [whole.width, whole.height];
  const body: Rect = { x: pad, y: pad, width: sw + 2 * rim, height: sh + 2 * ends };
  const dw = body.width + 2 * pad, dh = body.height + 2 * pad;
  const buttons = spec.buttons.map(({ edge, at, length }) => {
    // One pixel of each button lies under the body, so it never looks detached.
    const along = edge === "left" || edge === "right" ? body.height : body.width;
    const start = Math.round(at * along), extent = Math.round(length * along);
    const rect: Rect = edge === "left" ? { x: 0, y: body.y + start, width: pad + 1, height: extent }
      : edge === "right" ? { x: body.x + body.width - 1, y: body.y + start, width: pad + 1, height: extent }
      : edge === "top" ? { x: body.x + start, y: 0, width: extent, height: pad + 1 }
      : { x: body.x + start, y: body.y + body.height - 1, width: extent, height: pad + 1 };
    return { ...rect, edge };
  });
  const round = (x: number, y: number, d: number): Rect => ({ x: x - d / 2, y: y - d / 2, width: d, height: d });
  const middle = body.x + body.width / 2, foot = body.y + body.height;
  const camera = !front.camera && spec.camera ? spec.camera.edge === "right" ? round(body.x + body.width - rim / 2, body.y + body.height / 2, px(spec.camera.size))
    : round(middle, body.y + ends / 2, px(spec.camera.size)) : null;
  const home = spec.home ? round(middle, foot - ends / 2, px(spec.home)) : null;
  const hinge = front.open ? [body.y, foot - px(BAND)].map((y): Rect => ({ x: middle - px(14), y, width: px(28), height: px(BAND) })) : [];

  // A quarter turn inside a box `across` wide and `down` high: to the left (x, y) goes to (y, across - x).
  const right = landscape && cutRight;
  const turn = (r: Rect, across: number, down: number): Rect => !landscape ? r
    : right ? { x: down - r.y - r.height, y: r.x, width: r.height, height: r.width } : { x: r.y, y: across - r.x - r.width, width: r.height, height: r.width };
  const turned = (edge: Edge) => (landscape ? (right ? turnedRight : turnedLeft)[edge] : edge);
  const screen = turn({ x: pad + rim, y: pad + ends, width: sw, height: sh }, dw, dh);
  /** From the whole screen's own corner to the page's. */
  const onPage = (r: Rect): Rect => ({ ...r, x: r.x - around.left, y: r.y - around.top });

  let cutout: BezelGeometry["cutout"] = null;
  if (front.camera) {
    const at = cutoutIn(front.camera, sw / unit, cut, front.open), edge = turned("top");
    const rect = onPage(turn({ x: px(at.x), y: px(at.y), width: px(at.width), height: px(at.height) }, sw, sh));
    // Only where the page keeps clear of it: no camera is drawn over what the device shows.
    if (insets[edge] + around[edge] >= px(at.y + at.height)) cutout = { ...rect, shape: front.camera, edge };
  }
  const bar = spec.bar && insets.bottom + around.bottom >= px(spec.bar.bottom + spec.bar.height) ? ((): Rect => {
    const long = px(landscape ? spec.bar!.landscape : spec.bar!.portrait);
    return onPage({ x: (whole.width - long) / 2, y: whole.height - px(spec.bar!.bottom + spec.bar!.height), width: long, height: px(spec.bar!.height) });
  })() : null;
  // The address stands in the higher one of the two.
  const beside: BezelGeometry["strips"] = [
    { edge: "top", x: -around.left, y: -around.top, width: whole.width, height: around.top, field: around.top >= around.bottom },
    { edge: "bottom", x: -around.left, y: height, width: whole.width, height: around.bottom, field: around.bottom > around.top },
    { edge: "left", x: -around.left, y: 0, width: around.left, height, field: false },
    { edge: "right", x: width, y: 0, width: around.right, height, field: false },
  ];

  return {
    look, form, orientation, unit,
    width: landscape ? dh : dw, height: landscape ? dw : dh,
    body: turn(body, dw, dh), bodyRadius: px(radius), band: px(BAND),
    screen: { x: screen.x + around.left, y: screen.y + around.top, width, height }, screenRadius: px(spec.screenRadius), around, strips: beside.filter((strip) => strip.width > 0 && strip.height > 0),
    cutout, bar, camera: camera && turn(camera, dw, dh), home: home && turn(home, dw, dh), hinge: hinge.map((r) => turn(r, dw, dh)),
    buttons: buttons.map((b) => ({ ...turn(b, dw, dh), edge: turned(b.edge) })),
    insets,
  };
}
