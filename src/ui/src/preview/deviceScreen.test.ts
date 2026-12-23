// How the preview reads what a device said about its screen (deviceScreen.ts): the page and its free edges for each way it is
// held exactly as reported, the way it was never held worked out, and the front of the device from the numbers alone. The
// numbers are what such devices report; no name of a model is in the interface.
import { describe, expect, it } from "vitest";
import type { DeviceScreenInfo, DeviceScreenSide } from "../commands";
import { formOf, frontOf, screenView, steadyViewport } from "./deviceScreen";
import { deviceSizes, fromDevice, oriented, type DeviceLook, type DeviceSize } from "./deviceSizes";

type Edges = [top: number, right: number, bottom: number, left: number];
const side = (w: number, h: number, [top, right, bottom, left]: Edges = [0, 0, 0, 0]): DeviceScreenSide => ({ w, h, top, right, bottom, left });
const edges = ([top, right, bottom, left]: Edges) => ({ top, right, bottom, left });
/** A connected device of this look with this screen, as the studio gets it. */
function device(look: DeviceLook | undefined, [w, h]: [number, number], bars: boolean, sides: Pick<DeviceScreenInfo, "portrait" | "landscape">): DeviceSize {
  const now = sides.portrait ?? sides.landscape!;
  return { ...fromDevice({ w: now.w, h: now.h, screen: { w, h, bars, ...sides } })!, ...(look ? { look } : {}) };
}
const page = (size: DeviceSize, orientation: "portrait" | "landscape") => { const { width, height } = screenView(size, orientation); return [width, height]; };

/** The front from one report; from the home screen or the app unless `bars`. */
const fronts: [name: string, look: DeviceLook | undefined, screen: [number, number], bars: boolean, sides: Pick<DeviceScreenInfo, "portrait" | "landscape">, form: "phone" | "tablet", front: Partial<ReturnType<typeof frontOf>>][] = [
  ["iPhone with a pill", "ios", [393, 852], false, { portrait: side(393, 852, [59, 0, 34, 0]) }, "phone", { camera: "pill" }],
  ["the same, large", "ios", [430, 932], false, { portrait: side(430, 932, [59, 0, 34, 0]) }, "phone", { camera: "pill" }],
  ["the same, with a larger display zoom", "ios", [320, 693], false, { portrait: side(320, 693, [48, 0, 28, 0]) }, "phone", { camera: "pill" }],
  ["newer ones with a deeper edge", "ios", [402, 874], false, { portrait: side(402, 874, [62, 0, 34, 0]) }, "phone", { camera: "pill" }],
  ["and a deeper one still", "ios", [420, 912], false, { portrait: side(420, 912, [68, 0, 34, 0]) }, "phone", { camera: "pill" }],
  ["held sideways only", "ios", [393, 852], false, { landscape: side(852, 393, [0, 59, 21, 59]) }, "phone", { camera: "pill" }],
  ["iPhone with a notch", "ios", [390, 844], false, { portrait: side(390, 844, [47, 0, 34, 0]) }, "phone", { camera: "notch" }],
  ["the same, small", "ios", [375, 812], false, { portrait: side(375, 812, [50, 0, 34, 0]) }, "phone", { camera: "notch" }],
  ["the same, large", "ios", [414, 896], false, { portrait: side(414, 896, [48, 0, 34, 0]) }, "phone", { camera: "notch" }],
  ["the same, sideways in Safari", "ios", [390, 844], true, { landscape: side(844, 340, [0, 47, 21, 47]) }, "phone", { camera: "notch" }],
  ["upright in Safari, which keeps the edges to itself: by its screen", "ios", [393, 852], true, { portrait: side(393, 659) }, "phone", { camera: "pill" }],
  ["the same with a notch", "ios", [390, 844], true, { portrait: side(390, 664) }, "phone", { camera: "notch" }],
  ["iPhone with a round button", "ios", [375, 667], false, { portrait: side(375, 667, [20, 0, 0, 0]) }, "phone", { button: true }],
  ["the same, small, in Safari", "ios", [320, 568], true, { portrait: side(320, 454) }, "phone", { button: true }],
  ["the same, large, sideways", "ios", [414, 736], false, { landscape: side(736, 414) }, "phone", { button: true }],
  ["iPad", "ios", [820, 1180], false, { portrait: side(820, 1180, [24, 0, 20, 0]) }, "tablet", {}],
  ["the small one", "ios", [744, 1133], false, { landscape: side(1133, 744, [24, 0, 20, 0]) }, "tablet", {}],
  ["iPad in Safari", "ios", [820, 1180], true, { landscape: side(1180, 746, [0, 0, 20, 0]) }, "tablet", {}],
  ["iPad with a round button", "ios", [810, 1080], false, { portrait: side(810, 1080, [20, 0, 0, 0]) }, "tablet", { button: true }],
  ["the same in Safari", "ios", [768, 1024], true, { portrait: side(768, 954) }, "tablet", { button: true }],
  ["a screen of the kind with a button, but with the home bar's edge", "ios", [834, 1112], false, { portrait: side(834, 1112, [24, 0, 20, 0]) }, "tablet", {}],
  ["Android phone with the camera in the screen", "android", [412, 915], false, { portrait: side(412, 915, [32, 0, 0, 0]) }, "phone", { camera: "hole" }],
  ["the same, sideways, the camera at the right", "android", [412, 915], false, { landscape: side(915, 412, [0, 32, 0, 0]) }, "phone", { camera: "hole" }],
  ["Android phone with the camera in the rim", "android", [360, 640], false, { portrait: side(360, 640) }, "phone", {}],
  ["a tall one that keeps no edge free", "android", [412, 915], false, { portrait: side(412, 915) }, "phone", {}],
  ["Android phone in a browser: today's tall ones have it in the screen", "android", [412, 915], true, { portrait: side(412, 785) }, "phone", { camera: "hole" }],
  ["the same, an old short one", "android", [360, 640], true, { portrait: side(360, 560) }, "phone", {}],
  ["Android tablet", "android", [800, 1280], false, { portrait: side(800, 1280) }, "tablet", {}],
  ["Android tablet that keeps an edge free", "android", [800, 1280], false, { portrait: side(800, 1280, [30, 0, 0, 0]) }, "tablet", {}],
  ["foldable phone, closed", "android", [360, 882], false, { portrait: side(360, 882, [34, 0, 0, 0]) }, "phone", { camera: "hole" }],
  ["foldable phone, open", "android", [701, 841], false, { portrait: side(701, 841) }, "tablet", { open: true }],
  ["foldable phone, open, with the camera in the screen", "android", [701, 841], false, { portrait: side(701, 841, [30, 0, 0, 0]) }, "tablet", { open: true, camera: "hole" }],
  ["not said what it is", undefined, [393, 852], false, { portrait: side(393, 852, [59, 0, 34, 0]) }, "phone", {}],
  ["not said, nearly square", undefined, [800, 900], true, { portrait: side(800, 800) }, "tablet", {}],
];

describe("the front of a device", () => {
  it.each(fronts)("%s", (_name, look, screen, bars, sides, form, front) => {
    const size = device(look, screen, bars, sides);
    expect(formOf(size)).toBe(form);
    expect(frontOf(size)).toEqual({ camera: null, button: false, open: false, ...front });
  });

  it("without a report: the typical phone and tablet of its platform, and a round button by its size", () => {
    expect(frontOf(deviceSizes.iphone).camera).toBe("pill");
    expect(frontOf(deviceSizes.android).camera).toBe("hole");
    for (const id of ["ipad", "ipad-pro", "android-tablet"] as const) expect(frontOf(deviceSizes[id])).toEqual({ camera: null, button: false, open: false });
    expect(frontOf({ width: 375, height: 667, form: "phone", look: "ios" })).toEqual({ camera: null, button: true, open: false });
    // Nothing is guessed for a device that did not say what it is.
    expect(frontOf({ width: 375, height: 667, form: "phone" })).toEqual({ camera: null, button: false, open: false });
  });
});

describe("the page as the device has it", () => {
  it("both ways exactly as reported, with exactly its free edges", () => {
    const upright: Edges = [59, 0, 34, 0], turned: Edges = [0, 59, 21, 59];
    const home = device("ios", [393, 852], false, { portrait: side(393, 852, upright), landscape: side(852, 393, turned) });
    expect(screenView(home, "portrait")).toMatchObject({ width: 393, height: 852, insets: edges(upright), around: edges([0, 0, 0, 0]), scale: 1, cut: 59, cutRight: false });
    expect(screenView(home, "landscape")).toMatchObject({ width: 852, height: 393, insets: edges(turned), around: edges([0, 0, 0, 0]) });
    // In a browser both ways are smaller, and not the same page turned.
    const safari = device("ios", [393, 852], true, { portrait: side(393, 659), landscape: side(852, 343, turned) });
    expect([page(safari, "portrait"), page(safari, "landscape")]).toEqual([[393, 659], [852, 343]]);
    expect(oriented(safari, "landscape")).toMatchObject({ width: 852, height: 343, form: "phone", look: "ios" });
    // Where the page lies: below the camera's edge and above the rest, sideways below the bar with the address.
    expect(screenView(safari, "portrait").around).toEqual(edges([59, 0, 134, 0]));
    expect(screenView(safari, "landscape").around).toEqual(edges([50, 0, 0, 0]));
    // Android keeps the camera's edge out of a browser's page, and the gesture bar's room below it.
    const chrome = device("android", [412, 915], true, { portrait: side(412, 785), landscape: side(883, 256) });
    expect(screenView(chrome, "portrait").around).toEqual(edges([106, 0, 24, 0]));
    expect(screenView(chrome, "landscape").around).toEqual(edges([132, 0, 24, 32]));
    expect(screenView(chrome, "portrait").insets).toEqual(edges([0, 0, 0, 0]));
  });

  it("the way it was never held is worked out from the other one", () => {
    const estimate = (look: DeviceLook | undefined, screen: [number, number], bars: boolean, known: DeviceScreenSide) => {
      const upright = known.h >= known.w, view = screenView(device(look, screen, bars, upright ? { portrait: known } : { landscape: known }), upright ? "landscape" : "portrait");
      return [[view.width, view.height], view.insets];
    };
    // The whole screen turns; the edges go with the camera, the home bar stays below.
    expect(estimate("ios", [393, 852], false, side(393, 852, [59, 0, 34, 0]))).toEqual([[852, 393], edges([0, 59, 21, 59])]);
    expect(estimate("ios", [390, 844], false, side(844, 390, [0, 47, 21, 47]))).toEqual([[390, 844], edges([47, 0, 34, 0])]);
    expect(estimate("ios", [375, 667], false, side(375, 667, [20, 0, 0, 0]))).toEqual([[667, 375], edges([0, 0, 0, 0])]);
    expect(estimate("ios", [375, 667], false, side(667, 375))).toEqual([[375, 667], edges([20, 0, 0, 0])]);
    expect(estimate("ios", [820, 1180], false, side(820, 1180, [24, 0, 20, 0]))).toEqual([[1180, 820], edges([24, 0, 20, 0])]);
    expect(estimate("android", [412, 915], false, side(412, 915, [32, 0, 0, 0]))).toEqual([[915, 412], edges([0, 0, 0, 32])]);
    expect(estimate("android", [412, 915], false, side(915, 412, [0, 32, 0, 0]))).toEqual([[412, 915], edges([32, 0, 0, 0])]);
    expect(estimate("android", [701, 841], false, side(701, 841, [30, 0, 0, 0]))).toEqual([[841, 701], edges([0, 0, 0, 30])]);
    // In a browser the bars take their share, which is not the same both ways on a phone.
    expect(estimate("ios", [393, 852], true, side(393, 659))).toEqual([[852, 343], edges([0, 59, 21, 59])]);
    expect(estimate("ios", [393, 852], true, side(852, 343, [0, 59, 21, 59]))).toEqual([[393, 659], edges([0, 0, 0, 0])]);
    expect(estimate("ios", [375, 667], true, side(667, 325))).toEqual([[375, 553], edges([0, 0, 0, 0])]);
    expect(estimate("ios", [820, 1180], true, side(1180, 746, [0, 0, 20, 0]))).toEqual([[820, 1106], edges([0, 0, 20, 0])]);
    expect(estimate("android", [412, 915], true, side(412, 785))).toEqual([[883, 332], edges([0, 0, 0, 0])]);
    expect(estimate("android", [412, 915], true, side(883, 332))).toEqual([[412, 805], edges([0, 0, 0, 0])]);
    expect(estimate("android", [800, 1280], true, side(1280, 696))).toEqual([[800, 1176], edges([0, 0, 0, 0])]);
    // Not said what it is: the same screen turned, less what was taken from it.
    expect(estimate(undefined, [800, 1280], true, side(1280, 700))).toEqual([[800, 1180], edges([0, 0, 0, 0])]);
  });

  it("a page laid out for a computer is drawn on the phone it was seen on, only smaller", () => {
    const wide = device("ios", [393, 852], true, { portrait: side(980, 1643) }), upright = screenView(wide, "portrait"), turned = screenView(wide, "landscape");
    expect([upright.width, upright.height]).toEqual([980, 1643]);
    expect(upright.scale).toBeCloseTo(980 / 393, 5);
    // The bars belong to the phone: as high on it as ever, so more px of the page.
    expect(upright.around).toEqual(edges([147, 0, 335, 0]));
    // Turned it keeps its width, and the phone has the proportions of a phone.
    expect(turned.width).toBe(980);
    expect(turned.height).toBe(Math.round((393 - 50) * 980 / 852));
  });

  it("a rounding is no bar, and the camera counts on the side the device keeps free", () => {
    expect(screenView(device("ios", [393, 852], false, { portrait: side(393, 850, [59, 0, 34, 0]) }), "portrait").around).toEqual(edges([0, 0, 0, 0]));
    const right = device("android", [412, 915], false, { landscape: side(915, 412, [0, 32, 0, 0]) });
    expect(screenView(right, "landscape").cutRight).toBe(true);
    expect(screenView(right, "portrait").cutRight).toBe(false);
  });

  it("typical sizes stay as they are: the screen turned, with the edges such devices keep", () => {
    expect(screenView(deviceSizes.iphone, "landscape")).toMatchObject({ width: 844, height: 390, insets: edges([0, 59, 21, 59]), around: edges([0, 0, 0, 0]), scale: 1 });
    expect(screenView(deviceSizes["android-tablet"], "portrait")).toMatchObject({ width: 800, height: 1280, insets: edges([24, 0, 20, 0]) });
    // Paired before devices said their screen: the size alone, and no edge is made up.
    expect(screenView(fromDevice({ w: 852, h: 393 })!, "portrait")).toMatchObject({ width: 393, height: 852, insets: edges([0, 0, 0, 0]) });
  });
});

describe("what the studio goes on with", () => {
  const screen = (over: Partial<DeviceScreenInfo>): DeviceScreenInfo => ({ w: 412, h: 915, bars: true, portrait: null, landscape: null, ...over });
  const at = (w: number, h: number, over: Partial<DeviceScreenInfo>) => ({ w, h, dpr: 2, platform: "android" as const, screen: screen(over) });

  it("turning the device or a browser's bar that goes away moves nothing", () => {
    const opened = at(412, 785, { portrait: side(412, 785) });
    expect(steadyViewport(opened, at(412, 841, { portrait: side(412, 841) }))).toBe(opened);
    expect(steadyViewport(opened, null)).toBe(opened);
    expect(steadyViewport(opened, { w: 300, h: 500, dpr: 2 })).toBe(opened);
    expect(steadyViewport(undefined, opened)).toBe(opened);
    expect(steadyViewport(null, null)).toBeNull();
  });

  it("a way it is held for the first time is added", () => {
    const opened = at(412, 785, { portrait: side(412, 785) });
    const turned = steadyViewport(opened, at(883, 256, { portrait: side(412, 841), landscape: side(883, 256) }))!;
    expect(turned).toEqual(at(412, 785, { portrait: side(412, 785), landscape: side(883, 256) }));
    expect(steadyViewport(turned, at(883, 300, { portrait: side(412, 841), landscape: side(883, 300) }))).toBe(turned);
  });

  it("another screen takes its place at once: folded open, or from the home screen instead of the browser", () => {
    const closed = at(412, 785, { portrait: side(412, 785) });
    for (const other of [at(701, 760, { w: 701, h: 841, portrait: side(701, 760) }), at(412, 915, { bars: false, portrait: side(412, 915) })]) expect(steadyViewport(closed, other)).toBe(other);
    // Paired before devices said their screen.
    expect(steadyViewport({ w: 412, h: 785, dpr: 2 }, closed)).toBe(closed);
  });
});
