// The layout of a phone's or tablet's pages (devices/layout): what every change keeps, whatever the page looks like, and
// the cases people run into first.
import { describe, expect, it } from "vitest";
import { validPlacement } from "../../portrait";
import { newWidget, widgetCatalog } from "../../profile";
import { unitOf } from "../../gridUnit";
import type { Page, Widget, WidgetKind } from "../../types";
import { arrange, canShare, packSmallest } from "./arrange";
import { arrangedFrom, boxesOf, letFollow, orderOf, placeOf, unplaced, wishAcross } from "./follow";
import { addPage, addToPage, addWidget, dropMove, dropNew, duplicateWidget, holdPageSide, letPageFollow, moveBy, movePage, moveToPage, newPage, pageOf, planMove, planNew, planResize, possiblePresets, removePage, removeWidget, renamePage, resizeTo, takenOver, tidyPage, unplacedToNewPage, widgetOf, type NewWidget } from "./model";
import { giveWay, inside, makeRoom, overlaps } from "./reflow";
import { presetOf, smallestSize, type PresetId } from "./sizes";
import { areaOf, boardOf, otherSide, sides, type Box, type Form, type PageSet, type Side } from "./types";

const kinds = Object.keys(widgetCatalog) as WidgetKind[];
/** Repeatable numbers: the same seed gives the same pages. */
function dice(seed: number) {
  let state = seed * 2654435761 >>> 0;
  const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, below: (n: number) => Math.floor(next() * n), pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)] };
}
const empty = (form: Form, fine = false): PageSet => ({ form, pages: [newPage(0, fine)] });
const set = (form: Form, side: Side, cards: readonly (WidgetKind | [WidgetKind, PresetId])[]): PageSet => cards.reduce<PageSet>((now, card) => {
  const [kind, preset] = Array.isArray(card) ? card : [card, "medium" as const];
  return addWidget(now, 0, { kind, preset }, side)!.set;
}, empty(form));
const byKind = (page: Page, kind: WidgetKind) => page.widgets.find((w) => w.kind === kind)!;
const at = (page: Page, kind: WidgetKind, side: Side) => { const { x, y, w, h } = placeOf(page, byKind(page, kind), side)!; return [x, y, w, h]; };

/** Whatever happened: every card lies on both sides of its page, whole, on nothing else and not below its smallest size. */
function sound({ form, pages }: PageSet) {
  const ids = pages.flatMap((page) => page.widgets.map((w) => w.id));
  expect(new Set(ids).size).toBe(ids.length);
  for (const page of pages) for (const side of sides) {
    const board = boardOf(page, side), boxes = boxesOf(page, side);
    expect(boxes.length, `${side}: every card has a place`).toBe(page.widgets.length);
    boxes.forEach((box, i) => {
      const { kind, portrait } = page.widgets.find((w) => w.id === box.id)!, min = smallestSize(kind, form, unitOf(page).fine);
      expect(inside(board, box), `${kind} on the page`).toBe(true);
      expect(box.w >= min.w && box.h >= min.h, `${kind} ${box.w}x${box.h} not below ${min.w}x${min.h}`).toBe(true);
      expect(boxes.slice(i + 1).some((other) => overlaps(box, other)), `${kind} on another card`).toBe(false);
      if (portrait) expect(validPlacement(portrait, undefined, unitOf(page))).toBe(true);
    });
  }
}
const holes = (page: Page, side: Side) => { const board = boardOf(page, side); return board.cols * board.rows - boxesOf(page, side).reduce((sum, b) => sum + areaOf(b), 0); };

describe("the side that arranges itself", () => {
  it("turns clock, microphone, hardware and media into a full page without holes", () => {
    const { pages: [page] } = set("phone", "portrait", ["clock", "micmute", "sensors", "media"]);
    expect(page.follow).toBe("both");
    expect(holes(page, "landscape")).toBe(0);
    // Beside each other upright stays beside each other, media gets the other half.
    expect(at(page, "clock", "landscape")).toEqual([0, 0, 3, 3]);
    expect(at(page, "micmute", "landscape")).toEqual([3, 0, 3, 3]);
    expect(at(page, "sensors", "landscape")).toEqual([0, 3, 6, 3]);
    expect(at(page, "media", "landscape")).toEqual([6, 0, 6, 6]);
  });
  it("keeps what is large large and what is small small", () => {
    for (const form of ["phone", "tablet"] as const) for (const side of sides) for (const kind of kinds) {
      const wishes = (["small", "medium", "large"] as const).map((id) => wishAcross(kind, form, side, presetOf(kind, form, id)[side]));
      expect(wishes[0]).toBeCloseTo(areaOf(presetOf(kind, form, "small")[otherSide(side)]));
      expect(wishes[1]).toBeGreaterThanOrEqual(wishes[0]);
      expect(wishes[2]).toBeGreaterThanOrEqual(wishes[1]);
    }
  });
  it("reads a page group by group", () => {
    const box = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
    expect(orderOf([box("c", 0, 3, 6, 3), box("b", 3, 0, 3, 3), box("a", 0, 0, 3, 3)]).map(({ id, bond }) => `${id}${bond}`)).toEqual(["a0", "b1", "c0"]);
    // A tall card on the left of two rows comes first, then what stands beside it.
    expect(orderOf([box("tall", 0, 0, 3, 6), box("top", 3, 0, 3, 3), box("low", 3, 3, 3, 3)]).map(({ id }) => id)).toEqual(["tall", "top", "low"]);
    // No line divides these: by rows.
    expect(orderOf([box("1", 0, 0, 4, 2), box("2", 4, 0, 2, 4), box("3", 0, 2, 2, 4), box("4", 2, 4, 4, 2), box("5", 2, 2, 2, 2)]).map(({ id }) => id)).toEqual(["1", "2", "3", "5", "4"]);
  });
  it("leaves a page with little on it room at the end, in one piece", () => {
    const { pages: [page] } = set("phone", "portrait", [["clock", "small"], ["micmute", "small"], ["sensors", "small"]]);
    const boxes = boxesOf(page, "landscape");
    expect(Math.max(...boxes.map((b) => b.x + b.w))).toBeLessThanOrEqual(6);
    expect(holes(page, "landscape")).toBeGreaterThan(36);
  });
  it("arranges every page whose widgets can share a side", () => {
    const roll = dice(7);
    for (let round = 0; round < 250; round++) {
      const form = roll.pick(["phone", "tablet"] as const), side = roll.pick(sides), chosen: WidgetKind[] = [];
      for (let n = 1 + roll.below(14); n > 0; n--) { const kind = roll.pick(kinds); if (canShare([...chosen, kind], form, side)) chosen.push(kind); }
      const cards = chosen.map((kind, i) => ({ id: `${i}`, kind, wish: areaOf(presetOf(kind, form, roll.pick(["small", "medium", "large"] as const))[side]) }));
      const boxes = arrange([cards], form, side, roll.below(50))!;
      expect(boxes, chosen.join()).not.toBeNull();
      boxes.forEach((box, i) => {
        const min = smallestSize(chosen[i], form);
        expect(box.w >= min.w && box.h >= min.h && inside(boardOf(null, side), box)).toBe(true);
        expect(boxes.slice(i + 1).some((other) => overlaps(box, other))).toBe(false);
      });
    }
  });
  it("packs a board exactly full where that is possible", () => {
    expect(packSmallest(Array.from({ length: 12 }, () => ({ w: 3, h: 2 })), boardOf(null, "landscape"))).toHaveLength(12);
    expect(packSmallest(Array.from({ length: 13 }, () => ({ w: 3, h: 2 })), boardOf(null, "landscape"))).toBeNull();
    expect(packSmallest([{ w: 6, h: 6 }, { w: 3, h: 6 }, { w: 3, h: 4 }, { w: 3, h: 2 }], boardOf(null, "landscape"))).toHaveLength(4);
  });
});

describe("a change on one side", () => {
  const four = () => set("phone", "portrait", ["clock", "micmute", "sensors", "media"]);
  it("upright by hand: turned follows", () => {
    const before = four(), clock = byKind(before.pages[0], "clock").id;
    const after = resizeTo(before, clock, "portrait", { w: 6, h: 2 })!;
    expect(after.pages[0].follow).toBe("landscape");
    expect(at(after.pages[0], "clock", "portrait").slice(2)).toEqual([6, 2]);
    expect(holes(after.pages[0], "landscape")).toBe(0);
    sound(after);
  });
  it("then turned by hand: both are the person's from now on, upright stays as it is", () => {
    const first = four(), one = resizeTo(first, byKind(first.pages[0], "clock").id, "portrait", { w: 6, h: 2 })!;
    const sensors = byKind(one.pages[0], "sensors"), place = placeOf(one.pages[0], sensors, "landscape")!;
    const plan = planResize(one, sensors.id, "landscape", { ...place, w: place.w - 1 })!;
    const two = dropMove(one, sensors.id, 0, "landscape", plan)!;
    expect(two.pages[0].follow).toBeUndefined();
    expect(takenOver(one, two, "landscape")).toBe(0);
    expect(takenOver(first, one, "landscape")).toBe(-1);
    expect(boxesOf(two.pages[0], "portrait")).toEqual(boxesOf(one.pages[0], "portrait"));
    // Back again: turned arranges itself as before.
    const back = letPageFollow(two, 0, "landscape")!;
    expect(back.pages[0].follow).toBe("landscape");
    expect(boxesOf(back.pages[0], "landscape")).toEqual(boxesOf(one.pages[0], "landscape"));
  });
  it("nobody has taken a side over when the page is left empty: it is nobody's again", () => {
    const pages = addPage(set("phone", "portrait", ["clock"]))!.set, start = holdPageSide(pages, 0, "portrait"), clock = start.pages[0].widgets[0].id;
    expect(start.pages[0].follow).toBe("landscape");
    for (const next of [removeWidget(start, clock, "landscape"), moveToPage(start, clock, 1, "landscape")!, removePage({ ...start, pages: [start.pages[0]] }, 0)]) {
      expect(next.pages[0]).toMatchObject({ widgets: [], follow: "both" });
      expect(takenOver(start, next, "landscape")).toBe(-1);
    }
  });
  it("a side kept by hand: no card moves, and the other side follows a page nobody arranged yet", () => {
    const first = four(), one = holdPageSide(first, 0, "landscape"), both = holdPageSide(one, 0, "portrait");
    expect([first, one, both].map((s) => s.pages[0].follow)).toEqual(["both", "portrait", undefined]);
    for (const side of sides) expect(boxesOf(both.pages[0], side)).toEqual(boxesOf(first.pages[0], side));
    expect(holdPageSide(both, 0, "landscape")).toBe(both);
  });
  it("hardware higher makes the microphone below it lower, down to its smallest size", () => {
    let now = set("phone", "landscape", ["sensors", "micmute"]);
    const [sensors, mic] = [byKind(now.pages[0], "sensors").id, byKind(now.pages[0], "micmute").id];
    now = dropMove(now, mic, 0, "landscape", { place: { x: 0, y: 3, w: 6, h: 3 }, others: boxesOf(now.pages[0], "landscape", mic) })!;
    const higher = planResize(now, sensors, "landscape", { x: 0, y: 0, w: 6, h: 4 })!;
    expect(higher.limited).toBe(false);
    expect(higher.others).toEqual([{ id: mic, x: 0, y: 4, w: 6, h: 2 }]);
    // One more row: the microphone cannot get lower, it goes beside.
    const beside = planResize(now, sensors, "landscape", { x: 0, y: 0, w: 6, h: 5 })!;
    expect(beside.limited).toBe(false);
    expect(beside.others[0].x).toBeGreaterThanOrEqual(6);
  });
  it("hardware can be pulled over the whole height of the turned page: the others go beside it and get smaller", () => {
    const start = four(), sensors = byKind(start.pages[0], "sensors").id, plan = planResize(start, sensors, "landscape", { x: 0, y: 0, w: 6, h: 6 })!;
    expect(plan).toMatchObject({ limited: false, place: { x: 0, y: 0, w: 6, h: 6 } });
    const next = dropMove(start, sensors, 0, "landscape", plan)!;
    expect((["clock", "micmute", "media"] as const).map((kind) => at(next.pages[0], kind, "landscape"))).toEqual([[6, 0, 3, 2], [9, 0, 3, 2], [6, 2, 6, 4]]);
    sound(next);
    // The button for this size gives the same page.
    expect(boxesOf(resizeTo(start, sensors, "landscape", { w: 6, h: 6 })!.pages[0], "landscape")).toEqual(boxesOf(next.pages[0], "landscape"));
  });
  it("something added follows on the other side and changes nobody's hand", () => {
    const start = four(), clock = byKind(start.pages[0], "clock").id;
    const mine = resizeTo(start, clock, "portrait", { w: 3, h: 2 })!;
    expect(mine.pages[0].follow).toBe("landscape");
    // Added while the turned side is shown: it comes to the upright one, which leads.
    const added = addWidget(mine, 0, { kind: "volume", preset: "small" }, "landscape")!;
    expect(added.page).toBe(0);
    expect(added.set.pages[0].follow).toBe("landscape");
    sound(added.set);
    const gone = removeWidget(added.set, added.id, "landscape");
    expect(gone.pages[0].follow).toBe("landscape");
    expect(boxesOf(gone.pages[0], "landscape")).toEqual(boxesOf(mine.pages[0], "landscape"));
  });
  it("a page arranged on both sides keeps the other one", () => {
    const { follow: _follow, ...page } = four().pages[0], both: PageSet = { form: "phone", pages: [page] };
    const mic = byKind(page, "micmute"), next = resizeTo(both, mic.id, "portrait", { w: 2, h: 2 })!;
    expect(next.pages[0].follow).toBeUndefined();
    expect(boxesOf(next.pages[0], "landscape")).toEqual(boxesOf(page, "landscape"));
    const added = addWidget(next, 0, { kind: "power", preset: "small" }, "portrait")!;
    expect(added.page).toBe(0);
    sound(added.set);
  });
});

describe("sizes", () => {
  it("every widget can be made small, medium and large on an empty page, on both sides", () => {
    for (const form of ["phone", "tablet"] as const) for (const side of sides) for (const kind of kinds) for (const id of ["small", "medium", "large"] as const) {
      const start = addWidget(empty(form), 0, { kind }, side)!;
      const next = resizeTo(start.set, start.id, side, presetOf(kind, form, id)[side])!;
      const { w, h } = placeOf(next.pages[0], widgetOf(next, start.id)!, side)!;
      expect({ w, h }, `${kind} ${id} ${form} ${side}`).toEqual(presetOf(kind, form, id)[side]);
      sound(next);
    }
  });
  it("a card gets larger on a full page: the others give way", () => {
    const start = set("phone", "portrait", ["clock", "micmute", "sensors", "media"]), sensors = byKind(start.pages[0], "sensors").id;
    const turned = resizeTo(start, sensors, "landscape", { w: 6, h: 4 })!;
    expect(placeOf(turned.pages[0], widgetOf(turned, sensors)!, "landscape")).toMatchObject({ w: 6, h: 4 });
    sound(turned);
    expect(possiblePresets(start, sensors, "landscape")).toEqual({ small: true, medium: true, large: true });
  });
  it("says so when a size has no room at all", () => {
    const full = set("phone", "portrait", Array.from({ length: 12 }, () => ["sensors", "small"] as [WidgetKind, PresetId])), one = full.pages[0].widgets[5].id;
    expect(full.pages).toHaveLength(1);
    expect(possiblePresets(full, one, "portrait")).toEqual({ small: true, medium: false, large: false });
    expect(resizeTo(full, one, "landscape", { w: 4, h: 2 })).toBeNull();
  });
});

describe("giving way", () => {
  const board = boardOf(null, "portrait"), box = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
  const min = () => ({ w: 2, h: 2 });
  it("slides along first, then gets smaller", () => {
    const others = [box("b", 0, 3, 6, 4), box("c", 0, 7, 6, 4)], start = { x: 0, y: 0, w: 6, h: 3 };
    // One row is free at the end: both slide.
    expect(giveWay(board, others, start, { ...start, h: 4 }, min)).toEqual([box("b", 0, 4, 6, 4), box("c", 0, 8, 6, 4)]);
    // Two more: the nearest gets lower.
    expect(giveWay(board, others, start, { ...start, h: 6 }, min)).toEqual([box("b", 0, 6, 6, 2), box("c", 0, 8, 6, 4)]);
    expect(giveWay(board, others, start, { ...start, h: 8 }, min)).toEqual([box("b", 0, 8, 6, 2), box("c", 0, 10, 6, 2)]);
    expect(giveWay(board, others, start, { ...start, h: 9 }, min)).toBeNull();
  });
  it("works in all four directions and leaves cards out of the way alone", () => {
    const start = { x: 2, y: 4, w: 2, h: 2 }, left = box("l", 0, 4, 2, 2), far = box("f", 0, 0, 6, 2);
    expect(giveWay(board, [left, far], start, { ...start, y: 2, h: 4 }, min)).toEqual([left, far]);
    expect(giveWay(board, [box("r", 4, 4, 2, 2)], start, { ...start, w: 3 }, () => ({ w: 1, h: 1 }))).toEqual([box("r", 5, 4, 1, 2)]);
    expect(giveWay(board, [box("l", 0, 4, 2, 2)], start, { ...start, x: 1, w: 3 }, () => ({ w: 1, h: 1 }))).toEqual([box("l", 0, 4, 1, 2)]);
    expect(giveWay(board, [box("u", 2, 0, 2, 4)], start, { ...start, y: 2, h: 4 }, min)).toEqual([box("u", 2, 0, 2, 2)]);
  });
  it("two cards change places when one is held over the other", () => {
    const a = box("a", 0, 0, 3, 3), b = box("b", 3, 0, 3, 3);
    expect(makeRoom(board, [b], { ...b }, a)).toEqual([box("b", 0, 0, 3, 3)]);
  });
});

describe("a card in hand", () => {
  it("lands in the gap under it and spares the others", () => {
    const start = set("phone", "portrait", ["clock", "sensors"]);
    const plan = planNew(start, 0, { kind: "micmute" }, "portrait", { x: 3.2, y: .3 })!;
    expect(plan).toMatchObject({ place: { x: 3, y: 0, w: 3, h: 2 }, smaller: false, squeezed: false });
    const dropped = dropNew(start, 0, { kind: "micmute" }, "portrait", plan)!;
    expect(dropped.set.pages[0].follow).toBe("landscape");
    expect(at(dropped.set.pages[0], "sensors", "portrait")).toEqual(at(start.pages[0], "sensors", "portrait"));
    sound(dropped.set);
  });
  it("on a full page all cards move together for it", () => {
    let full = set("phone", "portrait", [["clock", "large"], ["sensors", "medium"], ["media", "medium"]]);
    expect(holes(full.pages[0], "portrait")).toBe(6);
    const above = planNew(full, 0, { kind: "weather" }, "portrait", { x: 1, y: 0 })!, below = planNew(full, 0, { kind: "weather" }, "portrait", { x: 1, y: 10 })!;
    expect(above.squeezed && below.squeezed).toBe(true);
    expect(above.place.y).toBeLessThan(below.place.y);
    full = dropNew(full, 0, { kind: "weather" }, "portrait", below)!.set;
    expect(full.pages).toHaveLength(1);
    sound(full);
  });
  it("finds no place on a page that cannot hold one more, and one on a new page", () => {
    const full = set("phone", "portrait", Array.from({ length: 12 }, () => ["sensors", "small"] as [WidgetKind, PresetId]));
    expect(full.pages).toHaveLength(1);
    expect(planNew(full, 0, { kind: "clock", preset: "small" }, "portrait", { x: 2, y: 2 })).toBeNull();
    const added = addWidget(full, 0, { kind: "clock", preset: "small" }, "portrait")!;
    expect(added).toMatchObject({ page: 1, note: "new-page" });
    expect(planNew(full, 1, { kind: "clock" }, "portrait", { x: 2, y: 2 })).not.toBeNull();
    expect(dropNew(full, 1, { kind: "clock" }, "portrait", planNew(full, 1, { kind: "clock" }, "portrait", { x: 0, y: 0 })!)!.set.pages).toHaveLength(2);
  });
  it("goes to exactly the page it is let go on, also a new one, or nowhere", () => {
    const start = addPage(set("phone", "portrait", ["clock", "media", "sensors", "weather"]))!.set;
    const second = addToPage(start, 1, { kind: "micmute" }, "portrait")!;
    expect([second.page, pageOf(second.set, second.id), second.set.pages.length]).toEqual([1, 1, 2]);
    sound(second.set);
    const third = addToPage(second.set, 2, { kind: "clock" }, "landscape")!;
    expect([third.page, third.set.pages.length]).toEqual([2, 3]);
    sound(third.set);
    // A full page takes no more, whatever room the others have.
    let full = empty("phone");
    for (let next = addToPage(full, 0, { kind: "clock", preset: "small" }, "portrait"); next; next = addToPage(full, 0, { kind: "clock", preset: "small" }, "portrait")) { full = next.set; expect(full.pages).toHaveLength(1); }
    sound(full);
    expect(addToPage(addPage(full)!.set, 0, { kind: "clock" }, "portrait")).toBeNull();
  });
  it("goes to another page and back", () => {
    const start = addPage(set("phone", "portrait", ["clock", "sensors", "media"]))!.set, media = byKind(start.pages[0], "media").id;
    const plan = planMove(start, media, 1, "portrait", { x: 0, y: 4 })!, there = dropMove(start, media, 1, "portrait", plan)!;
    expect(pageOf(there, media)).toBe(1);
    expect(there.pages[1].follow).toBe("landscape");
    sound(there);
    const back = moveToPage(there, media, 0, "portrait")!;
    expect(pageOf(back, media)).toBe(0);
    expect(back.pages[0].follow).toBe("both");
    sound(back);
  });
  it("moves with the arrow keys and stops at the edge", () => {
    const start = set("phone", "portrait", ["clock", "micmute"]), clock = byKind(start.pages[0], "clock").id;
    const right = moveBy(start, clock, "portrait", 1, 0)!;
    expect(at(right.pages[0], "clock", "portrait")[0]).toBeGreaterThan(0);
    expect(moveBy(start, clock, "portrait", -1, 0)).toBeNull();
    sound(right);
  });
});

describe("pages", () => {
  it("are numbered anew after sorting and keep names of their own", () => {
    let now = addPage(addPage(empty("phone"))!.set)!.set;
    now = renamePage(now, 1, "  Medien ");
    now = movePage(now, 2, 0);
    expect(now.pages.map((page) => page.name)).toEqual(["Seite 1", "Seite 2", "Medien"]);
    expect(renamePage(now, 2, "").pages[2].name).toBe("Seite 3");
    // The name it has already, typed again or as the number an empty one goes back to: nothing changed.
    expect([renamePage(now, 2, " Medien "), renamePage(now, 0, ""), renamePage(now, 0, "Seite 1")].map((same) => same === now)).toEqual([true, true, true]);
    expect(removePage(now, 0).pages.map((page) => page.name)).toEqual(["Seite 1", "Medien"]);
  });
  it("stop at twelve, and the last one stays", () => {
    let now = empty("tablet");
    for (let i = 1; i < 12; i++) now = addPage(now)!.set;
    expect(addPage(now)).toBeNull();
    const last = removePage(set("tablet", "landscape", ["clock"]), 0);
    expect(last.pages).toHaveLength(1);
    expect(last.pages[0]).toMatchObject({ widgets: [], follow: "both" });
  });
  it.each([["phone", false], ["phone", true], ["tablet", false], ["tablet", true]] as const)("hold 36 widgets, the next one goes to the following page or nowhere (%s, fine: %s)", (form, fine) => {
    // The smallest cards there ever were: 36 of them, no more, fill a page on both sides.
    const f = fine ? 2 : 1, place = (i: number, across: number) => ({ x: i % across * 2 * f, y: Math.floor(i / across) * f, w: 2 * f, h: f });
    const full = (id: string): Page => {
      const { follow: _nobodys, ...page } = newPage(0, fine);
      return { ...page, id, widgets: Array.from({ length: 36 }, (_, i) => ({ ...newWidget("batteries"), id: `${id}-${i}`, ...place(i, 6), portrait: place(i, 3) })) };
    };
    const clock = { kind: "clock", preset: "small" } as const, hand = { x: 3, y: 4 }, counts = ({ pages }: PageSet) => pages.map((page) => page.widgets.length);
    for (const side of sides) {
      const start: PageSet = { form, pages: [full("one")] };
      expect([boxesOf(start.pages[0], side).length, holes(start.pages[0], side)]).toEqual([36, 0]);
      const next = addWidget(start, 0, clock, side)!, copy = duplicateWidget(next.set, "one-0", side)!;
      expect([next.note, next.page, counts(next.set), next.set.pages[0]]).toEqual(["new-page", 1, [36, 1], start.pages[0]]);
      expect([copy.note, copy.page, counts(copy.set)]).toEqual(["other-page", 1, [36, 2]]);
      // Let go on the full page, sent there or held over it: there is no place for it.
      expect([addToPage(next.set, 0, clock, side), planNew(next.set, 0, clock, side, hand), planMove(next.set, next.id, 0, side, hand), moveToPage(next.set, next.id, 0, side)]).toEqual([null, null, null, null]);
      const twelve: PageSet = { form, pages: Array.from({ length: 12 }, (_, i) => full(`p${i}`)) };
      expect([addWidget(twelve, 5, clock, side), duplicateWidget(twelve, "p5-0", side)]).toEqual([null, null]);
    }
  });
  it("tidying closes the holes and keeps the order", () => {
    const start = set("phone", "portrait", ["clock", "micmute", "sensors", "media"]), tidy = tidyPage(start, 0, "portrait")!;
    expect(holes(tidy.pages[0], "portrait")).toBeLessThan(holes(start.pages[0], "portrait"));
    expect(orderOf(boxesOf(tidy.pages[0], "portrait")).map(({ id }) => id)).toEqual(orderOf(boxesOf(start.pages[0], "portrait")).map(({ id }) => id));
    expect(tidy.pages[0].follow).toBe("both");
    sound(tidy);
  });
  it("a copy keeps settings and size", () => {
    const start = set("phone", "portrait", ["clock"]), clock = start.pages[0].widgets[0];
    clock.config = { ...clock.config, title: "Berlin" };
    const twin = duplicateWidget(start, clock.id, "portrait")!, copy = widgetOf(twin.set, twin.id)!;
    expect(copy.config).toEqual(clock.config);
    expect(copy.config).not.toBe(clock.config);
    expect(placeOf(twin.set.pages[0], copy, "portrait")).toMatchObject({ w: 3, h: 3 });
  });
  it("a page from the PC without upright places is taken as the device shows it", () => {
    const card = (kind: WidgetKind, x: number, y: number, w: number, h: number): Widget => ({ ...newWidget(kind, x, y), w, h });
    const page: Page = { id: "p", name: "Start", widgets: [card("clock", 0, 0, 4, 3), card("sensors", 4, 0, 8, 3), card("media", 0, 3, 6, 3), card("weather", 6, 3, 6, 3)] };
    const upright = boxesOf(page, "portrait");
    expect(upright).toHaveLength(4);
    // Changing the turned side writes the upright places down, unchanged.
    const next = resizeTo({ form: "tablet", pages: [page] }, page.widgets[0].id, "landscape", { w: 3, h: 3 })!;
    expect(boxesOf(next.pages[0], "portrait")).toEqual(upright);
    expect(next.pages[0].widgets.every((w) => w.portrait)).toBe(true);
  });
});

describe("a card an old page has no place for upright", () => {
  const card = (kind: WidgetKind, x: number, y: number, w: number, h: number, portrait?: Widget["portrait"]): Widget => ({ ...newWidget(kind, x, y), w, h, ...(portrait ? { portrait } : {}) });
  const names = ({ pages }: PageSet) => pages.map((page) => page.widgets.map((w) => w.kind));
  /** Three large cards fill it upright; the timer and the volume came to it turned. */
  const start: PageSet = { form: "phone", pages: [{ id: "p", name: "Start", widgets: [card("clock", 0, 0, 4, 3, { x: 0, y: 0, w: 6, h: 4 }), card("timer", 0, 3, 3, 3),
    card("sensors", 4, 0, 4, 3, { x: 0, y: 4, w: 6, h: 4 }), card("volume", 3, 3, 3, 3), card("media", 8, 0, 4, 3, { x: 0, y: 8, w: 6, h: 4 })] }] };
  it("is known, and gets one when the cards of that side move together; the other side stays", () => {
    expect(sides.map((side) => unplaced(start.pages[0], side).map((w) => w.kind))).toEqual([["timer", "volume"], []]);
    const together = tidyPage(start, 0, "portrait")!;
    expect(unplaced(together.pages[0], "portrait")).toEqual([]);
    expect(boxesOf(together.pages[0], "landscape")).toEqual(boxesOf(start.pages[0], "landscape"));
    expect(together.pages[0].follow).toBeUndefined();
    sound(together);
  });
  it("goes to a new page with the others, as large as it is turned; what has a place keeps it", () => {
    const { set: next, page } = unplacedToNewPage(start, 0, "portrait")!;
    expect([page, names(next)]).toEqual([1, [["clock", "sensors", "media"], ["timer", "volume"]]]);
    expect(boxesOf(next.pages[0], "portrait")).toEqual(boxesOf(start.pages[0], "portrait"));
    expect([at(next.pages[1], "timer", "landscape"), at(next.pages[1], "volume", "landscape")].map(([, , w, h]) => [w, h])).toEqual([[3, 3], [3, 3]]);
    sound(next);
    expect(unplacedToNewPage(next, 0, "portrait")).toBeNull();
  });
  it("needs a page of its own where all together have no room, up to the twelfth", () => {
    const six = Array.from({ length: 6 }, (_, i) => card("agents", i % 3 * 4, i < 3 ? 0 : 3, 4, 3, i < 4 ? { x: 0, y: i * 3, w: 6, h: 3 } : undefined));
    const full: PageSet = { form: "phone", pages: [{ id: "p", name: "Start", widgets: six }] };
    expect(tidyPage(full, 0, "portrait")).toBeNull();
    expect(names(unplacedToNewPage(full, 0, "portrait")!.set).map((page) => page.length)).toEqual([4, 2]);
    let twelve = full;
    while (twelve.pages.length < 12) twelve = addPage(twelve)!.set;
    expect(unplacedToNewPage(twelve, 0, "portrait")).toBeNull();
  });
});

describe("whatever one does", () => {
  it.each([["phone", false, 1], ["phone", true, 2], ["tablet", false, 3], ["tablet", true, 4]] as const)("%s (fine: %s): every card stays whole on both sides", (form, fine, seed) => {
    const roll = dice(seed);
    for (let game = 0; game < 14; game++) {
      let now = empty(form, fine), side: Side = roll.pick(sides);
      for (let step = 0; step < 34; step++) {
        if (roll.below(6) === 0) side = otherSide(side);
        const all = now.pages.flatMap((page) => page.widgets), some = all.length ? roll.pick(all) : null, page = roll.below(now.pages.length);
        const board = boardOf(now.pages[page], side), raw = { x: roll.next() * board.cols - 1, y: roll.next() * board.rows - 1 };
        const fresh: NewWidget = { kind: roll.pick(kinds), preset: roll.pick(["small", "medium", "large"] as const) };
        let next: PageSet | null = null;
        switch (roll.below(some ? 10 : 2)) {
          case 0: next = addWidget(now, page, fresh, side)?.set ?? null; break;
          case 1: { const plan = planNew(now, page, fresh, side, raw); next = plan && (dropNew(now, page, fresh, side, plan)?.set ?? null); break; }
          case 2: { const plan = planMove(now, some!.id, page, side, raw); next = plan && dropMove(now, some!.id, page, side, plan); if (plan) expect(next).not.toBeNull(); break; }
          case 3: next = moveToPage(now, some!.id, page, side); break;
          case 4: next = resizeTo(now, some!.id, side, presetOf(some!.kind, form, roll.pick(["small", "medium", "large"] as const), fine)[side]); break;
          case 5: {
            const own = placeOf(now.pages[pageOf(now, some!.id)], some!, side)!, plan = planResize(now, some!.id, side, { ...own, w: own.w + roll.below(5) - 2, h: own.h + roll.below(5) - 2 })!;
            next = dropMove(now, some!.id, pageOf(now, some!.id), side, plan); break;
          }
          case 6: next = removeWidget(now, some!.id, side); break;
          case 7: next = moveBy(now, some!.id, side, roll.below(3) - 1, 1); break;
          case 8: next = letPageFollow(now, page, side) ?? now; expect(letPageFollow(now, page, side)).not.toBeNull(); break;
          default: next = duplicateWidget(now, some!.id, side)?.set ?? null;
        }
        if (!next) continue;
        sound(next);
        // The old pages are untouched, and a side that follows really is the other one arranged.
        for (const changed of next.pages) if (changed.follow === "portrait" || changed.follow === "landscape")
          expect(boxesOf(changed, changed.follow)).toEqual(boxesOf(letFollow(changed, form, changed.follow)!, changed.follow));
        now = next;
      }
    }
  }, 60_000);
  it("the same page always gives the same picture", () => {
    const { pages: [page] } = set("tablet", "landscape", ["clock", "weather", "sensors", "shortcuts", "volume"]);
    expect(arrangedFrom(page, "tablet", "portrait", "landscape")).toEqual(arrangedFrom(structuredClone(page), "tablet", "portrait", "landscape"));
  });
});
