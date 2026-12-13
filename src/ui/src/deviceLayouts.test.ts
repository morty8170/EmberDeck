// Device layouts (phone and tablet) in the profile: resolution, checks like the panel's pages, import safety.
import { describe, expect, it } from "vitest";
import { allPages, deviceFontScale, newDeviceLayout, resolveDeviceLayout } from "./deviceLayouts";
import { defaultProfile, markImportedActions, newWidget, repairProfile, validateProfile } from "./profile";
import { shareableProfile } from "./profileShare";
import { profileTooLarge } from "./sizeLimits";
import type { DeviceLayout, Page, Profile } from "./types";

const copy = <T,>(p: T) => JSON.parse(JSON.stringify(p)) as T;
const customLayout = (id: string, pages: Page[]): DeviceLayout => ({ ...newDeviceLayout("phone", `Phone ${id}`), id, mode: "custom", pages });
const page = (id: string, widgetIds: string[]): Page => ({
  id, name: id, widgets: widgetIds.map((w, i) => ({ ...newWidget("clock", 0, i * 3), id: w })),
});

describe("resolving a device layout", () => {
  it("auto layout is start dashboard minus hidden", () => {
    const p = defaultProfile();
    const hidden = p.layouts.standard[0].widgets[0].id;
    const layout = { ...newDeviceLayout("phone", "Phone"), hidden: [hidden] };
    const pages = resolveDeviceLayout(p, layout);
    const ids = pages.flatMap((pg) => pg.widgets.map((w) => w.id));
    expect(ids).not.toContain(hidden);
    const all = p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id));
    expect(ids).toEqual(all.filter((id) => id !== hidden));
    // the profile itself is not changed by the resolution
    expect(p.layouts.standard[0].widgets.some((w) => w.id === hidden)).toBe(true);
  });
  it("new panel widget appears in auto layout", () => {
    const p = defaultProfile();
    const layout = newDeviceLayout("tablet", "Tablet");
    const added = newWidget("timer", 0, 5);
    p.layouts.standard[0].widgets.push(added);
    expect(resolveDeviceLayout(p, layout).flatMap((pg) => pg.widgets).some((w) => w.id === added.id)).toBe(true);
  });
  it("custom layout keeps own pages", () => {
    const p = defaultProfile();
    const own = [page("own-1", ["own-w1"]), page("own-2", ["own-w2"])];
    const pages = resolveDeviceLayout(p, customLayout("c1", own));
    expect(pages.map((pg) => pg.id)).toEqual(["own-1", "own-2"]);
  });
  it("an auto layout whose widgets are all hidden still has one page", () => {
    const p = defaultProfile();
    const hidden = p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id));
    expect(resolveDeviceLayout(p, { ...newDeviceLayout("phone", "P"), hidden })).toHaveLength(1);
  });
  it("allPages includes custom device pages", () => {
    const p = defaultProfile();
    const base = allPages(p).length;
    p.deviceLayouts = [customLayout("c1", [page("own-1", ["own-w1"])]), newDeviceLayout("tablet", "T")];
    const all = allPages(p);
    expect(all).toHaveLength(base + 1);
    expect(all.some((pg) => pg.id === "own-1")).toBe(true);
  });
});

describe("new layouts", () => {
  it("start automatic with the standards per form", () => {
    const phone = newDeviceLayout("phone", "Phone"), tablet = newDeviceLayout("tablet", "Tablet");
    expect(phone).toMatchObject({ form: "phone", mode: "auto", hidden: [], fontScale: 0.9, autoViews: true });
    expect(tablet.fontScale).toBe(1);
    expect(phone.id).not.toBe(tablet.id);
  });
  it("a copy gets new ids for its own pages and widgets", () => {
    const source = customLayout("c1", [page("own-1", ["own-w1"])]);
    const made = newDeviceLayout("phone", "Copy", source);
    expect(made.name).toBe("Copy");
    expect(made.id).not.toBe("c1");
    expect(made.pages![0].id).not.toBe("own-1");
    expect(made.pages![0].widgets[0].id).not.toBe("own-w1");
    expect(source.pages![0].id).toBe("own-1");
  });
  it("font scale is the layout's own, kept between 0.7 and 1.4", () => {
    const v = { width: 390, height: 844 };
    expect(deviceFontScale(newDeviceLayout("phone", "P"), v)).toBe(0.9);
    expect(deviceFontScale({ ...newDeviceLayout("tablet", "T"), fontScale: 1.2 }, v)).toBe(1.2);
    expect(deviceFontScale({ ...newDeviceLayout("tablet", "T"), fontScale: 3 }, v)).toBe(1.4);
    expect(deviceFontScale({ ...newDeviceLayout("tablet", "T"), fontScale: 0.1 }, v)).toBe(0.7);
  });
});

describe("checking device layouts", () => {
  it("a valid profile with layouts passes the strict check", () => {
    const p = defaultProfile();
    p.deviceLayouts = [newDeviceLayout("phone", "P"), customLayout("c1", [page("own-1", ["own-w1"])])];
    expect(() => validateProfile(copy(p))).not.toThrow();
    expect(validateProfile(copy(p)).deviceLayouts).toHaveLength(2);
  });
  it("invalid device layout is dropped and reported", () => {
    const p = defaultProfile();
    p.deviceLayouts = [newDeviceLayout("phone", "Good"), { ...newDeviceLayout("phone", "Bad"), form: "watch" as never }];
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.deviceLayouts).toHaveLength(1);
    expect(profile.deviceLayouts![0].name).toBe("Good");
    expect(repairs).toContain("deviceLayout");
  });
  it("an invalid widget inside a device page is dropped like on the panel", () => {
    const p = defaultProfile();
    const own = page("own-1", ["own-w1", "own-w2"]);
    (own.widgets[1] as { kind: string }).kind = "hologram";
    p.deviceLayouts = [customLayout("c1", [own])];
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.deviceLayouts![0].pages![0].widgets.map((w) => w.id)).toEqual(["own-w1"]);
    expect(repairs).toContain("widget:hologram");
  });
  it("ids unique across panel and device layouts", () => {
    const p = defaultProfile();
    const panelWidget = p.layouts.standard[0].widgets[0].id;
    const panelPage = p.layouts.standard[0].id;
    p.deviceLayouts = [customLayout("c1", [page(panelPage, [panelWidget])])];
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile } = repairProfile(copy(p));
    const ids = allPages(profile).flatMap((pg) => [pg.id, ...pg.widgets.map((w) => w.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(profile.deviceLayouts![0].pages![0].widgets).toHaveLength(1);
  });
  it("two device layouts with the same id: the second is renamed on load, refused on save", () => {
    const p = defaultProfile();
    p.deviceLayouts = [{ ...newDeviceLayout("phone", "A"), id: "same" }, { ...newDeviceLayout("phone", "B"), id: "same" }];
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile } = repairProfile(copy(p));
    expect(new Set(profile.deviceLayouts!.map((l) => l.id)).size).toBe(2);
  });
  it("more than 8 layouts refused", () => {
    const p = defaultProfile();
    p.deviceLayouts = Array.from({ length: 9 }, (_, i) => newDeviceLayout("phone", `P${i}`));
    expect(() => validateProfile(copy(p))).toThrow();
    const { profile, repairs } = repairProfile(copy(p));
    expect(profile.deviceLayouts).toHaveLength(8);
    expect(repairs).toContain("deviceLayouts");
  });
  it("more than 12 pages or an empty custom layout are refused", () => {
    const many = Array.from({ length: 13 }, (_, i) => page(`pg-${i}`, [`w-${i}`]));
    const p = defaultProfile();
    p.deviceLayouts = [customLayout("c1", many)];
    expect(() => validateProfile(copy(p))).toThrow();
    expect(repairProfile(copy(p)).profile.deviceLayouts![0].pages).toHaveLength(12);
    p.deviceLayouts = [customLayout("c2", [])];
    expect(() => validateProfile(copy(p))).toThrow();
    expect(repairProfile(copy(p)).profile.deviceLayouts![0].pages!.length).toBeGreaterThanOrEqual(1);
  });
  it("broken optional values fall back to their defaults on load", () => {
    const p = defaultProfile();
    p.deviceLayouts = [{ ...newDeviceLayout("phone", "P"), fontScale: 9, columns: 5 as never, startPage: -2, hidden: [1 as never] }];
    expect(() => validateProfile(copy(p))).toThrow();
    const layout = repairProfile(copy(p)).profile.deviceLayouts![0];
    expect(layout.fontScale).toBeUndefined();
    expect(layout.columns).toBeUndefined();
    expect(layout.startPage).toBeUndefined();
    expect(layout.hidden).toEqual([]);
  });
});

describe("import safety and sharing", () => {
  it("imported device layout actions are marked", () => {
    const p = defaultProfile();
    const own = page("own-1", ["own-w1", "own-w2"]);
    own.widgets[0].config.longPress = { kind: "ha", entity: "switch.example" };
    own.widgets[1].config.longPress = { kind: "url", url: "https://example.com/x" };
    p.deviceLayouts = [customLayout("c1", [own])];
    const marked = markImportedActions(copy(p));
    const [a, b] = marked.deviceLayouts![0].pages![0].widgets;
    expect(a.config.longPress).toMatchObject({ confirm: true });
    expect(b.config.longPress).toMatchObject({ confirm: true });
  });
  it("share export keeps layouts and cleans their widgets like the panel's", () => {
    const p = defaultProfile();
    const own = page("own-1", ["own-w1"]);
    own.widgets[0].config.longPress = { kind: "url", url: "https://example.com/admin?key=SECRETKEY" };
    own.widgets[0].config.haEntities = ["switch.example"];
    p.deviceLayouts = [customLayout("c1", [own]), newDeviceLayout("tablet", "T")];
    const shared = shareableProfile(p);
    expect(shared.deviceLayouts).toHaveLength(2);
    const w = shared.deviceLayouts![0].pages![0].widgets[0];
    expect(w.config.longPress).toEqual({ kind: "url", url: "https://example.com/admin" });
    expect(w.config.haEntities).toBeUndefined();
    expect(JSON.stringify(shared)).not.toContain("SECRETKEY");
  });
});

describe("compatibility and size", () => {
  it("downgrade keeps deviceLayouts untouched", () => {
    const p = defaultProfile();
    p.deviceLayouts = [newDeviceLayout("phone", "P"), customLayout("c1", [page("own-1", ["own-w1"])])];
    const { profile, repairs } = repairProfile(copy(p));
    expect(repairs).toEqual([]);
    expect(profile.deviceLayouts).toEqual(p.deviceLayouts);
  });
  it("a profile without layouts stays without", () => {
    expect(validateProfile(copy(defaultProfile())).deviceLayouts).toBeUndefined();
  });
  it("profile with layouts stays under 2 MB limit check", () => {
    const p: Profile = defaultProfile();
    p.deviceLayouts = Array.from({ length: 8 }, (_, i) => ({ ...newDeviceLayout("phone", `P${i}`), mode: "custom" as const, pages: copy(p.layouts.standard).map((pg) => ({ ...pg, id: `pg-${i}-${pg.id}`, widgets: pg.widgets.map((w) => ({ ...w, id: `w-${i}-${w.id}` })) })) }));
    expect(profileTooLarge(p)).toBe(false);
    expect(() => validateProfile(copy(p))).not.toThrow();
  });
});
