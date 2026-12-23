// The generic device frames around the live preview (ruling R34): which look a size gets, where the drawn parts sit in
// portrait and turned to landscape, that the screen stays exactly the device's viewport, and the safe area the page gets
// so that nothing drawn covers its content.
import { describe, expect, it } from "vitest";
import type { DeviceScreenInfo } from "../commands";
import { bezelGeometry, bezelLook, type BezelGeometry, type Rect } from "./bezel";
import { deviceSizes, fromDevice, type DeviceLook, type DeviceSize, type DeviceSizeId } from "./deviceSizes";

/** `slack`: only the rounding of a page drawn smaller than it is laid out. */
const inside = (inner: Rect, outer: Rect, slack = .001) => inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack;
const centreX = (r: Rect) => r.x + r.width / 2;
const centreY = (r: Rect) => r.y + r.height / 2;
/** The part of the screen the page may use: the screen minus the insets (screen coordinates). */
const content = (g: BezelGeometry): Rect => ({ x: g.insets.left, y: g.insets.top,
  width: g.screen.width - g.insets.left - g.insets.right, height: g.screen.height - g.insets.top - g.insets.bottom });
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("device frame look", () => {
  it("draws iPhone and iPad sizes in the iOS look and Android sizes in the Android look", () => {
    const looks = Object.fromEntries((Object.keys(deviceSizes) as DeviceSizeId[]).map((id) => [id, bezelLook(deviceSizes[id])]));
    expect(looks).toEqual({ "iphone": "ios", "iphone-max": "ios", "android": "android", "android-small": "android",
      "ipad": "ios", "ipad-pro": "ios", "android-tablet": "android" });
    expect(bezelGeometry(deviceSizes.ipad, "portrait").form).toBe("tablet");
    expect(bezelGeometry(deviceSizes.android, "portrait").form).toBe("phone");
  });

  it("gives a paired device without a known platform the neutral frame: nothing in its screen, no safe area added", () => {
    const reported = fromDevice({ w: 393, h: 852, dpr: 3 })!;
    expect(bezelLook(reported)).toBe("neutral");
    for (const orientation of ["portrait", "landscape"] as const) {
      const g = bezelGeometry(reported, orientation);
      expect(g.look).toBe("neutral");
      expect(g.cutout).toBeNull();
      expect(g.bar).toBeNull();
      expect(g.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
      // A camera in the rim, outside the screen, and buttons on one side only (the Android body).
      expect(g.camera).not.toBeNull();
      expect(overlaps(g.camera!, g.screen)).toBe(false);
      expect(inside(g.camera!, g.body)).toBe(true);
      expect(new Set(g.buttons.map((b) => b.edge))).toEqual(new Set([orientation === "portrait" ? "right" : "top"]));
    }
    const tablet = bezelGeometry(fromDevice({ w: 800, h: 1280 })!, "portrait");
    expect([tablet.look, tablet.form, tablet.cutout, tablet.bar]).toEqual(["neutral", "tablet", null, null]);
    expect(tablet.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
});

describe("device frame geometry", () => {
  it("keeps the screen exactly the viewport and puts the frame around it", () => {
    for (const id of Object.keys(deviceSizes) as DeviceSizeId[]) {
      for (const orientation of ["portrait", "landscape"] as const) {
        const size = deviceSizes[id];
        const g = bezelGeometry(size, orientation);
        const [w, h] = orientation === "portrait" ? [size.width, size.height] : [size.height, size.width];
        expect([g.screen.width, g.screen.height], `${id} ${orientation}`).toEqual([w, h]);
        expect(inside(g.screen, g.body)).toBe(true);
        expect(inside(g.body, { x: 0, y: 0, width: g.width, height: g.height })).toBe(true);
        // An even rim: the screen sits in the middle of the body.
        expect(g.screen.x - g.body.x).toBe(g.body.x + g.body.width - g.screen.x - g.screen.width);
        expect(g.screen.y - g.body.y).toBe(g.body.y + g.body.height - g.screen.y - g.screen.height);
        expect(g.width).toBeGreaterThan(w);
        expect(g.height).toBeGreaterThan(h);
        // The buttons stand out of the body, within the drawing.
        for (const button of g.buttons) {
          expect(inside(button, { x: 0, y: 0, width: g.width, height: g.height })).toBe(true);
          expect(inside(button, g.body)).toBe(false);
        }
        // Nothing drawn in the screen covers what the page may use.
        if (g.cutout) { expect(inside(g.cutout, { x: 0, y: 0, width: w, height: h })).toBe(true); expect(overlaps(g.cutout, content(g))).toBe(false); }
        if (g.bar) { expect(inside(g.bar, { x: 0, y: 0, width: w, height: h })).toBe(true); expect(overlaps(g.bar, content(g))).toBe(false); }
      }
    }
  });

  it("draws the iOS phone with a pill cut-out at the top, two buttons left and one right, and a home bar", () => {
    const g = bezelGeometry(deviceSizes.iphone, "portrait");
    expect(g.look).toBe("ios");
    expect(g.cutout!.shape).toBe("pill");
    expect(g.cutout!.width).toBeGreaterThan(g.cutout!.height * 2);
    expect(centreX(g.cutout!)).toBe(g.screen.width / 2);
    expect(g.cutout!.y).toBeLessThan(20);
    expect(g.buttons.filter((b) => b.edge === "left")).toHaveLength(2);
    expect(g.buttons.filter((b) => b.edge === "right")).toHaveLength(1);
    expect(centreX(g.bar!)).toBe(g.screen.width / 2);
    expect(g.bar!.y).toBeGreaterThan(g.screen.height - 20);
    expect(g.camera).toBeNull();
    expect(g.insets).toEqual({ top: 59, right: 0, bottom: 34, left: 0 });
  });

  it("gives the pill cut-out a phone's proportions, with the page's audio island centred under it", () => {
    const g = bezelGeometry(deviceSizes.iphone, "portrait");
    expect([g.cutout!.width, g.cutout!.height, g.cutout!.y]).toEqual([126, 37, 11]);
    // The audio island (remote.css) starts a few pixels below the safe area, centred like the cut-out: it never touches it.
    expect(g.cutout!.y + g.cutout!.height).toBeLessThan(g.insets.top);
    expect(centreX(g.cutout!)).toBe(g.screen.width / 2);
  });

  it("draws the Android phone with squarer corners, a round camera hole, buttons right and a navigation bar", () => {
    const g = bezelGeometry(deviceSizes.android, "portrait");
    const ios = bezelGeometry(deviceSizes.iphone, "portrait");
    expect(g.screenRadius).toBeLessThan(ios.screenRadius);
    expect(g.cutout!.shape).toBe("hole");
    expect(g.cutout!.width).toBe(g.cutout!.height);
    expect(centreX(g.cutout!)).toBe(g.screen.width / 2);
    expect(new Set(g.buttons.map((b) => b.edge))).toEqual(new Set(["right"]));
    expect(centreX(g.bar!)).toBe(g.screen.width / 2);
    expect(g.insets).toEqual({ top: 32, right: 0, bottom: 24, left: 0 });
  });

  it("draws tablets with an even rim and the camera in it, nothing in the screen but the bar", () => {
    const ipad = bezelGeometry(deviceSizes.ipad, "portrait");
    const android = bezelGeometry(deviceSizes["android-tablet"], "portrait");
    for (const g of [ipad, android]) {
      expect(g.cutout).toBeNull();
      expect(g.bar).not.toBeNull();
      expect(overlaps(g.camera!, g.screen)).toBe(false);
      expect(inside(g.camera!, g.body)).toBe(true);
      expect(g.insets).toEqual({ top: 24, right: 0, bottom: 20, left: 0 });
    }
    // The iOS tablet has its camera in the middle of a long side (on top once turned), the Android tablet on top.
    expect(centreY(ipad.camera!)).toBe(ipad.height / 2);
    expect(ipad.camera!.x).toBeGreaterThan(ipad.screen.x + ipad.screen.width);
    expect(centreX(android.camera!)).toBe(android.width / 2);
    expect(android.camera!.y).toBeLessThan(android.screen.y);
  });

  it("turns the frame with the device: cut-out left, buttons top and bottom, the bar stays at the bottom", () => {
    const portrait = bezelGeometry(deviceSizes.iphone, "portrait");
    const g = bezelGeometry(deviceSizes.iphone, "landscape");
    expect(g.orientation).toBe("landscape");
    expect([g.width, g.height]).toEqual([portrait.height, portrait.width]);
    // The pill stands upright at the left edge, in the middle.
    expect(g.cutout!.x).toBeLessThan(20);
    expect(g.cutout!.height).toBeGreaterThan(g.cutout!.width * 2);
    expect(centreY(g.cutout!)).toBe(g.screen.height / 2);
    // The two buttons of the left side are now at the bottom, the one of the right side on top.
    expect(g.buttons.filter((b) => b.edge === "bottom")).toHaveLength(2);
    expect(g.buttons.filter((b) => b.edge === "top")).toHaveLength(1);
    for (const b of g.buttons) expect(b.edge === "bottom" ? b.y >= g.body.y + g.body.height - 1 : b.y + b.height <= g.body.y + 1).toBe(true);
    // The home bar belongs to the system: at the bottom of the turned screen, wider.
    expect(centreX(g.bar!)).toBe(g.screen.width / 2);
    expect(g.bar!.y).toBeGreaterThan(g.screen.height - 20);
    expect(g.bar!.width).toBeGreaterThan(portrait.bar!.width);
    expect(g.insets).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });

    const android = bezelGeometry(deviceSizes.android, "landscape");
    expect(android.cutout!.x).toBeLessThan(20);
    expect(centreY(android.cutout!)).toBe(android.screen.height / 2);
    expect(new Set(android.buttons.map((b) => b.edge))).toEqual(new Set(["top"]));
    expect(android.insets).toEqual({ top: 0, right: 0, bottom: 24, left: 32 });

    // Tablets: the iOS camera moves to the top, the Android camera to the left.
    const ipad = bezelGeometry(deviceSizes.ipad, "landscape");
    expect(centreX(ipad.camera!)).toBe(ipad.width / 2);
    expect(ipad.camera!.y).toBeLessThan(ipad.screen.y);
    const tablet = bezelGeometry(deviceSizes["android-tablet"], "landscape");
    expect(centreY(tablet.camera!)).toBe(tablet.height / 2);
    expect(tablet.camera!.x).toBeLessThan(tablet.screen.x);
    expect(tablet.insets).toEqual({ top: 24, right: 0, bottom: 20, left: 0 });
  });
});

/** A connected device by what it reported: its whole screen, and the page with its free edges for each way it was held. */
type Page = [w: number, h: number, top?: number, right?: number, bottom?: number, left?: number];
function reported(look: DeviceLook | undefined, [w, h]: [number, number], bars: boolean, upright: Page | null, turned: Page | null): DeviceSize {
  const side = (page: Page | null): DeviceScreenInfo["portrait"] => page && { w: page[0], h: page[1], top: page[2] ?? 0, right: page[3] ?? 0, bottom: page[4] ?? 0, left: page[5] ?? 0 };
  const now = (upright ?? turned)!;
  return { ...fromDevice({ w: now[0], h: now[1], screen: { w, h, bars, portrait: side(upright), landscape: side(turned) } })!, ...(look ? { look } : {}) };
}
/** What is drawn besides the body and its side buttons, as [upright, turned]. */
const kinds: [name: string, size: DeviceSize, upright: string, turned: string][] = [
  ["iPhone with a pill", reported("ios", [393, 852], false, [393, 852, 59, 0, 34, 0], [852, 393, 0, 59, 21, 59]), "pill top, bar", "pill left, bar"],
  ["iPhone with a pill, in Safari", reported("ios", [393, 852], true, [393, 659], [852, 343, 0, 59, 21, 59]), "pill top, bar, strip top, strip bottom", "pill left, bar, strip top"],
  ["iPhone with a pill, desktop pages in Safari", reported("ios", [393, 852], true, [980, 1643], null), "pill top, bar, strip top, strip bottom", "pill left, bar, strip top"],
  ["iPhone with a notch", reported("ios", [390, 844], false, [390, 844, 47, 0, 34, 0], [844, 390, 0, 47, 21, 47]), "notch top, bar", "notch left, bar"],
  ["iPhone with a round button", reported("ios", [375, 667], false, [375, 667, 20, 0, 0, 0], [667, 375]), "camera, button", "camera, button"],
  ["iPhone with a round button, in Safari", reported("ios", [375, 667], true, [375, 553], [667, 325]), "camera, button, strip top, strip bottom", "camera, button, strip top"],
  ["iPad", reported("ios", [820, 1180], false, [820, 1180, 24, 0, 20, 0], [1180, 820, 24, 0, 20, 0]), "camera, bar", "camera, bar"],
  ["iPad in Safari", reported("ios", [820, 1180], true, [820, 1106, 0, 0, 20, 0], [1180, 746, 0, 0, 20, 0]), "camera, bar, strip top", "camera, bar, strip top"],
  ["iPad with a round button", reported("ios", [810, 1080], false, [810, 1080, 20, 0, 0, 0], [1080, 810, 20, 0, 0, 0]), "camera, button", "camera, button"],
  ["Android phone in the app", reported("android", [412, 915], false, [412, 915, 32, 0, 0, 0], [915, 412, 0, 0, 0, 32]), "hole top", "hole left"],
  ["Android phone in the app, turned to the right", reported("android", [412, 915], false, null, [915, 412, 0, 32, 0, 0]), "hole top", "hole right"],
  ["Android phone in the app, the camera in the rim", reported("android", [360, 640], false, [360, 640], [640, 360]), "camera", "camera"],
  ["Android phone in a browser", reported("android", [412, 915], true, [412, 785], [883, 256]), "hole top, bar, strip top, strip bottom", "hole left, bar, strip top, strip bottom, strip left"],
  ["Android tablet in the app", reported("android", [800, 1280], false, null, [1280, 800]), "camera", "camera"],
  ["Android tablet in a browser", reported("android", [800, 1280], true, [800, 1176], [1280, 696]), "camera, bar, strip top, strip bottom", "camera, bar, strip top, strip bottom"],
  ["foldable phone, open", reported("android", [701, 841], false, [701, 841, 30, 0, 0, 0], [841, 701, 0, 0, 0, 30]), "hole top, hinge", "hole left, hinge"],
  ["not said what it is", reported(undefined, [393, 852], false, [393, 852, 59, 0, 34, 0], null), "camera", "camera"],
  ["not said what it is, in a browser", reported(undefined, [800, 1280], true, null, [1280, 700]), "camera, strip top, strip bottom", "camera, strip top, strip bottom"],
];
const partsOf = (g: BezelGeometry) => [g.cutout && `${g.cutout.shape} ${g.cutout.edge}`, g.camera && "camera", g.home && "button", g.hinge.length > 0 && "hinge", g.bar && "bar",
  ...g.strips.map((strip) => `strip ${strip.edge}`)].filter(Boolean).join(", ");

describe("the frame of a connected device", () => {
  it.each(kinds)("%s: drawn as it is, the page exactly as reported", (_name, size, upright, turned) => {
    for (const orientation of ["portrait", "landscape"] as const) {
      const g = bezelGeometry(size, orientation), landscape = orientation === "landscape", said = landscape ? size.screen!.landscape : size.screen!.portrait;
      expect(partsOf(g), orientation).toBe(landscape ? turned : upright);
      if (said) {
        expect([g.screen.width, g.screen.height]).toEqual([said.w, said.h]);
        expect(g.insets).toEqual({ top: said.top, right: said.right, bottom: said.bottom, left: said.left });
      }
      // The whole screen has the proportions of the device's, however little of it the page has.
      const whole = { x: g.screen.x - g.around.left, y: g.screen.y - g.around.top, width: g.screen.width + g.around.left + g.around.right, height: g.screen.height + g.around.top + g.around.bottom };
      const [long, short] = landscape ? [whole.width, whole.height] : [whole.height, whole.width];
      expect(long / short).toBeCloseTo(size.screen!.h / size.screen!.w, 1);
      expect(short / g.unit).toBeCloseTo(size.screen!.w, -.5);
      const drawing = { x: 0, y: 0, width: g.width, height: g.height };
      expect(inside(whole, g.body)).toBe(true);
      expect(inside(g.body, drawing)).toBe(true);
      expect(g.width > g.height).toBe(landscape);
      for (const part of [g.camera, g.home]) if (part) { expect(inside(part, g.body)).toBe(true); expect(overlaps(part, whole)).toBe(false); }
      for (const end of g.hinge) { expect(inside(end, g.body)).toBe(true); expect(overlaps(end, whole)).toBe(false); }
      for (const button of g.buttons) expect(inside(button, drawing) && !inside(button, g.body)).toBe(true);
      // On the screen, and never over what the page may use.
      const onScreen = { x: -g.around.left, y: -g.around.top, width: whole.width, height: whole.height };
      for (const part of [g.cutout, g.bar, ...g.strips]) if (part) { expect(inside(part, onScreen)).toBe(true); expect(overlaps(part, content(g))).toBe(false); }
      for (const strip of g.strips) expect(overlaps(strip, { x: 0, y: 0, width: g.screen.width, height: g.screen.height })).toBe(false);
      // The address stands in one of a browser's bars.
      expect(g.strips.filter((strip) => strip.field)).toHaveLength(g.strips.length ? 1 : 0);
    }
  });

  it("the notch grows out of the edge, narrower and less deep than what is kept free", () => {
    const size = kinds.find(([name]) => name === "iPhone with a notch")![1];
    const upright = bezelGeometry(size, "portrait").cutout!, turned = bezelGeometry(size, "landscape").cutout!;
    expect([upright.y, centreX(upright)]).toEqual([0, 195]);
    expect(upright.height).toBeLessThan(47);
    expect(upright.width).toBeLessThan(200);
    expect([turned.x, centreY(turned), turned.width, turned.height]).toEqual([0, 195, upright.height, upright.width]);
  });

  it("a round button: below the upright screen, at the right once turned, and square corners", () => {
    const size = kinds.find(([name]) => name === "iPhone with a round button")![1];
    const upright = bezelGeometry(size, "portrait"), turned = bezelGeometry(size, "landscape");
    expect(centreX(upright.home!)).toBe(upright.width / 2);
    expect(upright.home!.y).toBeGreaterThan(upright.screen.y + upright.screen.height);
    expect(upright.camera!.y).toBeLessThan(upright.screen.y);
    expect(centreY(turned.home!)).toBe(turned.height / 2);
    expect(turned.home!.x).toBeGreaterThan(turned.screen.x + turned.screen.width);
    expect(upright.screenRadius).toBeLessThan(5);
  });

  it("turns to the side the device keeps free, with its buttons", () => {
    const g = bezelGeometry(kinds.find(([name]) => name.includes("to the right"))![1], "landscape");
    expect(g.cutout!.x).toBeGreaterThan(g.screen.width - 32);
    expect(centreY(g.cutout!)).toBe(g.screen.height / 2);
    expect(new Set(g.buttons.map((b) => b.edge))).toEqual(new Set(["bottom"]));
    for (const b of g.buttons) expect(b.y + b.height).toBeGreaterThan(g.body.y + g.body.height);
  });

  it("the hinge of a phone folded open ends in the middle of the shorter edges", () => {
    const size = kinds.find(([name]) => name.startsWith("foldable"))![1], upright = bezelGeometry(size, "portrait"), turned = bezelGeometry(size, "landscape");
    expect(upright.hinge.map(centreX)).toEqual([upright.width / 2, upright.width / 2]);
    expect(turned.hinge.map(centreY)).toEqual([turned.height / 2, turned.height / 2]);
    // Its camera sits above the right half, turned to the left in the upper one.
    expect(centreX(upright.cutout!)).toBeCloseTo(701 * .75, 5);
    expect(centreY(turned.cutout!)).toBeCloseTo(701 * .25, 5);
  });

  it("a page laid out for a computer: a phone as always, all of it in the page's larger px", () => {
    const wide = bezelGeometry(kinds.find(([name]) => name.includes("desktop"))![1], "portrait"), usual = bezelGeometry(kinds[1][1], "portrait");
    expect(wide.unit).toBeCloseTo(980 / 393, 5);
    for (const part of ["width", "bodyRadius", "screenRadius", "band"] as const) expect(wide[part] / wide.unit, part).toBeCloseTo(usual[part], 5);
    expect(wide.height / wide.unit).toBeCloseTo(usual.height, 0);
    expect(wide.cutout!.width / wide.unit).toBeCloseTo(126, 5);
  });
});
