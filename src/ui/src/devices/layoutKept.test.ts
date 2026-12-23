// Own layouts of phones and tablets belong to the person who arranged them: opening, turning, looking and loading change
// nothing, an edit changes only what was edited, and no valid edit is refused. Checked with random layouts from before
// "Handy & Tablet" arranged them (test/randomLayouts.ts) on the way it takes: what the page on the stage shows
// (resolveDeviceLayout), moving and adding a card (layout/model.ts), and what the profile keeps of it.
import { describe, expect, it } from "vitest";
import { phoneMinSize, resolveDeviceLayout, shownDeviceLayout } from "../deviceLayouts";
import { pageColumns, unitOf } from "../gridUnit";
import { discardSession, type Raster } from "../layoutEdit";
import { changePage, deviceTarget, type LayoutTarget } from "../layoutTarget";
import { portraitLayout } from "../portrait";
import { previewProfile } from "../preview/previewHost";
import { loadSavedProfile, newWidget, uid, validateProfile, widgetCatalog } from "../profile";
import { placeNew, sizeOptions } from "../dialogs/librarySizes";
import { freePlaces, random, randomProfile, type Random } from "../test/randomLayouts";
import type { Page, Profile, Widget, WidgetKind } from "../types";
import { layoutColumns } from "./customLayout";
import { boxesOf } from "./layout/follow";
import { addWidget, dropMove, planMove } from "./layout/model";
import { smallestSize } from "./layout/sizes";
import { boardOf, otherSide, sides, type PageSet, type Side } from "./layout/types";

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const copy = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;
const layoutOf = (profile: Profile) => profile.deviceLayouts![0];
const land = ({ x, y, w, h }: Widget) => ({ x, y, w, h });
/** What the page on the stage shows: the profile the preview sends it, resolved there. */
const shownInFrame = (profile: Profile) => {
  const there = copy(previewProfile(profile, "dl-random"));
  return resolveDeviceLayout(there, shownDeviceLayout(there, "phone"));
};
const rasterOf = (profile: Profile, page: Page, portrait: boolean): Raster =>
  ({ portrait, columns: pageColumns(page, layoutColumns(layoutOf(profile), profile.settings.columns)) });
/** The own pages as "Handy & Tablet" arranges them, and what the profile keeps of the result. */
const setOf = (profile: Profile): PageSet => ({ form: layoutOf(profile).form, pages: layoutOf(profile).pages! });
const stored = (profile: Profile, set: PageSet) => layoutOf(validateProfile({ ...copy(profile), deviceLayouts: [{ ...copy(layoutOf(profile)), pages: copy(set.pages) }] })).pages;
/** What lies on a side now of the cards that lay there before: one without room there may have found some meanwhile. */
const placed = (page: Page, side: Side, before: Page) => boxesOf(page, side).filter((box) => boxesOf(before, side).some((b) => b.id === box.id));
const pick = <T,>(next: Random, list: readonly T[]) => list[next(list.length)];
const withCards = (pages: readonly Page[]) => pages.flatMap((page, i) => page.widgets.length ? [i] : []);

describe("looking at an own layout", () => {
  it("shows exactly what is stored, on the device and in the preview", () => {
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), before = copy(profile);
      expect(resolveDeviceLayout(profile, layoutOf(profile)), `seed ${seed}`).toBe(layoutOf(profile).pages);
      expect(shownInFrame(profile), `seed ${seed}`).toEqual(layoutOf(before).pages);
      expect(profile, `seed ${seed}`).toEqual(before);
    }
  });

  it("loading and saving it again changes nothing either", () => {
    for (const seed of SEEDS) {
      const profile = loadSavedProfile(copy(randomProfile(seed)));
      profile.settings.schema = 99;
      expect(loadSavedProfile(copy(profile)).deviceLayouts, `seed ${seed}`).toEqual(profile.deviceLayouts);
      expect(validateProfile(copy(profile)).deviceLayouts, `seed ${seed}`).toEqual(profile.deviceLayouts);
    }
  });
});

describe.each(sides)("a card moved by hand, %s", (side) => {
  it("lands on the free place it was let go on, and nothing else changes on either side", () => {
    let moves = 0;
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), next = random(seed + (side === "landscape" ? 1000 : 2000)), set = setOf(profile), before = copy(set.pages);
      const at = withCards(set.pages);
      if (!at.length) continue;
      const index = pick(next, at), page = set.pages[index], board = boardOf(page, side), { id, ...now } = pick(next, boxesOf(page, side)), others = boxesOf(page, side, id);
      const place = pick(next, freePlaces(others, now.w, now.h, board.cols, board.rows));
      const plan = planMove(set, id, index, side, place)!;
      expect(plan, `seed ${seed}`).toMatchObject({ place, others, smaller: false, squeezed: false });
      const moved = dropMove(set, id, index, side, plan)!;
      // Also a card that is smaller than today's smallest size keeps the size it had.
      expect(placed(moved.pages[index], side, page), `seed ${seed}`).toEqual(boxesOf(page, side).map((box) => (box.id === id ? { id, ...place } : box)));
      expect(placed(moved.pages[index], otherSide(side), page), `seed ${seed}`).toEqual(boxesOf(page, otherSide(side)));
      expect(moved.pages[index].widgets.map((w) => [w.id, w.kind, w.config]), `seed ${seed}`).toEqual(page.widgets.map((w) => [w.id, w.kind, w.config]));
      expect(moved.pages.filter((_, i) => i !== index), `seed ${seed}`).toEqual(before.filter((_, i) => i !== index));
      expect(moved.pages[index].follow, `seed ${seed}`).toBeUndefined();
      // Undo has the pages from before: they were not touched.
      expect(set.pages, `seed ${seed}`).toEqual(before);
      expect(stored(profile, moved), `seed ${seed}`).toEqual(moved.pages);
      moves++;
    }
    expect(moves).toBeGreaterThan(200);
  });
});

/** The profile as the deck keeps it: every change on a copy of the newest one, then checked. */
function deck(profile: Profile) {
  let current = profile;
  const update = (change: (p: Profile) => void) => { const next = structuredClone(current); change(next); current = validateProfile(next); };
  return { get pages() { return layoutOf(current).pages!; }, target: (): LayoutTarget => deviceTarget(current, update, "dl-random", { portrait: false, columns: 12 }, 8) };
}
/** Cards smaller than the device's smallest size today: own layouts from before those sizes hold them. */
const tooSmall = (profile: Profile) => layoutOf(profile).pages!.flatMap((page) => page.widgets.filter((w) => {
  const min = phoneMinSize(w.kind, layoutOf(profile).form, false, !!page.fine);
  return w.w < min.w || w.h < min.h;
}));

describe("taking a change back", () => {
  it("a removed card comes back exactly as it was, also one below today's smallest size", () => {
    let small = 0;
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), store = deck(profile), before = JSON.stringify(store.pages), little = new Set(tooSmall(profile).map((w) => w.id));
      for (const page of copy(store.pages)) for (const [index, card] of page.widgets.entries()) {
        // As the widget's settings do it (WidgetSettings.tsx).
        store.target().write(changePage(page.id, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w.id !== card.id) })));
        expect(JSON.stringify(store.pages)).not.toBe(before);
        store.target().write(changePage(page.id, (pg) => ({ ...pg, widgets: [...pg.widgets.slice(0, index), copy(card), ...pg.widgets.slice(index)] })));
        expect(JSON.stringify(store.pages), `seed ${seed} ${card.kind}`).toBe(before);
        if (little.has(card.id)) small++;
      }
    }
    expect(small).toBeGreaterThan(80);
  });

  it("“Verwerfen” brings back the pages of the beginning, whatever was done", () => {
    let small = 0;
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), store = deck(profile), next = random(seed + 5000), start = copy(store.pages), before = JSON.stringify(store.pages);
      const target = store.target;
      const anywhere = () => pick(next, store.pages);
      const edits: (() => void)[] = [
        () => { const page = anywhere(), gone = pick(next, page.widgets.length ? page.widgets : [undefined]); target().write(changePage(page.id, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w !== gone && w.id !== gone?.id) }))); },
        () => { const gone = anywhere().id; target().write((all) => all.length > 1 ? all.filter((pg) => pg.id !== gone) : all); },
        () => target().write((all) => all.length < 12 ? [...all, { id: uid(), name: "Neu", widgets: [] }] : all),
        () => target().write((all) => all.map((pg) => ({ ...pg, widgets: pg.widgets.map(({ portrait: _portrait, ...w }) => ({ ...w, config: { ...w.config, title: "Anders" } })) }))),
        () => target().write((all) => all.length < 12 ? [...all, { id: uid(), name: "Neu", widgets: [{ ...newWidget("weather"), w: 2, h: 2 }] }] : all, { adding: true }),
      ];
      for (let i = 0; i < 4; i++) pick(next, edits)();
      discardSession(target(), start);
      expect(JSON.stringify(store.pages), `seed ${seed}`).toBe(before);
      small += tooSmall(profile).length;
    }
    expect(small).toBeGreaterThan(80);
  });

  it("only a card that is really added gets the smallest size, the small ones beside it stay", () => {
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), store = deck(profile), before = copy(store.pages), { form } = layoutOf(profile);
      if (before.length >= 12) continue;
      const fine = !!before[0].fine;
      store.target().write((all) => [...all, { id: "added", name: "Neu", ...(fine ? { fine: true as const } : {}), widgets: [{ ...newWidget("weather"), id: "new", w: fine ? 4 : 2, h: fine ? 4 : 2 }] }], { adding: true });
      expect(store.pages.slice(0, before.length), `seed ${seed}`).toEqual(before);
      const min = phoneMinSize("weather", form, false, fine), added = store.pages.flatMap((page) => page.widgets).find((w) => w.id === "new")!;
      expect(added.w >= min.w && added.h >= min.h, `seed ${seed}`).toBe(true);
    }
  });
});

describe("adding a card", () => {
  const kinds = Object.keys(widgetCatalog) as WidgetKind[];
  it("from the library: the cards that are there keep their places, turned ones also stay without an upright place", () => {
    const added = { turned: 0, upright: 0 };
    for (const seed of SEEDS) for (const portrait of [false, true]) {
      const profile = randomProfile(seed), next = random(seed + 3000), stored = copy(layoutOf(profile));
      const { form, pages } = layoutOf(profile);
      for (const page of pages!) {
        const raster = rasterOf(profile, page, portrait), probe = { ...newWidget(pick(next, kinds)), id: "new" };
        const target = { widgets: page.widgets, raster, form };
        const before = copy(page.widgets), places = portraitLayout(page.widgets, unitOf(page));
        for (const option of sizeOptions(probe, target)) {
          const placed = placeNew(page.widgets, probe, option, target);
          if (!placed) continue;
          expect(placed.at(-1)!.id).toBe("new");
          const old = placed.slice(0, -1);
          if (portrait) expect(old.map((w) => [w.id, land(w), w.config]), `seed ${seed}`).toEqual(before.map((w) => [w.id, land(w), w.config]));
          else expect(old, `seed ${seed}`).toEqual(before);
          // On the screen nobody moved, upright either.
          const after = portraitLayout(placed, unitOf(page));
          for (const [id, place] of places) expect(after.get(id), `seed ${seed} ${id}`).toEqual(place);
          expect(after.has("new"), `seed ${seed}`).toBe(true);
          expect(() => validateProfile({ ...profile, deviceLayouts: [{ ...layoutOf(profile), pages: pages!.map((p) => p === page ? { ...p, widgets: copy(placed) } : p) }] }), `seed ${seed}`).not.toThrow();
          added[portrait ? "upright" : "turned"]++;
        }
      }
      expect(layoutOf(profile), `seed ${seed}`).toEqual(stored);
    }
    expect(added.turned).toBeGreaterThan(100);
    expect(added.upright).toBeGreaterThan(100);
  });

  it.each(sides)("to pages from before (%s): it takes free room, nobody on the side shown moves", (side) => {
    let added = 0, together = 0;
    for (const seed of SEEDS) {
      const profile = randomProfile(seed), next = random(seed + (side === "landscape" ? 4000 : 6000)), set = setOf(profile), before = copy(set.pages);
      const kind = pick(next, kinds), result = addWidget(set, next(set.pages.length), { kind }, side)!;
      const min = smallestSize(kind, set.form, unitOf(result.set.pages[result.page]).fine);
      for (const own of sides) for (const [i, page] of set.pages.entries()) {
        const was = boxesOf(page, own), is = boxesOf(result.set.pages[i], own, result.id);
        if (i === result.page && own !== side && JSON.stringify(is) !== JSON.stringify(was)) {
          // On the side nobody looks at they move together only where there was no gap at all for the new one.
          const board = boardOf(page, own);
          expect(freePlaces(was, min.w, min.h, board.cols, board.rows), `seed ${seed}`).toEqual([]);
          together++;
        } else expect(is, `seed ${seed} ${own}`).toEqual(was);
      }
      const known = new Map(before.flatMap((page) => page.widgets.map((w) => [w.id, w.config] as const)));
      expect(result.set.pages.flatMap((page) => page.widgets).filter((w) => w.id !== result.id).map((w) => [w.id, w.config]), `seed ${seed}`).toEqual([...known]);
      expect(sides.map((own) => boxesOf(result.set.pages[result.page], own).some((box) => box.id === result.id)), `seed ${seed}`).toEqual([true, true]);
      expect(set.pages, `seed ${seed}`).toEqual(before);
      expect(stored(profile, result.set), `seed ${seed}`).toEqual(result.set.pages);
      added++;
    }
    expect(added).toBe(SEEDS.length);
    expect(together).toBeLessThan(added / 4);
  });
});
