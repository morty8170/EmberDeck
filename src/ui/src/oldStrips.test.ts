// Migration 10: own device pages the old editor left as a strip of tiny cards in landscape arrange that side from the
// upright one from now on, and only these. A page somebody arranged, also a strip built on purpose afterwards, stays
// exactly as it is, and the change can be taken back (oldStrips.ts). Layouts are invented; random ones:
// test/randomLayouts.ts.
import { describe, expect, it } from "vitest";
import { newDeviceLayout, resolveDeviceLayout } from "./deviceLayouts";
import { boxesOf } from "./devices/layout/follow";
import { restoreWidened, widenedPages } from "./devices/widened";
import { everyPageFine } from "./finePages";
import { defaultProfile, loadRepairedProfile, loadSavedProfile, newWidget, profileSchema, validateProfile } from "./profile";
import { randomProfile } from "./test/randomLayouts";
import type { DeviceLayout, Page, Profile, Widget } from "./types";

const copy = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;
type Card = [kind: Widget["kind"], w: number, h: number, uprightHeight: number];
/** A page as the old editor left it: smallest cards side by side at the top, full-width rows upright. */
function strip(id: string, cards: Card[], fine = false): Page {
  const f = fine ? 2 : 1;
  let x = 0, y = 0;
  return { id, name: id, ...(fine ? { fine: true as const } : {}), widgets: cards.map(([kind, w, h, height]) => {
    const card: Widget = { ...newWidget(kind), id: `${id}-${kind}`, x, y: 0, w: w * f, h: h * f, portrait: { x: 0, y, w: 6 * f, h: height * f } };
    x += card.w; y += height * f;
    return card;
  }) };
}
const phoneCards: Card[] = [["batteries", 2, 3, 3], ["storage", 2, 2, 4], ["oled", 2, 2, 4]];
const tabletCards: Card[] = [["batteries", 2, 2, 3], ["agents", 4, 3, 5], ["storage", 2, 2, 4]];
function saved(pages: Page[], over: Partial<DeviceLayout> = {}, schema = 9): Profile {
  const profile = defaultProfile();
  profile.settings.schema = schema;
  profile.deviceLayouts = [{ ...newDeviceLayout("phone", "Handy"), id: "dl", mode: "custom", columns: pages.some((p) => p.fine) ? 24 : 12, pages, ...over }];
  return validateProfile(profile);
}
const layoutOf = (profile: Profile) => profile.deviceLayouts![0];
/** As it was: the same places, in the raster every page has after an update (migration 12, finePages.ts). */
const unchanged = (profile: Profile) => { const next = copy(profile); everyPageFine(next); return layoutOf(next); };
const area = (page: Page) => page.widgets.reduce((sum, w) => sum + w.w * w.h, 0);

describe("old strips of tiny cards in landscape", () => {
  it.each([["phone", phoneCards, false], ["phone", phoneCards, true], ["tablet", tabletCards, false], ["tablet", tabletCards, true]] as const)(
    "follow their upright side on a %s, upright places and settings stay (%#)", (form, cards, fine) => {
      const old = saved([strip("own-1", [["clock", 3, 6, 6]], fine), strip("own-2", [...cards], fine)], { form });
      const loaded = loadSavedProfile(copy(old)), [first, second] = layoutOf(loaded).pages!;
      expect(loaded.settings.schema).toBe(profileSchema);
      expect(first).toEqual(unchanged(old).pages![0]);
      const before = unchanged(old).pages![1];
      expect(second.widgets.map(({ id, kind, config, portrait }) => ({ id, kind, config, portrait })))
        .toEqual(before.widgets.map(({ id, kind, config, portrait }) => ({ id, kind, config, portrait })));
      // The whole screen, each card in proportion to its upright size, and so on with every change upright.
      expect(area(second)).toBe(72 * 4);
      expect(second.widgets.every((w, i) => w.w * w.h > before.widgets[i].w * before.widgets[i].h)).toBe(true);
      expect(second.follow).toBe("landscape");
      expect(() => validateProfile(copy(loaded))).not.toThrow();
      // Loaded again nothing happens any more, and what is stored is what is shown.
      const again = loadSavedProfile(copy(loaded));
      expect(layoutOf(again)).toEqual(layoutOf(loaded));
      expect(resolveDeviceLayout(again, layoutOf(again))).toBe(layoutOf(again).pages);
      // The tolerant load of the start does the same and reports no repair.
      expect(loadRepairedProfile(copy(old))).toEqual({ profile: loaded, repairs: [] });
    });

  it("are recognised by the sizes of that time, also in the 6-column raster", () => {
    // The game library's smallest size, and a width of three that took four columns there.
    const six: Card[] = [["discord", 4, 3, 4], ["mixer", 4, 3, 4], ["windows", 4, 2, 4]];
    const old = saved([strip("own-1", six)], { columns: 6 });
    const cards = layoutOf(loadSavedProfile(copy(old))).pages![0].widgets;
    expect(area({ id: "", name: "", widgets: cards })).toBeGreaterThan(area(unchanged(old).pages![0]));
    // The raster of the PC counts for a layout without one of its own.
    const inherited = saved([strip("own-1", six)], { columns: undefined });
    inherited.settings.columns = 6;
    inherited.layouts.standard[0].widgets = [];
    expect(widenedPages(layoutOf(loadSavedProfile(copy(inherited))))).toHaveLength(1);
  });

  it("are enlarged with a copied card too when upright everything stays where it is shown", () => {
    // The copy lies on its original as stored and is shown in the last free cells, whatever its size in landscape.
    const page = strip("own-1", [["batteries", 2, 3, 5], ["storage", 2, 2, 5], ["oled", 2, 2, 2]]), original = page.widgets[1];
    page.widgets[2].portrait!.w = 3;
    page.widgets.push({ ...copy(original), id: "own-1-copy", x: 6 });
    const old = saved([page]), layout = layoutOf(loadSavedProfile(copy(old))), shown = (p: Page) => boxesOf(p, "portrait");
    expect(widenedPages(layout)).toHaveLength(1);
    expect(shown(layout.pages![0])).toHaveLength(4);
    expect(shown(layout.pages![0])).toEqual(shown(unchanged(old).pages![0]));
    restoreWidened(layout);
    expect(layout).toEqual(unchanged(old));
  });

  it("can be put back exactly, and the note about them goes", () => {
    const old = saved([strip("own-1", phoneCards), strip("own-2", tabletCards.slice(0, 1))]);
    const layout = layoutOf(loadSavedProfile(copy(old)));
    expect(widenedPages(layout).map((page) => page.id)).toEqual(["own-1"]);
    restoreWidened(layout);
    expect(layout).toEqual(unchanged(old));
    expect(widenedPages(layout)).toEqual([]);
  });

  it("are no longer offered for putting back once somebody arranged the page in landscape or changed its cards", () => {
    const loaded = () => layoutOf(loadSavedProfile(saved([strip("own-1", phoneCards), strip("own-2", phoneCards)])));
    const moved = loaded(), page = moved.pages![0];
    page.widgets[0] = { ...page.widgets[0], h: page.widgets[0].h - 1 };
    const kept = copy(page);
    expect(widenedPages(moved).map((p) => p.id)).toEqual(["own-2"]);
    restoreWidened(moved);
    expect(moved.pages![0]).toEqual(kept);
    const added = loaded();
    added.pages![0].widgets.push({ ...newWidget("dnd", 10, 4), id: "added" });
    expect(widenedPages(added).map((p) => p.id)).toEqual(["own-2"]);
    // Upright changes do not count: only landscape was enlarged.
    const upright = loaded();
    upright.pages![0].widgets[0].portrait = { x: 0, y: 0, w: 5, h: 3 };
    expect(widenedPages(upright)).toHaveLength(2);
  });
});

describe("a page somebody arranged", () => {
  const own: [string, (page: Page) => void][] = [
    ["a gap", (p) => { p.widgets[2].x += 1; }],
    ["another row", (p) => { p.widgets[1].y = 1; }],
    ["a wider card", (p) => { p.widgets[2].w += 1; }],
    ["a taller card", (p) => { p.widgets[2].h += 1; }],
    ["cards in another order", (p) => { p.widgets[0].x = 2; p.widgets[1].x = 0; }],
    ["a card without an upright place", (p) => { delete p.widgets[1].portrait; }],
    ["small cards upright too", (p) => { for (const w of p.widgets) w.portrait = { ...w.portrait!, w: 2, h: 3 }; }],
    ["a single card", (p) => { p.widgets.splice(1); }],
    // "Duplizieren" stored a copy on the upright place of its original. It is shown at a free one, chosen by its size in
    // landscape: with another size there this page would change upright.
    ["a copied card that would move upright", (p) => { const [card] = strip(p.id, [["media", 3, 5, 6]]).widgets; p.widgets = [card, { ...copy(card), id: `${card.id}-copy`, x: 3 }]; }],
  ];
  it.each(own)("stays with %s", (_, change) => {
    const page = strip("own-1", phoneCards);
    change(page);
    const old = saved([page]);
    expect(layoutOf(loadSavedProfile(copy(old)))).toEqual(unchanged(old));
  });

  it("stays when it is only as small as today's smallest sizes", () => {
    // Today's smallest AI and audio cards are smaller than the old ones: a row of them was made by hand.
    const old = saved([strip("own-1", [["agents", 4, 4, 5], ["audiodevices", 4, 3, 5], ["storage", 2, 2, 2]])]);
    expect(layoutOf(loadSavedProfile(copy(old)))).toEqual(unchanged(old));
  });

  it("stays when a strip is built on purpose after the update, and in an automatic layout", () => {
    const now = saved([strip("own-1", phoneCards)], {}, profileSchema);
    expect(layoutOf(loadSavedProfile(copy(now)))).toEqual(layoutOf(now));
    const auto = saved([strip("own-1", phoneCards)], { mode: "auto" });
    expect(layoutOf(loadSavedProfile(copy(auto)))).toEqual(layoutOf(auto));
  });

  it("random layouts: only strips change, only in landscape, always validly, and undo restores them", () => {
    let strips = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const old = randomProfile(seed);
      old.settings.schema = 9;
      const loaded = loadSavedProfile(copy(old)), layout = layoutOf(loaded), before = unchanged(old);
      expect(() => validateProfile(copy(loaded)), `seed ${seed}`).not.toThrow();
      const upright = (pages: Page[]) => pages.map((p) => p.widgets.map(({ id, portrait, config }) => ({ id, portrait, config })));
      expect(upright(layout.pages!), `seed ${seed}`).toEqual(upright(before.pages!));
      strips += widenedPages(layout).length;
      restoreWidened(layout);
      expect(layout, `seed ${seed}`).toEqual(before);
    }
    // The generator makes rows of today's smallest sizes; few of them are old strips.
    expect(strips).toBeLessThan(20);
  });
});

describe("the remembered places", () => {
  it("are checked like every other field and dropped on load when broken", () => {
    const loaded = loadSavedProfile(saved([strip("own-1", phoneCards)]));
    expect(layoutOf(loaded).widened).toBeDefined();
    for (const broken of ["x", [], { a: 1 }, { a: null }, { a: { from: { x: 0, y: 0, w: 2, h: 2 } } }, { a: { from: { x: 0, y: 0, w: 2, h: 2 }, to: { x: 0, y: 0, w: 99, h: 2 } } }]) {
      const bad = copy(loaded);
      (layoutOf(bad) as unknown as Record<string, unknown>).widened = broken;
      expect(() => validateProfile(copy(bad))).toThrow();
      expect(layoutOf(loadRepairedProfile(bad).profile).widened).toBeUndefined();
    }
  });
  it("do not follow a copy of the layout: its cards have ids of their own", () => {
    const layout = layoutOf(loadSavedProfile(saved([strip("own-1", phoneCards)])));
    expect(newDeviceLayout("phone", "Kopie", layout).widened).toBeUndefined();
    expect(layout.widened).toBeDefined();
  });
});
