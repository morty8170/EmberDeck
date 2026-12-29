// Device layouts (phone and tablet) in the profile: resolution, checks like the panel's pages, import safety.
import { describe, expect, it } from "vitest";
import { actionsOf } from "./actions/actionsOf";
import { allPages, deviceFontScale, fitDevicePages, newDeviceLayout, phoneMinSize, resolveDeviceLayout, storedPages } from "./deviceLayouts";
import { portraitLayout } from "./portrait";
import { markImportedActions } from "./importMarks";
import { defaultProfile, newWidget, repairProfile, validateProfile, widgetCatalog } from "./profile";
import { shareableProfile } from "./profileShare";
import { profileTooLarge } from "./sizeLimits";
import type { DeviceLayout, Page, Profile, Widget } from "./types";

const copy = <T,>(p: T) => JSON.parse(JSON.stringify(p)) as T;
const customLayout = (id: string, pages: Page[]): DeviceLayout => ({ ...newDeviceLayout("phone", `Phone ${id}`), id, mode: "custom", pages });
const page = (id: string, widgetIds: string[]): Page => ({
  id, name: id, widgets: widgetIds.map((w, i) => ({ ...newWidget("clock", 0, i * 3), id: w })),
});

describe("resolving a device layout", () => {
  it("shows the hardware card's settings as saved (its graph on a phone is the drawing's default)", () => {
    const profile = defaultProfile();
    const card = newWidget("sensors");
    const own = customLayout("own", [{ ...page("hw", []), widgets: [card] }]);
    expect(resolveDeviceLayout(profile, own)[0].widgets[0]).toBe(card);
    expect(card.config).toEqual({ showVram: true });
    const hw = profile.layouts.standard[0].widgets.find((w) => w.kind === "sensors")!;
    delete hw.config.display;
    expect(resolveDeviceLayout(profile, newDeviceLayout("phone", "test")).flatMap((p) => p.widgets).find((w) => w.id === hw.id)?.config).toEqual({ showVram: true });
  });
  it("auto layout is start dashboard minus hidden", () => {
    const p = defaultProfile();
    const hidden = p.layouts.standard[0].widgets[0].id;
    const layout = { ...newDeviceLayout("phone", "Phone"), hidden: [hidden] };
    const pages = resolveDeviceLayout(p, layout);
    const ids = pages.flatMap((pg) => pg.widgets.map((w) => w.id));
    expect(ids).not.toContain(hidden);
    const all = p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id));
    // Every other widget, once.
    expect([...ids].sort()).toEqual(all.filter((id) => id !== hidden).sort());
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
    // Exactly as stored, whatever it looks like (older pages: oldStrips.test.ts).
    expect(pages).toBe(own);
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

describe("smallest sizes on a phone or tablet (A3, task 4.4)", () => {
  type Cells = { x: number; y: number; w: number; h: number };
  const overlap = (a: Cells, b: Cells) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const pageOf = (widgets: [Widget["kind"], number, number, number, number][]): Page =>
    ({ id: "pg-auto", name: "Start", widgets: widgets.map(([kind, x, y, w, h], i) => ({ ...newWidget(kind, x, y), id: `w-${i}-${kind}`, w, h })) });

  it("never below the catalogue's minimum, and larger where a phone needs it", () => {
    for (const kind of Object.keys(widgetCatalog) as Widget["kind"][]) for (const form of ["phone", "tablet"] as const) for (const portrait of [false, true]) {
      const min = phoneMinSize(kind, form, portrait, false);
      expect(min.w).toBeGreaterThanOrEqual(Math.min(portrait ? 6 : 12, widgetCatalog[kind].minW));
      expect(min.h).toBeGreaterThanOrEqual(widgetCatalog[kind].minH);
      expect(min.w).toBeLessThanOrEqual(portrait ? 6 : 12);
      expect(min.h).toBeLessThanOrEqual(portrait ? 12 : 6);
      // The fine raster counts in half cells.
      expect(phoneMinSize(kind, form, portrait, true)).toEqual({ w: min.w * 2, h: min.h * 2 });
    }
    // A phone turned in a browser has the flattest rows: some kinds need more of them than on a panel (measured).
    expect(phoneMinSize("agents", "phone", false, false).h).toBeGreaterThan(widgetCatalog.agents.minH);
    // A tablet mostly does with the catalogue's minimum.
    expect(phoneMinSize("discord", "tablet", false, false)).toEqual({ w: widgetCatalog.discord.minW, h: widgetCatalog.discord.minH });
  });

  /** Every card lies on both sides of its page, whole, on nothing else and at least at its smallest size there. */
  function expectWhole(pages: Page[], form: "phone" | "tablet") {
    for (const pg of pages) {
      const upright = portraitLayout(pg.widgets);
      const port = pg.widgets.map((w) => upright.get(w.id)!), land = pg.widgets;
      pg.widgets.forEach((w, i) => {
        const min = phoneMinSize(w.kind, form, false, false);
        expect([w.kind, land[i].w >= min.w && land[i].h >= min.h, land[i].x + land[i].w <= 12 && land[i].y + land[i].h <= 6]).toEqual([w.kind, true, true]);
        expect([w.kind, port[i].w >= min.w && port[i].h >= min.h, port[i].x + port[i].w <= 6 && port[i].y + port[i].h <= 12]).toEqual([w.kind, true, true]);
        expect(land.slice(i + 1).some((other) => overlap(land[i], other))).toBe(false);
        expect(port.slice(i + 1).some((other) => overlap(port[i], other))).toBe(false);
      });
    }
  }
  const cells = (places: readonly { w: number; h: number }[]) => places.reduce((sum, p) => sum + p.w * p.h, 0);

  it("a page of the PC stays one page on a phone and a tablet, every card at least at its smallest size", () => {
    const p = defaultProfile();
    // Small cards that are fine on a panel; a phone turned in a browser needs most of them larger.
    p.layouts.standard = [pageOf([["clock", 0, 0, 3, 2], ["weather", 3, 0, 3, 2], ["sensors", 6, 0, 6, 2], ["media", 0, 2, 4, 2], ["volume", 4, 2, 2, 2],
      ["shortcuts", 6, 2, 6, 2], ["network", 0, 4, 4, 2], ["storage", 4, 4, 4, 2], ["discord", 8, 4, 4, 2]])];
    const before = copy(p.layouts.standard);
    for (const form of ["phone", "tablet"] as const) {
      const pages = resolveDeviceLayout(p, newDeviceLayout(form, "Device"));
      expect(pages).toHaveLength(1);
      expect(pages[0].widgets.map((w) => w.id)).toEqual(before[0].widgets.map((w) => w.id));
      expectWhole(pages, form);
      // Arranged anew it has no holes, turned and upright.
      expect(cells(pages[0].widgets)).toBe(72);
      expect(cells([...portraitLayout(pages[0].widgets).values()])).toBe(72);
    }
    // The panel's page is never changed.
    expect(p.layouts.standard).toEqual(before);
  });

  it("a page whose cards are large enough stays turned exactly as on the PC, upright it is arranged from that", () => {
    const calm = pageOf([["clock", 0, 0, 6, 3], ["weather", 6, 0, 6, 3], ["media", 0, 3, 12, 3]]);
    const [out] = fitDevicePages([calm], "tablet");
    expect(out.widgets.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([[0, 0, 6, 3], [6, 0, 6, 3], [0, 3, 12, 3]]);
    expect(cells(out.widgets.map((w) => w.portrait!))).toBe(72);
    expectWhole([out], "tablet");
    // Places of its own for upright screens (a PC used that way) stay, all of them.
    const own = { ...calm, widgets: calm.widgets.map((w, i) => ({ ...w, portrait: { x: 0, y: i * 4, w: 6, h: 3 } })) };
    expect(fitDevicePages([own], "tablet")).toEqual([own]);
  });

  it("only what cannot share a page becomes two, about equally full", () => {
    const pc = dense(1);
    const pages = fitDevicePages([pc], "phone");
    // Eighteen cards of 3 × 2 cells: twelve at most on a page.
    expect(pages.map((pg) => pg.widgets.length)).toEqual([9, 9]);
    expect(pages.map((pg) => pg.name)).toEqual(["Seite 1", "Seite 1 (2)"]);
    expect(pages.flatMap((pg) => pg.widgets.map((w) => w.id)).sort()).toEqual(pc.widgets.map((w) => w.id).sort());
    expectWhole(pages, "phone");
  });

  it("a second look at the same page shows the widgets as they are now", () => {
    // The places are remembered (a device gets the whole profile again at every change), names and settings are not.
    const pc = dense(1), first = fitDevicePages([pc], "phone");
    const later: Page = { ...copy(pc), id: "pg-later", name: "Später", widgets: copy(pc).widgets.map((w, i) => ({ ...w, id: `later-${i}`, config: { title: `Nr. ${i}` } })) };
    const again = fitDevicePages([later], "phone");
    expect(again.map((pg) => pg.name)).toEqual(["Später", "Später (2)"]);
    expect(again.flatMap((pg) => pg.widgets.map((w) => w.config.title)).sort()).toEqual(later.widgets.map((w) => w.config.title).sort());
    expect(again.map((pg) => pg.widgets.map(({ x, y, w, h, portrait }) => [x, y, w, h, portrait]))).toEqual(first.map((pg) => pg.widgets.map(({ x, y, w, h, portrait }) => [x, y, w, h, portrait])));
  });

  it("a fine page is arranged in its own cells", () => {
    const fine: Page = { ...pageOf([["clock", 0, 0, 3, 3], ["sensors", 3, 0, 21, 5], ["media", 0, 5, 24, 7]]), fine: true };
    const [out] = fitDevicePages([fine], "phone");
    for (const w of out.widgets) {
      const min = phoneMinSize(w.kind, "phone", false, true);
      expect([w.kind, w.w >= min.w && w.h >= min.h, w.portrait!.w >= min.w && w.portrait!.h >= min.h]).toEqual([w.kind, true, true]);
    }
    expect(cells(out.widgets)).toBe(288);
    expect(cells(out.widgets.map((w) => w.portrait!))).toBe(288);
  });

  /** A full PC page of 18 small cards (2 × 2) that a phone shows at 3 × 2: two pages there. */
  const dense = (n: number): Page => {
    const pg = pageOf(Array.from({ length: 18 }, (_, i) => [i % 2 ? "notes" : "checklist", (i % 6) * 2, Math.floor(i / 6) * 2, 2, 2]));
    return { ...pg, id: `pg-${n}`, name: `Seite ${n}`, widgets: pg.widgets.map((w) => ({ ...w, id: `${w.id}-${n}` })) };
  };

  it("autoLayoutNeverExceedsTwelvePagesSoTheCopyStaysValid", () => {
    // Seven dense PC pages on a phone (review M-1): split at the phone minimums they needed far more than twelve pages,
    // and "Anpassen" copied that into an own layout the profile check refuses (or cuts, losing widgets).
    const p = defaultProfile();
    p.layouts.standard = Array.from({ length: 7 }, (_, n) => dense(n));
    expect(() => validateProfile(p)).not.toThrow();
    const layout = newDeviceLayout("phone", "Handy");
    // Split at the phone minimums alone it would need more than twelve pages.
    expect(p.layouts.standard.map((pg) => fitDevicePages([pg], "phone").length).reduce((a, b) => a + b)).toBeGreaterThan(12);
    const pages = resolveDeviceLayout(p, layout);
    expect(pages.length).toBeLessThanOrEqual(12);
    // Every widget once – none lost.
    expect(pages.flatMap((pg) => pg.widgets.map((w) => w.id)).sort()).toEqual(p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id)).sort());
    // The copy of "Anpassen" is an own layout the profile check takes.
    const own = { ...layout, id: "lay-own", mode: "custom" as const, pages: copy(pages).map((pg, i) => ({ ...pg, id: `own-${i}`, widgets: pg.widgets.map((w) => ({ ...w, id: `own-${w.id}` })) })) };
    expect(() => validateProfile({ ...p, deviceLayouts: [own] })).not.toThrow();
  });

  it("overTwelvePagesAPageThatFitsKeepsItsSizes", () => {
    // Beyond twelve pages only the pages that would be split are shown as on the PC; one that fits stays as it is.
    const p = defaultProfile();
    const calm = { ...pageOf([["clock", 0, 0, 6, 6], ["media", 6, 0, 6, 6]]), id: "pg-calm", name: "Ruhig" };
    p.layouts.standard = [calm, ...Array.from({ length: 7 }, (_, n) => dense(n))];
    expect(fitDevicePages([calm], "phone")).toHaveLength(1);
    expect(p.layouts.standard.map((pg) => fitDevicePages([pg], "phone").length).reduce((a, b) => a + b)).toBeGreaterThan(12);
    const pages = resolveDeviceLayout(p, newDeviceLayout("phone", "Handy"));
    expect(pages.length).toBeLessThanOrEqual(12);
    expect(pages.flatMap((pg) => pg.widgets.map((w) => w.id)).sort()).toEqual(p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id)).sort());
    // Shown exactly as with few pages: turned at its own places, upright one above the other.
    expect(pages[0]).toEqual(fitDevicePages([calm], "phone")[0]);
    expect(pages[0].widgets.map(({ kind, x, y, w, h, portrait }) => [kind, [x, y, w, h], portrait])).toEqual([
      ["clock", [0, 0, 6, 6], { x: 0, y: 0, w: 6, h: 4 }], ["media", [6, 0, 6, 6], { x: 0, y: 4, w: 6, h: 8 }]]);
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
    expect(a.config.longPress).toMatchObject({ confirm: true, imported: true });
    expect(b.config.longPress).toMatchObject({ confirm: true, imported: true });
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
  it("both reach the pages a layout still holds while it shows the Start dashboard", () => {
    // No such page is shown, but the check of a profile keeps it, and so does a file.
    const p = defaultProfile(), rest = page("own-1", ["own-w1", "own-w2"]), light = { kind: "ha", entity: "switch.example" } as const, [built, notes] = rest.widgets;
    Object.assign(built, { kind: "custom", config: { longPress: { ...light }, custom: { layout: "row", blocks: [{ id: "b", type: "button", action: { ...light } }] } } });
    Object.assign(notes, { kind: "notes", config: { notes: [{ id: "n", title: "Privat", text: "SECRETNOTE" }] } });
    p.deviceLayouts = [{ ...newDeviceLayout("phone", "P"), pages: [rest] }];
    const kept = repairProfile(copy(p));
    expect([kept.repairs, kept.profile.deviceLayouts![0].mode, kept.profile.deviceLayouts![0].pages]).toEqual([[], "auto", [rest]]);
    expect(allPages(p).some((one) => one.id === "own-1")).toBe(false);
    expect(storedPages(p).map((one) => one.id)).toEqual([...allPages(p).map((one) => one.id), "own-1"]);
    expect(actionsOf(p)).toHaveLength(2);
    const { config } = markImportedActions(copy(p)).deviceLayouts![0].pages![0].widgets[0];
    expect([config.longPress, config.custom!.blocks[0].action]).toEqual([{ ...light, confirm: true, imported: true }, { ...light, confirm: true, imported: true }]);
    const shared = shareableProfile(p);
    expect(JSON.stringify(shared)).not.toMatch(/SECRETNOTE|switch\.example/);
    expect(shared.deviceLayouts![0].pages![0].widgets.map((w) => w.id)).toEqual(["own-w1", "own-w2"]);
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
