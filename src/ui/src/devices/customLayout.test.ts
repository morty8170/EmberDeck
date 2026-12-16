// Own layouts of phones and tablets (customLayout.ts), without React: "Anpassen" copies what the device shows with new
// ids, new widgets of the PC are offered once, another layout's pages are copied, and what the preview frame sends is
// taken only when it moves or resizes the widgets that are there, inside the raster. The editing in the device centre:
// deviceEditor.test.tsx. Layouts, pages and names are invented.
import { describe, expect, it } from "vitest";
import { phoneMinSize } from "../deviceLayouts";
import { defaultProfile, newWidget, validateProfile } from "../profile";
import type { DeviceLayout, Page, Profile, Widget } from "../types";
import { addPanelWidget, checkFrameLayout, copyPages, customizedPages, keepOwnRasters, makeCustom, newPanelWidgets, standardWidgetIds, withSeen } from "./customLayout";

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
    // As the phone shows it: at least the clock's smallest size there (deviceLayouts.ts phoneMinSize); alone on a page the
    // fitting changed it fills the page (no page left half empty, review W-1).
    expect(phoneMinSize("clock", "phone", false, false).h).toBeGreaterThan(3);
    expect(pages[0].widgets[0]).toMatchObject({ x: 0, y: 0, w: 12, h: 6 });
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

  it("an own layout stays editable after the PC's raster changed to 6 columns", () => {
    // Finding C1-6: made in the fine raster, then the PC switched to the coarse one: every move was refused.
    const fine: DeviceLayout = { id: "dl-custom", name: "Testgerät", form: "phone", mode: "auto", hidden: [] };
    makeCustom(fine, [{ id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 1, 0, 3, 3), widget("own-timer", "timer", 4, 0, 4, 3)] }], [], 12);
    const profile = profileWith([fine]);
    profile.settings.columns = 6;
    const pages = structuredClone(profile.deviceLayouts![0].pages!);
    pages[0].widgets[1] = { ...pages[0].widgets[1], x: 5 };
    expect(checkFrameLayout(profile, "dl-custom", pages)).not.toBeNull();
    // An own layout from before (no columns kept) with a card on a half cell: the others still move; only what is moved
    // or resized follows the coarse raster.
    const legacy = profileWith([custom([{ id: "own-1", name: "Eigene", widgets: [widget("own-clock", "clock", 1, 0, 3, 3), widget("own-timer", "timer", 4, 0, 4, 3)] }])]);
    legacy.settings.columns = 6;
    const other = structuredClone(legacy.deviceLayouts![0].pages!);
    other[0].widgets[1] = { ...other[0].widgets[1], x: 6 };
    expect(checkFrameLayout(legacy, "dl-custom", other)).not.toBeNull();
    const odd = structuredClone(legacy.deviceLayouts![0].pages!);
    odd[0].widgets[1] = { ...odd[0].widgets[1], x: 5 };
    expect(checkFrameLayout(legacy, "dl-custom", odd)).toBeNull();
    // The PC's raster switch (Einstellungen → Seiten & Profile → "Raster") writes the raster an own layout was shown in.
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

  it("adds a widget of the PC as a copy where it fits", () => {
    const profile = profileWith();
    const pages = profile.deviceLayouts![0].pages!;
    const timer = widget("w-timer", "timer", 8, 0, 4, 3);
    const raster = { portrait: false, columns: 12 as const };
    const added = addPanelWidget(pages, timer, raster, 0)!;
    expect(added.page).toBe(0);
    const copy = added.pages[0].widgets.at(-1)!;
    expect(copy.kind).toBe("timer");
    expect(copy.id).not.toBe("w-timer");
    expect(pages[0].widgets).toHaveLength(2);
    // A full page: onto a new page.
    const full: Page[] = [{ id: "full", name: "Voll", widgets: [widget("big", "clock", 0, 0, 12, 6)] }];
    const elsewhere = addPanelWidget(full, timer, raster, 0)!;
    expect(elsewhere.page).toBe(1);
    expect(elsewhere.pages[1].widgets.map((w) => w.kind)).toEqual(["timer"]);
    // Twelve full pages: no room.
    expect(addPanelWidget(Array.from({ length: 12 }, (_, i) => ({ ...full[0], id: `full-${i}`, widgets: [{ ...full[0].widgets[0], id: `big-${i}` }] })), timer, raster, 0)).toBeNull();
  });
});

describe("what the preview frame sends", () => {
  const moved = (profile: Profile, change: (pages: Page[]) => void) => { const pages = structuredClone(profile.deviceLayouts![0].pages!); change(pages); return pages; };

  it("takes moving and resizing of the widgets that are there", () => {
    const profile = profileWith();
    const pages = moved(profile, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 0, y: 3, w: 6, h: 3 }; });
    const taken = checkFrameLayout(profile, "dl-custom", pages)!;
    expect(taken[0].widgets[1]).toMatchObject({ id: "own-timer", x: 0, y: 3, w: 6, h: 3 });
    // A portrait place inside the portrait raster is taken as well.
    const portrait = moved(profile, (p) => { p[0].widgets[0] = { ...p[0].widgets[0], portrait: { x: 0, y: 0, w: 6, h: 4 } }; });
    expect(checkFrameLayout(profile, "dl-custom", portrait)![0].widgets[0].portrait).toEqual({ x: 0, y: 0, w: 6, h: 4 });
  });

  it("invalid change from frame is refused", () => {
    const profile = profileWith([...profileWith().deviceLayouts!, { id: "dl-auto", name: "Auto", form: "tablet", mode: "auto", hidden: [] }]);
    const ok = moved(profile, () => undefined);
    expect(checkFrameLayout(profile, "dl-custom", ok)).not.toBeNull();
    const refused: [string, string, unknown][] = [
      ["another layout", "dl-other", ok],
      ["an automatic layout", "dl-auto", ok],
      ["no pages", "dl-custom", null],
      ["pages that are no list", "dl-custom", { 0: ok[0] }],
      ["a page more", "dl-custom", [...ok, { id: "new", name: "Neu", widgets: [] }]],
      ["a page less", "dl-custom", []],
      ["another page id", "dl-custom", moved(profile, (p) => { p[0].id = "other"; })],
      ["a renamed page", "dl-custom", moved(profile, (p) => { p[0].name = "Anders"; })],
      ["a widget added", "dl-custom", moved(profile, (p) => { p[0].widgets.push(widget("new", "notes", 0, 3, 4, 3)); })],
      ["a widget removed", "dl-custom", moved(profile, (p) => { p[0].widgets.pop(); })],
      ["another kind", "dl-custom", moved(profile, (p) => { p[0].widgets[0] = { ...p[0].widgets[0], kind: "notes" }; })],
      ["a changed configuration", "dl-custom", moved(profile, (p) => { p[0].widgets[0].config = { ...p[0].widgets[0].config, title: "Neu" }; })],
      ["outside the raster", "dl-custom", moved(profile, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 10, w: 4 }; })],
      ["below the raster", "dl-custom", moved(profile, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], y: 5, h: 3 }; })],
      ["half a cell", "dl-custom", moved(profile, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 4.5 }; })],
      ["no number", "dl-custom", moved(profile, (p) => { (p[0].widgets[1] as unknown as Record<string, unknown>).x = "4"; })],
      ["overlapping", "dl-custom", moved(profile, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 2 }; })],
      ["below its smallest size", "dl-custom", moved(profile, (p) => { p[0].widgets[0] = { ...p[0].widgets[0], w: 1, h: 1 }; })],
      ["a portrait place outside", "dl-custom", moved(profile, (p) => { p[0].widgets[0] = { ...p[0].widgets[0], portrait: { x: 4, y: 0, w: 4, h: 4 } }; })],
      ["a broken portrait place", "dl-custom", moved(profile, (p) => { p[0].widgets[0] = { ...p[0].widgets[0], portrait: "top" as unknown as Widget["portrait"] }; })],
    ];
    for (const [what, layoutId, pages] of refused) expect(checkFrameLayout(profile, layoutId, pages), what).toBeNull();
    // The coarse raster has no odd places.
    const coarse = profileWith([{ ...profileWith().deviceLayouts![0], columns: 6 }]);
    expect(checkFrameLayout(coarse, "dl-custom", moved(coarse, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 5 }; }))).toBeNull();
    expect(checkFrameLayout(coarse, "dl-custom", moved(coarse, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 6 }; }))).not.toBeNull();
    // Also when the layout has no columns of its own and the PC's raster is the coarse one (the device draws it so).
    const inherited = profileWith();
    inherited.settings.columns = 6;
    expect(checkFrameLayout(inherited, "dl-custom", moved(inherited, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 5 }; }))).toBeNull();
    expect(checkFrameLayout(inherited, "dl-custom", moved(inherited, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 6 }; }))).not.toBeNull();
    // A layout with the fine raster of its own takes odd places under the PC's coarse one.
    const fine = profileWith([{ ...profileWith().deviceLayouts![0], columns: 12 }]);
    fine.settings.columns = 6;
    expect(checkFrameLayout(fine, "dl-custom", moved(fine, (p) => { p[0].widgets[1] = { ...p[0].widgets[1], x: 5 }; }))).not.toBeNull();
  });
});
