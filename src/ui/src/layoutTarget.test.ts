// Layout targets (layoutTarget.ts): the layout editor writes either to the panel's pages or to the own pages of one
// device layout, never to the other. Pure checks with a small profile store like the deck's (each change on a copy of
// the newest profile, then checked). The editor's components over a device target: layoutTargetEditor.test.tsx.
// Device layouts, pages and names are invented.
import { describe, expect, it, vi } from "vitest";
import { newDeviceLayout } from "./deviceLayouts";
import { discardSession, type Raster } from "./layoutEdit";
import { changePage, deviceTarget, panelTarget, withWidgetConfig, type ProfileUpdate } from "./layoutTarget";
import { defaultProfile, newWidget, validateProfile } from "./profile";
import type { DeviceLayout, Page, Profile } from "./types";

const raster: Raster = { portrait: false, columns: 12 };
const page = (id: string, widgetIds: string[]): Page => ({ id, name: id, widgets: widgetIds.map((w, i) => ({ ...newWidget("clock", 0, i * 3), id: w })) });
const custom = (id: string, pages: Page[]): DeviceLayout => ({ ...newDeviceLayout("phone", "Testgerät"), id, mode: "custom", pages });
const automatic = (id: string): DeviceLayout => ({ ...newDeviceLayout("tablet", "Tablet Test"), id });

/** Start pages as by default, an automatic tablet layout "a1" and a phone layout "c1" with two own pages. */
function profileWithDevices(): Profile {
  const p = defaultProfile();
  p.deviceLayouts = [automatic("a1"), custom("c1", [page("own-1", ["own-w1"]), page("own-2", [])])];
  return validateProfile(p);
}
function store(initial: Profile) {
  let current = initial;
  const update = vi.fn<ProfileUpdate>((change) => { const next = structuredClone(current); change(next); current = validateProfile(next); });
  return { update, get profile() { return current; } };
}

describe("layout targets", () => {
  it("panel target writes layouts.standard like before", () => {
    const s = store(profileWithDevices());
    const before = structuredClone(s.profile);
    const pageId = before.layouts.standard[0].id;
    const widgets = before.layouts.standard[0].widgets.slice(1);
    const target = panelTarget(s.profile, s.update, raster, 8);
    expect(target.pages).toBe(s.profile.layouts.standard);
    expect([target.raster, target.gap, target.label]).toEqual([raster, 8, "Panel"]);
    target.write(changePage(pageId, (pg) => ({ ...pg, widgets })));
    // What the editor wrote before: the new widgets straight into that page of layouts.standard.
    const old = structuredClone(before);
    old.layouts.standard.find((x) => x.id === pageId)!.widgets = widgets;
    expect(s.profile.layouts).toEqual(old.layouts);
    expect(s.profile.deviceLayouts).toEqual(before.deviceLayouts);
  });

  it("panel target of another view writes that view only", () => {
    const s = store(profileWithDevices());
    const before = structuredClone(s.profile);
    const target = panelTarget(s.profile, s.update, raster, 8, "gaming");
    expect(target.pages).toBe(s.profile.layouts.gaming);
    target.write((pages) => [...pages, { id: "g-new", name: "Neu", widgets: [] }]);
    expect(s.profile.layouts.gaming.map((pg) => pg.id)).toEqual([...before.layouts.gaming.map((pg) => pg.id), "g-new"]);
    expect(s.profile.layouts.standard).toEqual(before.layouts.standard);
  });

  it("editing device layout never changes layouts.standard", () => {
    const s = store(profileWithDevices());
    const before = structuredClone(s.profile);
    const portrait: Raster = { portrait: true, columns: 12 };
    const target = deviceTarget(s.profile, s.update, "c1", portrait, 4);
    expect(target.pages).toBe(s.profile.deviceLayouts![1].pages);
    expect([target.raster, target.gap, target.label]).toEqual([portrait, 4, "Testgerät"]);
    const added = { ...newWidget("timer", 0, 3), id: "own-w2" };
    target.write(changePage("own-1", (pg) => ({ ...pg, widgets: [...pg.widgets, added] })));
    target.write((pages) => [...pages, { id: "own-3", name: "Drei", widgets: [] }]);
    const own = s.profile.deviceLayouts![1];
    expect(own.pages!.map((pg) => pg.id)).toEqual(["own-1", "own-2", "own-3"]);
    expect(own.pages![0].widgets.map((w) => w.id)).toEqual(["own-w1", "own-w2"]);
    expect(s.profile.layouts).toEqual(before.layouts);
    expect(s.profile.deviceLayouts![0]).toEqual(before.deviceLayouts![0]);
  });

  it("auto device layout refuses write", () => {
    const s = store(profileWithDevices());
    const before = structuredClone(s.profile);
    const target = deviceTarget(s.profile, s.update, "a1", raster, 8);
    // It shows the Start dashboard (without hidden widgets) …
    expect(target.pages.map((pg) => pg.id)).toEqual(before.layouts.standard.map((pg) => pg.id));
    expect(target.label).toBe("Tablet Test");
    // … but can be edited only after "Anpassen" made it the device's own.
    expect(() => target.write((pages) => pages.slice(1))).toThrow();
    const missing = deviceTarget(s.profile, s.update, "missing", raster, 8);
    expect(missing.pages).toEqual([]);
    expect(() => missing.write((pages) => pages)).toThrow();
    expect(s.update).not.toHaveBeenCalled();
    expect(s.profile).toEqual(before);
  });

  it("a write that arrives after the layout became automatic again changes nothing", () => {
    const s = store(profileWithDevices());
    const target = deviceTarget(s.profile, s.update, "c1", raster, 8);
    s.update((p) => { p.deviceLayouts![1].mode = "auto"; });
    const before = structuredClone(s.profile);
    target.write((pages) => pages.slice(0, 1));
    expect(s.profile).toEqual(before);
  });

  it("a refused write with a note neither throws nor changes anything (the device centre's editor)", async () => {
    const s = store(profileWithDevices());
    const before = structuredClone(s.profile);
    const refused = vi.fn();
    // Automatic or gone: the note at once, no change.
    deviceTarget(s.profile, s.update, "a1", raster, 8, refused).write((pages) => pages.slice(1));
    deviceTarget(s.profile, s.update, "missing", raster, 8, refused).write((pages) => pages);
    expect(refused).toHaveBeenCalledTimes(2);
    expect(s.update).not.toHaveBeenCalled();
    // Custom when the target was made, automatic when the write arrives: dropped, the note once (after the change).
    const late = deviceTarget(s.profile, s.update, "c1", raster, 8, refused);
    s.update((p) => { p.deviceLayouts![1].mode = "auto"; });
    const automatic = structuredClone(s.profile);
    late.write((pages) => pages.slice(0, 1));
    await Promise.resolve();
    expect(refused).toHaveBeenCalledTimes(3);
    expect(s.profile).toEqual(automatic);
    expect(s.profile.layouts).toEqual(before.layouts);
  });

  it("discard restores the target's pages", () => {
    const s = store(profileWithDevices());
    const start = structuredClone(s.profile.deviceLayouts![1].pages!);
    const standard = structuredClone(s.profile.layouts.standard);
    deviceTarget(s.profile, s.update, "c1", raster, 8).write((pages) => pages.slice(0, 1));
    expect(s.profile.deviceLayouts![1].pages).toHaveLength(1);
    discardSession(deviceTarget(s.profile, s.update, "c1", raster, 8), start);
    expect(s.profile.deviceLayouts![1].pages).toEqual(start);
    expect(s.profile.layouts.standard).toEqual(standard);
  });

  it("changes one widget's configuration on a copy of the pages", () => {
    const pages = [page("own-1", ["own-w1", "own-w2"])];
    const next = withWidgetConfig(pages, "own-w2", (config) => { config.title = "Neu"; });
    expect(next[0].widgets.map((w) => w.config.title)).toEqual([undefined, "Neu"]);
    expect(pages[0].widgets[1].config.title).toBeUndefined();
  });
});
