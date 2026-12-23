import { describe, expect, it } from "vitest";
import { newWidget, overlaps, validateProfile, defaultProfile } from "./profile";
import { PORTRAIT_COLUMNS, PORTRAIT_ROWS, portraitLayout, resolveOrientation, withPortrait } from "./portrait";
import { presets, presetPages, allCapabilities } from "./onboarding/presets";
import type { Widget, WidgetKind } from "./types";

const widget = (id: string, kind: WidgetKind, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind, x, y), id, w, h });

describe("portrait raster", () => {
  it("follows the window shape unless an orientation is chosen", () => {
    expect(resolveOrientation(undefined, 1280, 720)).toBe("landscape");
    expect(resolveOrientation("auto", 720, 1280)).toBe("portrait");
    expect(resolveOrientation("auto", 1000, 1020)).toBe("landscape"); // almost square stays landscape
    expect(resolveOrientation("portrait", 1280, 720)).toBe("portrait");
    expect(resolveOrientation("landscape", 720, 1280)).toBe("landscape");
  });

  it("arranges a landscape page in reading order without overlaps and inside 6 × 12", () => {
    const page = [widget("media", "media", 6, 0, 6, 3), widget("clock", "clock", 0, 0, 3, 3), widget("weather", "weather", 3, 0, 3, 3),
      widget("sensors", "sensors", 0, 3, 6, 3), widget("controls", "controls", 6, 3, 3, 3), widget("shortcuts", "shortcuts", 9, 3, 3, 3)];
    const places = portraitLayout(page);
    expect(places.size).toBe(page.length);
    const list = [...places.values()];
    for (const p of list) expect(p.x + p.w <= PORTRAIT_COLUMNS && p.y + p.h <= PORTRAIT_ROWS).toBe(true);
    for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    // Top row first: clock and weather side by side, the wide media card below them at full width.
    expect(places.get("clock")).toEqual({ x: 0, y: 0, w: 3, h: 3 });
    expect(places.get("weather")).toEqual({ x: 3, y: 0, w: 3, h: 3 });
    expect(places.get("media")).toEqual({ x: 0, y: 3, w: 6, h: 3 });
  });

  it("keeps stored portrait places and never changes the landscape layout", () => {
    const page = [{ ...widget("a", "clock", 0, 0, 3, 3), portrait: { x: 0, y: 9, w: 6, h: 3 } }, widget("b", "media", 3, 0, 6, 3)];
    const places = portraitLayout(page);
    expect(places.get("a")).toEqual({ x: 0, y: 9, w: 6, h: 3 });
    expect(places.get("b")).toEqual({ x: 0, y: 0, w: 6, h: 3 });
    const stored = withPortrait(page, places);
    expect(stored.map((w) => [w.x, w.y, w.w, w.h])).toEqual(page.map((w) => [w.x, w.y, w.w, w.h]));
    expect(stored[1].portrait).toEqual({ x: 0, y: 0, w: 6, h: 3 });
  });

  it("drops broken portrait places when a profile is loaded", () => {
    const profile = defaultProfile();
    const first = profile.layouts.standard[0].widgets[0];
    first.portrait = { x: 4, y: 11, w: 6, h: 6 };
    expect(validateProfile(profile).layouts.standard[0].widgets[0].portrait).toBeUndefined();
    expect(() => validateProfile({ ...profile, settings: { ...profile.settings, orientation: "diagonal" } })).toThrow();
  });

  it("gives AI Development and Home switches enough rows in portrait at their standard size", () => {
    const page = [widget("ai", "agents", 0, 0, 4, 3), widget("home", "homecontrols", 4, 0, 4, 3), widget("clock", "clock", 8, 0, 4, 3)];
    const places = portraitLayout(page);
    expect(places.get("ai")!.h).toBe(4);
    expect(places.get("home")!.h).toBe(4);
    expect(places.get("clock")!.h).toBe(3);
  });

  it("puts cards nobody arranged where 0.34 did, although some may be made lower since then", () => {
    // Worked out by 0.34.0. With the lower smallest sizes of the AI card and others these pages came out arranged anew.
    const page = [widget("plan", "powerplan", 0, 0, 4, 2), widget("ai", "agents", 4, 0, 4, 4), widget("photo", "photos", 8, 0, 4, 4), widget("ai2", "agents", 0, 2, 4, 4)];
    expect(Object.fromEntries(portraitLayout(page))).toEqual({
      plan: { x: 0, y: 0, w: 2, h: 2 }, ai: { x: 2, y: 0, w: 4, h: 4 }, photo: { x: 0, y: 2, w: 2, h: 4 }, ai2: { x: 2, y: 4, w: 4, h: 4 },
    });
    // One card had no place; it must not take the one of a card that had.
    const full = [{ ...widget("list", "checklist", 0, 0, 2, 2), portrait: { x: 0, y: 0, w: 2, h: 2 } }, widget("ai", "agents", 2, 0, 6, 3),
      { ...widget("akku", "batteries", 8, 0, 4, 2), portrait: { x: 2, y: 0, w: 2, h: 2 } }, widget("ai2", "agents", 8, 2, 4, 3), widget("ai3", "agents", 0, 3, 4, 3), widget("home", "homecontrols", 4, 3, 3, 3)];
    const places = portraitLayout(full);
    expect(places.get("home")).toEqual({ x: 0, y: 10, w: 3, h: 2 });
    expect(places.has("ai3")).toBe(false);
    // In a gap only the lower size fits into, a card that had no place gets one.
    const gap = [{ ...widget("clock", "clock", 0, 0, 6, 6), portrait: { x: 0, y: 0, w: 6, h: 11 } }, widget("akku", "batteries", 6, 0, 3, 2)];
    expect(portraitLayout(gap).get("akku")).toEqual({ x: 0, y: 11, w: 3, h: 1 });
  });

  it("fits every page of every template in portrait", () => {
    for (const preset of presets)
      for (const page of presetPages(preset, allCapabilities()))
        expect([preset.id, portraitLayout(page.widgets).size]).toEqual([preset.id, page.widgets.length]);
  });
});
