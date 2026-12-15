// The fine raster (0.30.0, wish from the community: "Increase grid size (24)"). The promise to the people who already
// arranged their dashboards: an update changes nothing. Only choosing 24 columns converts the Start pages (every value
// doubled, so nothing moves on screen), and going back halves them again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, render } from "./test/dom";
import { WidgetGrid } from "./Grid";
import { coarseUnit, fineUnit, toCoarsePage, toFinePage, unitOf } from "./gridUnit";
import { addToPage, largestFree, minCells, pagesForColumns, placeWidget, rasterSize } from "./layoutEdit";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, minSize, newWidget, overlaps, uid, validateProfile, widgetCatalog } from "./profile";
import { portraitLayout } from "./portrait";
import { applyPreset, allCapabilities, presets } from "./onboarding/presets";
import { addPanelWidget, makeCustom, sizeIn } from "./devices/customLayout";
import { newDeviceLayout } from "./deviceLayouts";
import type { Page, Profile, Widget, WidgetKind } from "./types";

const places = (pages: Page[]) => pages.map((page) => page.widgets.map((w) => [w.id, w.x, w.y, w.w, w.h, w.portrait ?? null]));
const at = (kind: WidgetKind, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind), x, y, w, h });
const page = (widgets: Widget[], fine?: true): Page => ({ id: uid(), name: "P", widgets, ...(fine ? { fine } : {}) });
const noOverlap = (widgets: Widget[]) => widgets.every((a, i) => widgets.slice(i + 1).every((b) => !overlaps(a, b)));

beforeEach(() => fakeDeck.reset());
afterEach(() => cleanup());

describe("an update leaves existing dashboards as they are", () => {
  const existing: [string, Profile][] = [
    ["the default profile", defaultProfile()],
    ...presets.map((preset): [string, Profile] => [`preset ${preset.id}`, applyPreset(defaultProfile(), preset, allCapabilities(), "replace")]),
    ["the 6-column raster", (() => { const p = defaultProfile(); p.settings.columns = 6; return p; })()],
    ["portrait places", (() => { const p = defaultProfile(); p.layouts.standard[0].widgets.forEach((w, i) => { w.portrait = { x: 0, y: i * 2, w: 6, h: 2 }; }); return p; })()],
  ];
  it.each(existing)("%s loads with every place, the raster and no fine mark unchanged", (_, profile) => {
    const saved = JSON.parse(JSON.stringify(profile)) as Profile;
    const loaded = loadSavedProfile(saved);
    expect(places(loaded.layouts.standard)).toEqual(places(profile.layouts.standard));
    expect(loaded.settings.columns).toBe(profile.settings.columns);
    expect(loaded.layouts.standard.some((p) => "fine" in p)).toBe(false);
    expect(loadRepairedProfile(saved).repairs).toEqual([]);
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

  it("keeps a device the same size on screen when a widget moves between rasters", () => {
    const sensors = at("sensors", 0, 0, 8, 3);
    expect(sizeIn(sensors, fineUnit, coarseUnit)).toEqual({ w: 4, h: 2 });
    expect(sizeIn(at("clock", 0, 0, 4, 3), coarseUnit, fineUnit)).toEqual({ w: 8, h: 6 });
  });
});

describe("the profile check", () => {
  const profileWith = (pages: Page[], columns: 6 | 12 | 24) => { const p = defaultProfile(); p.layouts.standard = pages; p.settings.columns = columns; return p; };

  it("checks a fine page against 24 × 12 and its smaller heights", () => {
    expect(() => validateProfile(profileWith([page([at("clock", 0, 0, 6, 3), at("sensors", 6, 0, 18, 3), at("media", 0, 3, 24, 9)], true)], 24))).not.toThrow();
    // A height below the fine minimum (the AI Center needs twice its 3 rows), past the edge.
    expect(() => validateProfile(profileWith([page([at("agents", 0, 0, 8, 5)], true)], 24))).toThrow();
    expect(() => validateProfile(profileWith([page([at("clock", 20, 0, 6, 3)], true)], 24))).toThrow();
    // The same places on a coarse page are out of its raster.
    expect(() => validateProfile(profileWith([page([at("media", 0, 3, 24, 9)])], 12))).toThrow();
  });

  it("allows half the height only for the cards that stay readable", () => {
    expect(minSize("clock", fineUnit)).toEqual({ w: 4, h: 3 });
    expect(minSize("sensors", fineUnit)).toEqual({ w: 6, h: 3 });
    expect(minSize("network", fineUnit)).toEqual({ w: 4, h: 3 });
    expect(minSize("agents", fineUnit)).toEqual({ w: 8, h: 6 });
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
  it("keep the fine raster when made from fine Start pages, and size PC widgets for their own raster", () => {
    const layout = newDeviceLayout("phone", "Handy");
    makeCustom(layout, [page([at("clock", 0, 0, 8, 6)], true)], [], 24);
    expect(layout.columns).toBe(24);
    const coarse = newDeviceLayout("tablet", "Tablet");
    makeCustom(coarse, [page([at("clock", 0, 0, 4, 3)])], [], 24);
    expect(coarse.columns).toBe(12);
    const added = addPanelWidget(coarse.pages!, at("sensors", 0, 0, 12, 6), { portrait: false, columns: 12 }, 0, fineUnit)!;
    expect(added.pages[0].widgets.at(-1)).toMatchObject({ w: 6, h: 3 });
  });
});
