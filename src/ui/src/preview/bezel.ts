// Generic phone and tablet frames around the live preview (PreviewFrame.tsx, ruling R34): drawn with CSS only, no picture,
// no logo, no product. Three looks:
// - "ios": rounded body, a narrow even rim, a pill-shaped camera cut-out at the top, two buttons left and one right, a
//   thin home bar at the bottom;
// - "android": slightly squarer corners, a round camera hole at the top, the buttons on the right, a navigation bar;
// - "neutral" for a paired device whose platform the host does not tell (deviceSizes.ts fromDevice): the Android body
//   with nothing drawn in its screen and no safe area added. The viewport it reported may already leave out the status
//   bar (a browser tab) or not (from the home screen); a drawn cut-out could cover content the device shows.
// Tablets have an even rim with the camera in it and nothing in the screen but the bar.
//
// The screen is exactly the device's CSS viewport (the frame inside keeps its size); the body comes around it and the
// buttons stand out of it, and the whole drawing is fitted into the free space. The frame turns with the device: in
// landscape it is turned a quarter to the left (the cut-out is on the left, the side buttons on top and bottom), while
// the bar, drawn by the system, stays at the bottom of the screen. The safe area (insets) keeps the page's content clear
// of the drawn cut-out and bar (previewHost.ts sends it, remote.css takes it for --safe-*); the values are below.
import type { Insets } from "../shell/useSwipes";
import { oriented, type DeviceForm, type DeviceLook, type DeviceSize, type PreviewOrientation } from "./deviceSizes";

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
  /** The body in the drawing, its corner radius and the width of the light metal band at its edge. */
  body: Rect;
  bodyRadius: number;
  band: number;
  /** The screen in the drawing: exactly the viewport, with rounded corners. */
  screen: Rect;
  screenRadius: number;
  /** The camera cut-out in the screen (screen coordinates); none on tablets and in the neutral look. */
  cutout: (Rect & { shape: "pill" | "hole" }) | null;
  /** The home or navigation bar in the screen (screen coordinates), at its bottom in either orientation. */
  bar: Rect | null;
  /** The camera in the rim (drawing coordinates) where it is not in the screen. */
  camera: Rect | null;
  /** The side buttons (drawing coordinates) with the edge of the body they stand out of. */
  buttons: (Rect & { edge: Edge })[];
  /** The safe area the page gets in the preview (CSS pixels). */
  insets: Insets;
}

/** A button on an edge of the body in portrait: from `at` along the edge (a share of its length, from the top or left
 * end) for `length`. */
interface Segment { edge: Edge; at: number; length: number }
interface Spec {
  rim: number;
  screenRadius: number;
  buttons: readonly Segment[];
  cutout: { shape: "pill" | "hole"; width: number; height: number; top: number } | null;
  /** The camera in the middle of the rim of this edge (portrait). */
  camera: { edge: Edge; size: number } | null;
  bar: { portrait: number; landscape: number; height: number; bottom: number } | null;
  insets: { portrait: Insets; landscape: Insets };
}

/** Room around the body for the buttons, so the drawing stays centred whichever sides have buttons. */
const PAD = 3;
/** The light metal band at the body's edge, inside it the black glass around the screen. */
const BAND = 3;
const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const tabletInsets: Insets = { top: 24, right: 0, bottom: 20, left: 0 };

const androidButtons: readonly Segment[] = [{ edge: "right", at: .22, length: .06 }, { edge: "right", at: .31, length: .12 }];
const tabletButtons: readonly Segment[] = [{ edge: "top", at: .8, length: .07 }, { edge: "right", at: .07, length: .05 }, { edge: "right", at: .13, length: .05 }];

// Insets: iOS keeps 59 px for the status bar with the cut-out and 34 px for the home bar (21 px in landscape, where the
// cut-out side and its mirror keep 59 px); Android 32 px above (status bar and camera hole) and 24 px for the gesture bar;
// tablets 24 px for the status bar and 20 px for the bar. Each is larger than the part drawn there (bezel.test.ts).
// Android in landscape (32 px on the camera side, 24 px below, nothing above or on the other side) is an assumption from
// the portrait values, not measured on a device.
const specs: Readonly<Record<DeviceForm, Readonly<Record<BezelLook, Spec>>>> = {
  phone: {
    ios: {
      rim: 12, screenRadius: 48,
      buttons: [{ edge: "left", at: .2, length: .07 }, { edge: "left", at: .29, length: .07 }, { edge: "right", at: .24, length: .11 }],
      // The proportions of a phone's pill cut-out (about 126 × 37 at 393 px across, 11 px below the edge); the device
      // page's audio island sits centred under it (remote.css).
      cutout: { shape: "pill", width: 126, height: 37, top: 11 }, camera: null,
      bar: { portrait: 134, landscape: 200, height: 5, bottom: 8 },
      insets: { portrait: { top: 59, right: 0, bottom: 34, left: 0 }, landscape: { top: 0, right: 59, bottom: 21, left: 59 } },
    },
    android: {
      rim: 11, screenRadius: 30, buttons: androidButtons,
      cutout: { shape: "hole", width: 13, height: 13, top: 10 }, camera: null,
      bar: { portrait: 108, landscape: 140, height: 4, bottom: 9 },
      insets: { portrait: { top: 32, right: 0, bottom: 24, left: 0 }, landscape: { top: 0, right: 0, bottom: 24, left: 32 } },
    },
    neutral: { rim: 11, screenRadius: 30, buttons: androidButtons, cutout: null, camera: { edge: "top", size: 5 }, bar: null, insets: { portrait: none, landscape: none } },
  },
  tablet: {
    ios: { rim: 20, screenRadius: 18, buttons: tabletButtons, cutout: null, camera: { edge: "right", size: 7 },
      bar: { portrait: 300, landscape: 300, height: 5, bottom: 7 }, insets: { portrait: tabletInsets, landscape: tabletInsets } },
    android: { rim: 22, screenRadius: 12, buttons: tabletButtons, cutout: null, camera: { edge: "top", size: 7 },
      bar: { portrait: 160, landscape: 160, height: 4, bottom: 8 }, insets: { portrait: tabletInsets, landscape: tabletInsets } },
    neutral: { rim: 22, screenRadius: 12, buttons: tabletButtons, cutout: null, camera: { edge: "top", size: 7 }, bar: null, insets: { portrait: none, landscape: none } },
  },
};

/** The look of the frame for a size: the platform's style for the typical sizes, neutral for a reported viewport. */
export function bezelLook(size: DeviceSize): BezelLook {
  return size.look ?? "neutral";
}

/** Where the body ends on each edge turns to after a quarter turn to the left. */
const turnedEdge: Readonly<Record<Edge, Edge>> = { left: "bottom", right: "top", top: "left", bottom: "right" };

/** The frame of a device (its size in portrait) in the orientation shown. */
export function bezelGeometry(size: DeviceSize, orientation: PreviewOrientation): BezelGeometry {
  const look = bezelLook(size);
  const spec = specs[size.form][look];
  // Everything is laid out in portrait first, then turned.
  const { width: sw, height: sh } = oriented(size, "portrait");
  const body: Rect = { x: PAD, y: PAD, width: sw + 2 * spec.rim, height: sh + 2 * spec.rim };
  const dw = body.width + 2 * PAD, dh = body.height + 2 * PAD;
  const screen: Rect = { x: PAD + spec.rim, y: PAD + spec.rim, width: sw, height: sh };
  const buttons = spec.buttons.map(({ edge, at, length }) => {
    // One pixel of each button lies under the body, so it never looks detached.
    const along = edge === "left" || edge === "right" ? body.height : body.width;
    const start = Math.round(at * along), extent = Math.round(length * along);
    const rect: Rect = edge === "left" ? { x: 0, y: body.y + start, width: PAD + 1, height: extent }
      : edge === "right" ? { x: body.x + body.width - 1, y: body.y + start, width: PAD + 1, height: extent }
      : edge === "top" ? { x: body.x + start, y: 0, width: extent, height: PAD + 1 }
      : { x: body.x + start, y: body.y + body.height - 1, width: extent, height: PAD + 1 };
    return { ...rect, edge };
  });
  const camera = spec.camera && ((): Rect => {
    const { edge, size: d } = spec.camera!, mid = spec.rim / 2;
    const x = edge === "left" ? body.x + mid : edge === "right" ? body.x + body.width - mid : body.x + body.width / 2;
    const y = edge === "top" ? body.y + mid : edge === "bottom" ? body.y + body.height - mid : body.y + body.height / 2;
    return { x: x - d / 2, y: y - d / 2, width: d, height: d };
  })();
  const cutout = spec.cutout && { x: (sw - spec.cutout.width) / 2, y: spec.cutout.top, width: spec.cutout.width, height: spec.cutout.height };

  const landscape = orientation === "landscape";
  // A quarter turn to the left inside a box `across` wide: (x, y) goes to (y, across - x).
  const turn = (r: Rect, across: number): Rect => landscape ? { x: r.y, y: across - r.x - r.width, width: r.height, height: r.width } : r;
  const shown = landscape ? { width: sh, height: sw } : { width: sw, height: sh };
  const bar = spec.bar && ((): Rect => {
    const width = landscape ? spec.bar!.landscape : spec.bar!.portrait;
    return { x: (shown.width - width) / 2, y: shown.height - spec.bar!.bottom - spec.bar!.height, width, height: spec.bar!.height };
  })();
  return {
    look, form: size.form, orientation,
    width: landscape ? dh : dw, height: landscape ? dw : dh,
    body: turn(body, dw), bodyRadius: spec.screenRadius + spec.rim, band: BAND,
    screen: turn(screen, dw), screenRadius: spec.screenRadius,
    cutout: cutout && { ...turn(cutout, sw), shape: spec.cutout!.shape },
    bar,
    camera: camera && turn(camera, dw),
    buttons: buttons.map((b) => ({ ...turn(b, dw), edge: landscape ? turnedEdge[b.edge] : b.edge })),
    insets: landscape ? spec.insets.landscape : spec.insets.portrait,
  };
}
