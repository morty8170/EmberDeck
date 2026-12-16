// Device layouts (phone and tablet) in the profile: resolution, checks like the panel's pages, import safety.
import { describe, expect, it } from "vitest";
import { allPages, deviceFontScale, fitDevicePages, newDeviceLayout, phoneMinSize, resolveDeviceLayout } from "./deviceLayouts";
import { portraitLayout } from "./portrait";
import { defaultProfile, markImportedActions, newWidget, repairProfile, validateProfile, widgetCatalog } from "./profile";
import { shareableProfile } from "./profileShare";
import { profileTooLarge } from "./sizeLimits";
import type { DeviceLayout, Page, Profile, Widget } from "./types";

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
    // Every other widget, once (a phone may fill a page with a later widget first: fitDevicePages).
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
    expect(phoneMinSize("game", "phone", false, false).h).toBeGreaterThan(widgetCatalog.game.minH);
    expect(phoneMinSize("agents", "phone", false, false).h).toBeGreaterThan(widgetCatalog.agents.minH);
    // A tablet mostly does with the catalogue's minimum.
    expect(phoneMinSize("discord", "tablet", false, false)).toEqual({ w: widgetCatalog.discord.minW, h: widgetCatalog.discord.minH });
  });

  it("autoLayoutRespectsPhoneMinimum", () => {
    const p = defaultProfile();
    // The PC's page: small cards that are fine on a panel, too small on a phone turned in a browser.
    p.layouts.standard = [pageOf([["clock", 0, 0, 2, 2], ["discord", 2, 0, 3, 2], ["media", 5, 0, 4, 2], ["weather", 9, 0, 3, 2],
      ["sensors", 0, 2, 6, 2], ["micmute", 6, 2, 2, 2], ["volume", 8, 2, 2, 2], ["network", 10, 2, 2, 2], ["timer", 0, 4, 4, 2], ["notes", 4, 4, 4, 2], ["power", 8, 4, 4, 2]])];
    const panelBefore = copy(p.layouts.standard);
    for (const form of ["phone", "tablet"] as const) {
      const pages = resolveDeviceLayout(p, newDeviceLayout(form, "Device"));
      const widgets = pages.flatMap((pg) => pg.widgets);
      // Every widget is still there – on a later page when it no longer fits – and none twice.
      expect(widgets.map((w) => w.id).sort()).toEqual(p.layouts.standard[0].widgets.map((w) => w.id).sort());
      for (const page of pages) {
        // Upright: a stored place where portrait.ts would not do, else portrait.ts's own (it shows every widget).
        const upright = portraitLayout(page.widgets);
        for (const w of page.widgets) {
          const land = phoneMinSize(w.kind, form, false, false), port = phoneMinSize(w.kind, form, true, false);
          expect([w.kind, w.w >= land.w && w.h >= land.h, w.x + w.w <= 12 && w.y + w.h <= 6]).toEqual([w.kind, true, true]);
          // Upright too: at least the smallest size there, inside the 6 × 12 raster.
          const place = w.portrait ?? upright.get(w.id);
          expect(place).toBeDefined();
          expect([w.kind, place!.w >= port.w && place!.h >= port.h, place!.x + place!.w <= 6 && place!.y + place!.h <= 12]).toEqual([w.kind, true, true]);
        }
        const land = page.widgets, port = page.widgets.map((w) => w.portrait ?? upright.get(w.id)!);
        expect(land.some((a, i) => land.slice(i + 1).some((b) => overlap(a, b)))).toBe(false);
        expect(port.some((a, i) => port.slice(i + 1).some((b) => overlap(a, b)))).toBe(false);
      }
      if (form === "phone") expect(pages.length).toBeGreaterThan(1);
    }
    // The panel's page is never changed, and a page that already fits stays as it is (one page, same places).
    expect(p.layouts.standard).toEqual(panelBefore);
    p.layouts.standard = [pageOf([["clock", 0, 0, 6, 3], ["weather", 6, 0, 6, 3], ["media", 0, 3, 12, 3]])];
    const calm = resolveDeviceLayout(p, newDeviceLayout("tablet", "Tablet"));
    expect(calm).toHaveLength(1);
    expect(calm[0].widgets.map(({ x, y, w, h }) => [x, y, w, h])).toEqual([[0, 0, 6, 3], [6, 0, 6, 3], [0, 3, 12, 3]]);
  });

  it("autoLayoutFillsAPageBeforeStartingTheNext", () => {
    // The default phone layout in the device centre (integration review): clock, weather and volume on page 1 and the
    // lower half empty, because the next widget in reading order (a wide card such as the audio devices, the whole width of a phone turned)
    // no longer fitted. The widgets after it fill the page first; the large one waits for the next page.
    const pc = pageOf([["clock", 0, 0, 3, 2], ["weather", 3, 0, 3, 2], ["audiodevices", 6, 0, 6, 2], ["volume", 0, 2, 2, 2], ["notes", 2, 2, 3, 2], ["timer", 5, 2, 2, 2]]);
    const pages = fitDevicePages([pc], "phone");
    const kinds = pages.map((pg) => pg.widgets.map((w) => w.kind).sort());
    expect(kinds[0]).toEqual(expect.arrayContaining(["clock", "weather", "volume"]));
    // Something after the hardware card joined page 1 instead of starting page 2 behind it.
    expect(kinds[0].some((k) => k === "notes" || k === "timer")).toBe(true);
    expect(kinds.flat().sort()).toEqual(pc.widgets.map((w) => w.kind).sort());
    expectNoHalfEmptyPage(pages);
  });

  /** Every page fits both ways, nothing overlaps, and no page is left half empty: no free cell directly above a card (the
   * cards are pulled up first) and none below the cards of a column (they grow down), upright (6 × 12) and turned (12 × 6). */
  function expectNoHalfEmptyPage(pages: Page[]) {
    for (const pg of pages) {
      const port = pg.widgets.map((w) => w.portrait!), land = pg.widgets;
      for (const [form, places, cols, rows] of [["upright", port, 6, 12], ["turned", land, 12, 6]] as const) {
        expect(places.some((a, i) => places.slice(i + 1).some((b) => overlap(a, b)))).toBe(false);
        const free = (x: number, y: number) => !places.some((p) => p.x <= x && x < p.x + p.w && p.y <= y && y < p.y + p.h);
        const above = places.flatMap((p) => Array.from({ length: p.w }, (_, i) => p.x + i).filter((x) => p.y > 0 && free(x, p.y - 1)).map((x) => `${x},${p.y - 1}`));
        expect([pg.name, form, above]).toEqual([pg.name, form, []]);
        for (let x = 0; x < cols; x++) {
          const covering = places.filter((p) => p.x <= x && x < p.x + p.w);
          if (covering.length) expect([pg.name, form, x, Math.max(...covering.map((p) => p.y + p.h))]).toEqual([pg.name, form, x, rows]);
        }
      }
    }
  }

  it("autoLayoutLeavesNoFollowPageHalfEmpty", () => {
    // The Start dashboard of a new profile on a phone turned (review W-1): the hardware card (12 × 3 turned) went to page 2
    // at its PC row 3, rows 0–2 stayed empty, and growing down could not reach them. The cards are pulled up first.
    const p = defaultProfile();
    const pages = resolveDeviceLayout(p, newDeviceLayout("phone", "Handy"));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap((pg) => pg.widgets.map((w) => w.id)).sort()).toEqual(p.layouts.standard[0].widgets.map((w) => w.id).sort());
    expectNoHalfEmptyPage(pages);
    // A card below one that moved to a later page does not keep its row with free cells above it either (page 1).
    const pc = pageOf([["agents", 0, 0, 6, 3], ["clock", 6, 0, 6, 3], ["notes", 0, 3, 6, 3], ["volume", 6, 3, 6, 3]]);
    expectNoHalfEmptyPage(fitDevicePages([pc], "phone"));
  });

  it("autoLayoutNeverExceedsTwelvePagesSoTheCopyStaysValid", () => {
    // Seven dense PC pages on a phone (review M-1): split at the phone minimums they needed far more than twelve pages,
    // and "Anpassen" copied that into an own layout the profile check refuses (or cuts, losing widgets).
    const p = defaultProfile();
    const dense = (n: number) => ({ ...pageOf([["sensors", 0, 0, 6, 3], ["news", 6, 0, 6, 3], ["audiodevices", 0, 3, 6, 3], ["agents", 6, 3, 6, 3]]),
      id: `pg-${n}`, name: `Seite ${n}` });
    p.layouts.standard = Array.from({ length: 7 }, (_, n) => {
      const pg = dense(n);
      return { ...pg, widgets: pg.widgets.map((w) => ({ ...w, id: `${w.id}-${n}` })) };
    });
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
    // Beyond twelve pages every PC page was laid out again at the smallest sizes, also one that fits a single page as it
    // is: it saved nothing and only got narrower (review K-1). Only a page that needs fewer pages that way takes them.
    const p = defaultProfile();
    const dense = (n: number) => ({ ...pageOf([["sensors", 0, 0, 6, 3], ["news", 6, 0, 6, 3], ["audiodevices", 0, 3, 6, 3], ["agents", 6, 3, 6, 3]]),
      id: `pg-${n}`, name: `Seite ${n}` });
    const calm = { ...pageOf([["clock", 0, 0, 6, 6], ["media", 6, 0, 6, 6]]), id: "pg-calm", name: "Ruhig" };
    p.layouts.standard = [calm, ...Array.from({ length: 7 }, (_, n) => {
      const pg = dense(n);
      return { ...pg, widgets: pg.widgets.map((w) => ({ ...w, id: `${w.id}-${n}` })) };
    })];
    expect(fitDevicePages([calm], "phone")).toHaveLength(1);
    const pages = resolveDeviceLayout(p, newDeviceLayout("phone", "Handy"));
    expect(pages.length).toBeLessThanOrEqual(12);
    expect(pages.flatMap((pg) => pg.widgets.map((w) => w.id)).sort()).toEqual(p.layouts.standard.flatMap((pg) => pg.widgets.map((w) => w.id)).sort());
    // Shown exactly as with few pages: its own places turned, portrait.ts's upright (nothing stored).
    expect(pages[0]).toEqual(fitDevicePages([calm], "phone")[0]);
    expect(pages[0].widgets.map(({ kind, x, y, w, h, portrait }) => [kind, x, y, w, h, portrait])).toEqual([["clock", 0, 0, 6, 6, undefined], ["media", 6, 0, 6, 6, undefined]]);
  });

  it("fittingPageKeepsPortraitTsPositions", () => {
    // A page that fits a phone upright as portrait.ts arranges it keeps that arrangement: no stored upright places
    // (review minor 7) – they would freeze it against later changes of portrait.ts.
    const fitting = pageOf([["clock", 0, 0, 6, 4], ["weather", 6, 0, 6, 4], ["media", 0, 4, 12, 2]]);
    const [out] = fitDevicePages([fitting], "tablet");
    expect(out.widgets.some((w) => w.portrait)).toBe(false);
    expect([...portraitLayout(out.widgets)]).toEqual([...portraitLayout(fitting.widgets)]);
    // A widget's own stored upright place stays.
    const own = { ...fitting, widgets: fitting.widgets.map((w, i) => i === 0 ? { ...w, portrait: { x: 0, y: 0, w: 6, h: 4 } } : w) };
    expect(fitDevicePages([own], "tablet")[0].widgets[0].portrait).toEqual({ x: 0, y: 0, w: 6, h: 4 });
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
