// Own layouts of phones and tablets (customLayout.ts), without React: the first own arrangement copies what the device shows
// with new ids, new widgets of the PC are offered once, and the raster an own layout was made in stays with it. Arranging
// itself: layout/, the window: studio/store.test.tsx. Layouts, pages and names are invented.
import { describe, expect, it } from "vitest";
import { phoneMinSize } from "../deviceLayouts";
import { defaultProfile, newWidget, validateProfile } from "../profile";
import type { DeviceLayout, Page, Profile, Widget } from "../types";
import { copyPages, customizedPages, keepOwnRasters, makeCustom, newPanelWidgets, standardWidgetIds, withSeen } from "./customLayout";

const widget = (id: string, kind: Widget["kind"], x: number, y: number, w?: number, h?: number): Widget => {
  const made = newWidget(kind, x, y);
  return { ...made, id, w: w ?? made.w, h: h ?? made.h };
};
const custom = (pages: Page[], over: Partial<DeviceLayout> = {}): DeviceLayout =>
  ({ id: "dl-custom", name: "Testgerät", form: "phone", mode: "custom", hidden: [], pages, seenPanelWidgets: ["w-clock", "w-weather"], ...over });

/** Start: one page with a clock (0,0 4×3) and the weather (4,0 4×3); the device layout "dl-custom" has its own page. */
function profileWith(layouts: DeviceLayout[] = [custom([{ id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 0, 0, 4, 3), widget("own-timer", "timer", 4, 0, 4, 3)] }])]): Profile {
  const p = defaultProfile();
  p.layouts.standard = [{ id: "page-start", name: "Start", widgets: [widget("w-clock", "clock", 0, 0, 4, 3), widget("w-weather", "weather", 4, 0, 4, 3)] }];
  p.deviceLayouts = layouts;
  return validateProfile(p);
}

describe("own device layouts", () => {
  it("customize copies with new ids", () => {
    const profile = profileWith([{ id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: ["w-weather"] }]);
    const pages = customizedPages(profile, profile.deviceLayouts![0]);
    // What the automatic layout shows (the hidden weather left out), with ids of its own.
    expect(pages.map((page) => page.widgets.map((w) => w.kind))).toEqual([["clock"]]);
    expect(pages[0].id).not.toBe("page-start");
    expect(pages[0].widgets[0].id).not.toBe("w-clock");
    // The page fits a phone as it is: the card keeps its place …
    expect(pages[0].widgets[0]).toMatchObject({ x: 0, y: 0, w: 4, h: 3 });
    // … and a card a phone shows larger (deviceLayouts.ts phoneMinSize) is copied as it is shown there. A page the PC
    // leaves mostly empty stays that way: one small card does not become a poster.
    const small = structuredClone(profile);
    small.layouts.standard[0].widgets = [widget("w-notes", "notes", 0, 0, 2, 2)];
    expect(phoneMinSize("notes", "phone", false, false).w).toBeGreaterThan(2);
    expect(customizedPages(small, small.deviceLayouts![0])[0].widgets[0]).toMatchObject({ kind: "notes", x: 0, y: 0, w: 3, h: 2 });
    const layout = structuredClone(profile.deviceLayouts![0]);
    makeCustom(layout, pages, standardWidgetIds(profile), 12);
    expect(layout).toMatchObject({ mode: "custom", pages, seenPanelWidgets: ["w-clock", "w-weather"] });
    // The profile takes it: no id is there twice.
    const next = structuredClone(profile);
    next.deviceLayouts = [layout];
    expect(() => validateProfile(next)).not.toThrow();
    // A copy is a copy: changing it leaves the Start pages alone, and copying twice gives other ids again.
    const again = copyPages(pages);
    expect(again[0].id).not.toBe(pages[0].id);
    expect(again[0].widgets[0].id).not.toBe(pages[0].widgets[0].id);
    again[0].widgets[0].config.title = "Geändert";
    expect(pages[0].widgets[0].config.title).toBeUndefined();
  });

  it("half cells take the fine raster, judged by the raster the device really shows", () => {
    const odd: Page[] = [{ id: "p", name: "P", widgets: [widget("odd", "clock", 1, 0, 3, 3)] }];
    const even: Page[] = [{ id: "p", name: "P", widgets: [widget("even", "clock", 2, 0, 4, 3)] }];
    // Its own coarse raster.
    const own: DeviceLayout = { id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [], columns: 6 };
    makeCustom(own, odd, [], 12);
    expect(own.columns).toBe(12);
    // No columns of its own, the PC's coarse raster (what App draws it in): fine as well.
    const inherited: DeviceLayout = { id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [] };
    makeCustom(inherited, odd, [], 6);
    expect(inherited.columns).toBe(12);
    // Nothing to straighten, or the fine raster anyway: the raster it is shown in now, written into it (finding C1-6: a
    // later change of the PC's raster never moves its own pages into another one).
    const kept: DeviceLayout = { id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [] };
    makeCustom(kept, even, [], 6);
    expect(kept.columns).toBe(6);
    const fine: DeviceLayout = { id: "dl-auto", name: "Handy", form: "phone", mode: "auto", hidden: [] };
    makeCustom(fine, odd, [], 12);
    expect(fine.columns).toBe(12);
  });

  it("the PC's raster switch leaves an own layout in the raster it was made in", () => {
    // Einstellungen → Seiten & Profile → "Raster" writes the raster an own layout was shown in; one that follows the PC
    // goes on following it.
    const before = profileWith([custom([{ id: "own-2", name: "Eigene", widgets: [] }]), { id: "dl-auto", name: "Auto", form: "tablet", mode: "auto", hidden: [] }]);
    keepOwnRasters(before);
    expect(before.deviceLayouts!.map((l) => l.columns)).toEqual([12, undefined]);
  });

  it("offers new widgets of the PC once, in an own layout only", () => {
    const profile = profileWith();
    profile.layouts.standard[0].widgets.push(widget("w-timer", "timer", 8, 0, 4, 3));
    const layout = profile.deviceLayouts![0];
    expect(newPanelWidgets(profile, layout).map((w) => w.id)).toEqual(["w-timer"]);
    // Seen: the list keeps only widgets the Start pages still have, so it cannot grow without end.
    expect(withSeen(profile, ["gone", "w-clock"], ["w-timer"])).toEqual(["w-clock", "w-timer"]);
    expect(newPanelWidgets(profile, { ...layout, seenPanelWidgets: withSeen(profile, layout.seenPanelWidgets, ["w-timer"]) })).toEqual([]);
    // An automatic layout shows them by itself; an own layout that never tracked (made before) offers nothing.
    expect(newPanelWidgets(profile, { ...layout, mode: "auto" })).toEqual([]);
    expect(newPanelWidgets(profile, { ...layout, seenPanelWidgets: undefined })).toEqual([]);
    expect(newPanelWidgets(profile, null)).toEqual([]);
  });

  it("never offers a card that stays on the PC for good", () => {
    const profile = profileWith();
    profile.layouts.standard[0].widgets.push(widget("w-phone", "phone", 0, 3, 5, 2), widget("w-timer", "timer", 8, 0, 4, 3));
    expect(newPanelWidgets(profile, profile.deviceLayouts![0]).map((w) => w.id)).toEqual(["w-timer"]);
  });
});
