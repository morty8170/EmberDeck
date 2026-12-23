// The fine raster (0.30.0, wish from the community: "Increase grid size (24)"), since 0.35 everybody's: the update puts every
// page there once and a new profile starts there. The promise to the people who already arranged their dashboards: nothing
// moves on screen (every value doubled). A coarser raster can be chosen again; then the places are halved.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render } from "./test/dom";
import { WidgetGrid } from "./Grid";
import { coarseUnit, fineUnit, toCoarsePage, toFinePage, unitOf } from "./gridUnit";
import { addToPage, largestFree, minCells, pagesForColumns, placeWidget, rasterSize } from "./layoutEdit";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, minSize, newWidget, overlaps, profileSchema, uid, validateProfile, widgetCatalog } from "./profile";
import { portraitLayout } from "./portrait";
import { applyPreset, allCapabilities, presets } from "./onboarding/presets";
import { makeCustom } from "./devices/customLayout";
import { fitDevicePages, newDeviceLayout } from "./deviceLayouts";
import { boxesOf } from "./devices/layout/follow";
import { restoreWidened, widenedPages } from "./devices/widened";
import { everyPageFine } from "./finePages";
import { firstRunProfile } from "./onboarding/state";
import { setupResult } from "./onboarding/setupRemote";
import { freePlaces, random, randomProfile } from "./test/randomLayouts";
import type { Page, Profile, Widget, WidgetKind } from "./types";

const at = (kind: WidgetKind, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), x, y, w, h });
const page = (widgets: Widget[], fine?: true): Page => ({ id: uid(), name: "P", widgets, ...(fine ? { fine } : {}) });
const noOverlap = (widgets: Widget[]) => widgets.every((a, i) => widgets.slice(i + 1).every((b) => !overlaps(a, b)));

beforeEach(() => fakeDeck.reset());
afterEach(() => cleanup());

describe("an update puts every page into the fine raster, and nothing moves", () => {
  const copy = (p: Profile) => JSON.parse(JSON.stringify(p)) as Profile;
  /** Where every card is on a side, as shares of the screen. */
  const onScreen = (pages: Page[], side: "landscape" | "portrait") => pages.map((page) => {
    const unit = unitOf(page), [cols, rows] = side === "landscape" ? [unit.cols, unit.rows] : [unit.portraitCols, unit.portraitRows];
    return Object.fromEntries(boxesOf(page, side).map((b) => [b.id, [b.x / cols, b.y / rows, b.w / cols, b.h / rows]]));
  });
  const existing: [string, Profile][] = [
    ["the default profile", defaultProfile()],
    ...presets.map((preset): [string, Profile] => [`preset ${preset.id}`, applyPreset(defaultProfile(), preset, allCapabilities(), "replace")]),
    ["the 6-column raster", (() => { const p = defaultProfile(); p.settings.columns = 6; return p; })()],
    ["portrait places", (() => { const p = defaultProfile(); p.layouts.standard[0].widgets.forEach((w, i) => { w.portrait = { x: 0, y: i * 2, w: 6, h: 2 }; }); return p; })()],
  ];
  it.each(existing)("%s looks the same in both orientations, and nothing is reported as repaired", (_, profile) => {
    const loaded = loadSavedProfile(copy(profile));
    expect(loaded.settings.columns).toBe(24);
    expect(loaded.layouts.standard.every((p) => p.fine)).toBe(true);
    for (const side of ["landscape", "portrait"] as const) expect(onScreen(loaded.layouts.standard, side)).toEqual(onScreen(profile.layouts.standard, side));
    expect(loadRepairedProfile(copy(profile))).toEqual({ profile: loaded, repairs: [] });
    expect(() => validateProfile(copy(loaded))).not.toThrow();
  });

  it("random own pages of phones and tablets look the same too, in every raster of before", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const old = randomProfile(seed), next = copy(old), [before] = old.deviceLayouts!;
      everyPageFine(next);
      const [layout] = next.deviceLayouts!;
      expect([next.settings.columns, layout.columns, layout.pages!.every((p) => p.fine)], `seed ${seed}`).toEqual([24, 24, true]);
      expect(onScreen(layout.pages!, "landscape"), `seed ${seed}`).toEqual(onScreen(before.pages!, "landscape"));
      expect(onScreen(layout.pages!, "portrait"), `seed ${seed}`).toEqual(onScreen(before.pages!, "portrait"));
      expect(() => validateProfile(copy(next)), `seed ${seed}`).not.toThrow();
    }
  });

  it("crowded pages nobody arranged upright come out at the same places there", () => {
    const kinds = Object.keys(widgetCatalog) as WidgetKind[];
    let without = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const next = random(seed), widgets: Widget[] = [];
      for (let i = 0, count = 4 + next(26); i < count; i++) {
        const kind = kinds[next(kinds.length)], min = minSize(kind), [free] = freePlaces(widgets, Math.min(12, min.w + next(3)), Math.min(6, min.h + next(2)), 12, 6);
        if (free) widgets.push({ ...newWidget(kind), id: `w${i}`, ...free });
      }
      const crowded = page(widgets);
      expect(onScreen([toFinePage(crowded)], "portrait"), `seed ${seed}`).toEqual(onScreen([crowded], "portrait"));
      if (portraitLayout(widgets).size < widgets.length) without++;
    }
    // Among them pages with more cards than there is room for upright.
    expect(without).toBeGreaterThan(0);
  });

  it("a phone or tablet that follows the PC shows the same pages", () => {
    for (const [name, profile] of existing) for (const form of ["phone", "tablet"] as const) {
      const before = fitDevicePages(profile.layouts.standard, form), after = fitDevicePages(loadSavedProfile(copy(profile)).layouts.standard, form);
      for (const side of ["landscape", "portrait"] as const) expect(onScreen(after, side), `${name}, ${form}`).toEqual(onScreen(before, side));
    }
  });

  it("what the update enlarged on a device can still be put back", () => {
    const old = defaultProfile(), cards: [WidgetKind, number, number][] = [["batteries", 0, 3], ["storage", 2, 2], ["oled", 4, 2]];
    old.settings.schema = 9;
    old.deviceLayouts = [{ ...newDeviceLayout("phone", "Handy"), mode: "custom", columns: 12, pages: [page(cards.map(([kind, x, h], i) => ({ ...at(kind, x, 0, 2, h), portrait: { x: 0, y: i * 4, w: 6, h: 4 } })))] }];
    const [layout] = loadSavedProfile(copy(old)).deviceLayouts!;
    expect(widenedPages(layout)).toHaveLength(1);
    restoreWidened(layout);
    expect(onScreen(layout.pages!, "landscape")).toEqual(onScreen(old.deviceLayouts[0].pages!, "landscape"));
  });

  it("happens once: the raster chosen afterwards stays", () => {
    const chosen = loadSavedProfile(defaultProfile());
    chosen.layouts.standard = (pagesForColumns(chosen.layouts.standard, 12) as { pages: Page[] }).pages;
    chosen.settings.columns = 12;
    const again = loadSavedProfile(copy(chosen));
    expect(again.settings.columns).toBe(12);
    expect(again.layouts.standard).toEqual(chosen.layouts.standard);
  });

  it("a new profile starts there, and so does a template on a device", () => {
    const fresh = firstRunProfile("de");
    expect([fresh.settings.columns, fresh.layouts.standard.every((p) => p.fine)]).toEqual([24, true]);
    expect(() => validateProfile(copy(fresh))).not.toThrow();
    const { profile } = setupResult(fresh, presets[0], allCapabilities(), { step: "device", path: "remote", devicePreset: "minimal" }, { name: "Demo", form: "phone", layoutId: null });
    const [layout] = profile.deviceLayouts!;
    expect([layout.mode, layout.columns, layout.pages!.every((p) => p.fine)]).toEqual(["custom", 24, true]);
    expect(() => validateProfile(copy(profile))).not.toThrow();
  });
});

describe("converting pages", () => {
  const coarse = page([at("clock", 0, 0, 4, 3), at("media", 4, 0, 5, 3), { ...at("sensors", 0, 3, 6, 3), portrait: { x: 0, y: 6, w: 6, h: 3 } }]);

  it("doubles every place into the fine raster and halves it back exactly", () => {
    const fine = toFinePage(coarse);
    expect(fine.fine).toBe(true);
    expect(fine.widgets.map((w) => [w.x, w.y, w.w, w.h])).toEqual([[0, 0, 8, 6], [8, 0, 10, 6], [0, 6, 12, 6]]);
    expect(fine.widgets[2].portrait).toEqual({ x: 0, y: 12, w: 12, h: 6 });
    expect(toCoarsePage(fine)).toEqual(coarse);
  });

  it("does not halve a page with a widget on a half cell", () => {
    const fine = toFinePage(coarse);
    fine.widgets[0] = { ...fine.widgets[0], h: 3 };
    expect(toCoarsePage(fine)).toBeNull();
  });

  it("goes 12 → 24 → 12 without any change", () => {
    const into = pagesForColumns([coarse], 24);
    expect("pages" in into).toBe(true);
    const back = pagesForColumns((into as { pages: Page[] }).pages, 12);
    expect((back as { pages: Page[] }).pages).toEqual([coarse]);
  });

  it("names the widgets on half cells when going back, and fits them on request", () => {
    const fine = page([at("clock", 0, 0, 8, 3), at("sensors", 8, 0, 12, 3), at("network", 0, 3, 7, 4)], true);
    const asked = pagesForColumns([fine], 12);
    expect("odd" in asked && asked.odd.map((w) => w.kind)).toEqual(["clock", "sensors", "network"]);
    const fitted = pagesForColumns([fine], 12, true) as { pages: Page[] };
    const result = fitted.pages[0];
    expect(result.fine).toBeUndefined();
    expect(noOverlap(result.widgets)).toBe(true);
    const p = defaultProfile(); p.layouts.standard = fitted.pages;
    expect(() => validateProfile(p)).not.toThrow();
  });
});

describe("the profile check", () => {
  const profileWith = (pages: Page[], columns: 6 | 12 | 24) => { const p = defaultProfile(); p.layouts.standard = pages; p.settings.columns = columns; return p; };

  it("checks a fine page against 24 × 12 and its smaller heights", () => {
    expect(() => validateProfile(profileWith([page([at("clock", 0, 0, 6, 3), at("sensors", 6, 0, 18, 3), at("media", 0, 3, 24, 9)], true)], 24))).not.toThrow();
    // A height below the fine minimum (the AI Center still needs a status and action row), past the edge.
    expect(() => validateProfile(profileWith([page([at("agents", 0, 0, 8, 2)], true)], 24))).toThrow();
    expect(() => validateProfile(profileWith([page([at("clock", 20, 0, 6, 3)], true)], 24))).toThrow();
    // The same places on a coarse page are out of its raster.
    expect(() => validateProfile(profileWith([page([at("media", 0, 3, 24, 9)])], 12))).toThrow();
  });

  it("allows half the height only for the cards that stay readable", () => {
    expect(minSize("clock", fineUnit)).toEqual({ w: 4, h: 3 });
    expect(minSize("sensors", fineUnit)).toEqual({ w: 6, h: 3 });
    expect(minSize("network", fineUnit)).toEqual({ w: 4, h: 3 });
    expect(minSize("agents", fineUnit)).toEqual({ w: 8, h: 3 });
    expect(minSize("batteries", coarseUnit)).toEqual({ w: 2, h: 1 });
    expect(minSize("batteries", fineUnit)).toEqual({ w: 4, h: 2 });
    // Lower only down to three fine rows (one and a half coarse ones), never narrower than the coarse minimum on screen.
    for (const kind of Object.keys(widgetCatalog) as WidgetKind[]) {
      expect(minSize(kind, fineUnit).h).toBeGreaterThanOrEqual(Math.min(3, widgetCatalog[kind].minH * 2));
      expect(minSize(kind, fineUnit).w).toBe(widgetCatalog[kind].minW * 2);
    }
  });

  it("keeps the raster setting and the Start pages together", () => {
    // A coarse page in the 24-column raster (e.g. a page added by an older code path) becomes fine, nothing moves.
    const mixed = loadSavedProfile(profileWith([page([at("clock", 0, 0, 4, 3)], true), page([at("clock", 0, 0, 4, 3)])], 24));
    expect(mixed.layouts.standard.every((p) => p.fine)).toBe(true);
    expect(mixed.layouts.standard[1].widgets[0]).toMatchObject({ w: 8, h: 6 });
    // A fine page in a coarse setting (an import) switches the raster to 24 columns.
    expect(loadSavedProfile(profileWith([page([at("clock", 0, 0, 6, 3)], true)], 12)).settings.columns).toBe(24);
  });

  it("drops a broken fine mark and pulls the places back into 12 × 6 on load", () => {
    const broken = profileWith([{ ...page([at("clock", 0, 0, 8, 6)]), fine: "yes" as never }], 12);
    broken.settings.schema = profileSchema;
    const { profile, repairs } = loadRepairedProfile(broken);
    expect(profile.layouts.standard[0].fine).toBeUndefined();
    expect(repairs.length).toBeGreaterThan(0);
    expect(() => validateProfile(profile)).not.toThrow();
  });

  it("puts a template into the 24-column raster doubled", () => {
    const p = defaultProfile(); p.layouts.standard = [toFinePage(p.layouts.standard[0])]; p.settings.columns = 24;
    const next = applyPreset(p, presets[0], allCapabilities(), "add");
    expect(next.layouts.standard.every((pg) => pg.fine)).toBe(true);
    expect(() => validateProfile(next)).not.toThrow();
  });
});

describe("editing in the fine raster", () => {
  const fine = { portrait: false, columns: 24 as const };

  it("shows 24 × 12 cells and portrait 12 × 24", () => {
    expect(rasterSize(fine)).toEqual({ cols: 24, rows: 12, scale: 1 });
    expect(rasterSize({ portrait: true, columns: 24 })).toEqual({ cols: 12, rows: 24, scale: 1 });
    expect(rasterSize({ portrait: false, columns: 6 })).toEqual({ cols: 6, rows: 6, scale: 2 });
  });

  it("lets the clock go down to three rows, and adds new widgets at their size on screen", () => {
    const widgets = [at("clock", 0, 0, 8, 6)];
    expect(minCells(widgets[0], fine)).toEqual({ w: 4, h: 3 });
    expect("widgets" in placeWidget(widgets, widgets[0].id, { x: 0, y: 0, w: 8, h: 3 }, fine)).toBe(true);
    const added = addToPage(widgets, newWidget("network", 0, 0, fineUnit), fine)!;
    expect(added.at(-1)).toMatchObject({ w: 8, h: 4 });
    expect(largestFree([], fine)).toEqual({ w: 24, h: 12 });
  });

  it("arranges a fine page in portrait inside 12 × 24", () => {
    const widgets = [at("clock", 0, 0, 8, 6), at("media", 8, 0, 16, 6), at("sensors", 0, 6, 12, 6)];
    const shown = portraitLayout(widgets, fineUnit);
    expect(shown.size).toBe(3);
    for (const place of shown.values()) { expect(place.x + place.w).toBeLessThanOrEqual(12); expect(place.y + place.h).toBeLessThanOrEqual(24); }
  });

  it("draws a fine page in 24 columns whatever the setting, a coarse page as before", async () => {
    const draw = async (pg: Page, columns: 6 | 12 | 24) => {
      const host = await render(<WidgetGrid page={pg} editing={false} gap={12} columns={columns} onLayout={vi.fn()} onConfigure={vi.fn()} onOpenWidget={vi.fn()} />);
      const item = host.querySelector(".grid-stack-item")!;
      const attrs = [...["gs-x", "gs-y", "gs-w", "gs-h"].map((a) => Number(item.getAttribute(a))), host.querySelector(".grid-stack")!.getAttribute("data-raster")];
      cleanup();
      return attrs;
    };
    expect(await draw(page([at("clock", 2, 1, 8, 3)], true), 12)).toEqual([2, 1, 8, 3, "24x12"]);
    expect(await draw(page([at("clock", 2, 1, 4, 3)]), 12)).toEqual([2, 1, 4, 3, "12x6"]);
    expect(await draw(page([at("clock", 2, 1, 4, 3)]), 6)).toEqual([1, 1, 2, 3, "6x6"]);
    expect(unitOf(page([], true))).toBe(fineUnit);
  });
});

describe("phone and tablet layouts", () => {
  it("keep the fine raster when made from fine Start pages, and the coarse one when made from coarse ones", () => {
    const layout = newDeviceLayout("phone", "Handy");
    makeCustom(layout, [page([at("clock", 0, 0, 8, 6)], true)], [], 24);
    expect(layout.columns).toBe(24);
    const coarse = newDeviceLayout("tablet", "Tablet");
    makeCustom(coarse, [page([at("clock", 0, 0, 4, 3)])], [], 24);
    expect(coarse.columns).toBe(12);
  });
});
