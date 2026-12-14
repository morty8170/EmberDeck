// The generic device frames around the live preview (ruling R34): which look a size gets, where the drawn parts sit in
// portrait and turned to landscape, that the screen stays exactly the device's viewport, and the safe area the page gets
// so that nothing drawn covers its content.
import { describe, expect, it } from "vitest";
import { bezelGeometry, bezelLook, type BezelGeometry, type Rect } from "./bezel";
import { deviceSizes, fromDevice, type DeviceSizeId } from "./deviceSizes";

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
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
