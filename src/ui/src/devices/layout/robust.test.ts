// Corners of the layout core that no usual page shows: pages of both rasters in one layout, changes that change nothing,
// a plan that is older than the page, pages without a card, boards full to the last cell.
import { describe, expect, it } from "vitest";
import { unitOf } from "../../gridUnit";
import { newWidget, widgetCatalog } from "../../profile";
import type { Page, Widget, WidgetKind } from "../../types";
import { arrangedFrom, boxesOf, placeOf } from "./follow";
import { addPage, addWidget, dropMove, dropNew, duplicateWidget, letPageFollow, moveToPage, newPage, pageOf, planMove, planNew, planResize, removeWidget, resizeTo, tidyPage, widgetOf } from "./model";
import { FAR, inside, land, makeRoom, overlaps, patience, stretch } from "./reflow";
import { presetOf, smallestSize, type PresetId } from "./sizes";
import { areaOf, boardOf, otherSide, sides, type Board, type Box, type Form, type PageSet, type Place, type Side, type Size } from "./types";

const page = (id: string, fine: boolean, widgets: Widget[] = []): Page => ({ id, name: id, widgets, follow: "both", ...(fine ? { fine: true as const } : {}) });
/** Cards added one after the other to the first page. */
const filled = (start: PageSet, side: Side, cards: readonly [WidgetKind, PresetId][]): PageSet =>
  cards.reduce<PageSet>((now, [kind, preset]) => addWidget(now, 0, { kind, preset }, side)!.set, start);
const sizeOf = (set: PageSet, id: string, side: Side) => { const { w, h } = placeOf(set.pages[pageOf(set, id)], widgetOf(set, id)!, side)!; return { w, h }; };
const four = (form: Form = "phone") => filled({ form, pages: [newPage(0, false)] }, "portrait", [["clock", "medium"], ["micmute", "medium"], ["sensors", "medium"], ["media", "medium"]]);
const first = (set: PageSet, kind: WidgetKind) => set.pages[0].widgets.find((w) => w.kind === kind)!.id;
/** Every card on both sides of its page, on nothing else and not below its smallest size. */
function sound({ form, pages }: PageSet) {
  for (const p of pages) for (const side of sides) {
    const boxes = boxesOf(p, side);
    expect(boxes).toHaveLength(p.widgets.length);
    boxes.forEach((box, i) => {
      const min = smallestSize(p.widgets.find((w) => w.id === box.id)!.kind, form, unitOf(p).fine);
      expect(inside(boardOf(p, side), box) && box.w >= min.w && box.h >= min.h).toBe(true);
      expect(boxes.slice(i + 1).some((other) => overlaps(box, other))).toBe(false);
    });
  }
}

/** The same rolls for the same seed (mulberry32). */
function dice(seed: number) {
  let a = seed | 0;
  const next = () => { a = (a + 0x6D2B79F5) | 0; let n = Math.imul(a ^ (a >>> 15), 1 | a); n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n; return ((n ^ (n >>> 14)) >>> 0) / 4294967296; };
  const below = (n: number) => Math.floor(next() * n);
  return { next, below, pick: <T,>(list: readonly T[]) => list[below(list.length)] };
}
const kinds = Object.keys(widgetCatalog) as WidgetKind[];

describe("a copy", () => {
  const full: [WidgetKind, PresetId][] = [["friends", "medium"], ["media", "medium"], ["discord", "medium"]];
  it("on a page of the other raster is as large as its original", () => {
    // The first page is full, so the copy goes to the second one, which counts half cells.
    const coarse = filled({ form: "phone", pages: [page("a", false), page("b", true)] }, "portrait", full), friends = first(coarse, "friends");
    const onFine = duplicateWidget(coarse, friends, "portrait")!, was = sizeOf(coarse, friends, "portrait");
    expect(onFine.page).toBe(1);
    expect(sizeOf(onFine.set, onFine.id, "portrait")).toEqual({ w: was.w * 2, h: was.h * 2 });
    sound(onFine.set);
    const fine = filled({ form: "phone", pages: [page("a", true), page("b", false)] }, "portrait", full), other = first(fine, "friends");
    const onCoarse = duplicateWidget(fine, other, "portrait")!, half = sizeOf(fine, other, "portrait");
    expect(onCoarse.page).toBe(1);
    expect(sizeOf(onCoarse.set, onCoarse.id, "portrait")).toEqual({ w: half.w / 2, h: half.h / 2 });
    sound(onCoarse.set);
  });
  it("of a card from before today's smallest sizes is a card one can read", () => {
    const tiny: Widget = { ...newWidget("media", 0, 0), w: 3, h: 2, portrait: { x: 0, y: 0, w: 3, h: 2 } };
    const twin = duplicateWidget({ form: "phone", pages: [{ id: "a", name: "a", widgets: [tiny] }] }, tiny.id, "portrait")!;
    expect(sizeOf(twin.set, tiny.id, "portrait")).toEqual({ w: 3, h: 2 });
    expect(sizeOf(twin.set, twin.id, "portrait")).toEqual(smallestSize("media", "phone"));
  });
});

describe("a change that changes nothing", () => {
  it("does not make a side that arranges itself the person's", () => {
    const start = four(), clock = first(start, "clock");
    const set = resizeTo(start, clock, "portrait", { w: 6, h: 2 })!;
    expect(set.pages[0].follow).toBe("landscape");
    for (const side of sides) for (const { id } of set.pages[0].widgets) {
      const own = placeOf(set.pages[0], widgetOf(set, id)!, side)!;
      expect(dropMove(set, id, 0, side, { place: own, others: boxesOf(set.pages[0], side, id) })).toBe(set);
      expect(resizeTo(set, id, side, own)).toBe(set);
    }
  });
});

describe("the side that follows", () => {
  it("keeps the large card large and is about as full as the page the person arranged", () => {
    const pages: [Form, Side, [WidgetKind, number, number, number, number][]][] = [
      ["tablet", "landscape", [["game", 0, 0, 9, 6], ["micmute", 9, 0, 2, 2]]],
      ["phone", "portrait", [["timer", 0, 0, 2, 2], ["calendar", 0, 2, 6, 8], ["windows", 0, 10, 6, 2]]],
      ["phone", "portrait", [["clock", 0, 0, 2, 2], ["micmute", 2, 0, 2, 2], ["media", 0, 2, 6, 7], ["volume", 0, 9, 3, 2]]],
      ["phone", "portrait", [["game", 0, 0, 6, 9], ["micmute", 0, 9, 2, 2]]],
    ];
    for (const [form, side, cards] of pages) {
      const widgets = cards.map(([kind, x, y, w, h]): Widget => ({ ...newWidget(kind, 0, 0), ...(side === "portrait" ? { portrait: { x, y, w, h } } : { x, y, w, h }) }));
      const mine = widgets.map((own) => (side === "portrait" ? own.portrait! : own)), boxes = arrangedFrom({ id: "a", name: "a", widgets }, form, otherSide(side), side)!;
      const theirs = widgets.map(({ id }) => boxes.find((box) => box.id === id)!), sum = (all: readonly Place[]) => all.reduce((cells, own) => cells + areaOf(own), 0);
      const large = mine.findIndex((own) => areaOf(own) === Math.max(...mine.map(areaOf))), name = cards.map(([kind]) => kind).join();
      expect(areaOf(theirs[large]), name).toBeGreaterThanOrEqual(areaOf(mine[large]) * .9);
      expect(sum(theirs), name).toBeGreaterThanOrEqual(sum(mine) - 6);
    }
  });
  it("keeps small small and large large on a page with little on it", () => {
    // A small card above a large one: the small one is not pulled along the whole edge, the large one not pressed beside it.
    const pages: [Form, Side, [WidgetKind, PresetId][]][] = [
      ["phone", "portrait", [["power", "small"], ["calendar", "large"]]], ["phone", "portrait", [["micmute", "small"], ["sensors", "medium"]]],
      ["tablet", "landscape", [["micmute", "small"], ["sensors", "medium"]]], ["tablet", "landscape", [["timer", "small"], ["notes", "medium"]]],
    ];
    for (const [form, side, cards] of pages) {
      const set = filled({ form, pages: [newPage(0, false)] }, side, cards), [small, large] = set.pages[0].widgets, other = otherSide(side), name = cards.join();
      const boxes = arrangedFrom(set.pages[0], form, other, side)!, cells = (id: string) => areaOf(boxes.find((box) => box.id === id)!);
      expect(cells(large.id), name).toBeGreaterThanOrEqual(areaOf(placeOf(set.pages[0], large, side)!) * .8);
      expect(cells(small.id), name).toBeLessThanOrEqual(areaOf(placeOf(set.pages[0], small, side)!) * 2);
    }
  });
  it("shows the small cards in their order, also where the largest one comes to the end", () => {
    const places: Place[] = [{ x: 0, y: 0, w: 2, h: 2 }, { x: 2, y: 0, w: 2, h: 2 }, { x: 0, y: 2, w: 6, h: 7 }, { x: 0, y: 9, w: 3, h: 2 }];
    const widgets = (["clock", "micmute", "media", "volume"] as const).map((kind, i): Widget => ({ ...newWidget(kind, 0, 0), portrait: places[i] }));
    const boxes = arrangedFrom({ id: "a", name: "a", widgets }, "phone", "landscape", "portrait")!, at = (i: number) => boxes.find((box) => box.id === widgets[i].id)!;
    expect(at(2).x + at(2).w).toBe(12);
    for (const [before, after] of [[0, 1], [1, 3]]) expect(at(after).y > at(before).y || (at(after).y === at(before).y && at(after).x > at(before).x)).toBe(true);
  });
});

describe("closing gaps", () => {
  it("is done after once, and touches nothing where there are none", () => {
    let full = 0, closed = 0;
    for (let seed = 1; seed <= 160; seed++) {
      const roll = dice(seed), form = roll.pick(["phone", "tablet"] as const), side = roll.pick(sides);
      let set: PageSet = { form, pages: [newPage(0, roll.next() < .4)] };
      for (let n = 2 + roll.below(9); n > 0; n--) { const added = addWidget(set, 0, { kind: roll.pick(kinds), preset: roll.pick(["small", "medium", "large"] as const) }, side); if (added?.page === 0) set = added.set; }
      if (seed % 3 === 0 && set.pages[0].widgets.length > 2) {
        // A gap where a card was, on a page arranged by hand.
        const { follow: _follow, ...byHand } = set.pages[0];
        set = removeWidget({ form, pages: [byHand] }, set.pages[0].widgets[0].id, side);
      }
      const board = boardOf(set.pages[0], side), taken = boxesOf(set.pages[0], side).reduce((sum, box) => sum + box.w * box.h, 0);
      const once = tidyPage(set, 0, side)!;
      expect(tidyPage(once, 0, side), `seed ${seed}`).toBe(once);
      if (taken === board.cols * board.rows) { full++; expect(once).toBe(set); }
      if (once !== set) closed++;
      sound(once);
    }
    expect(full).toBeGreaterThan(10);
    expect(closed).toBeGreaterThan(10);
  });
  it("on a side that arranges itself, and letting it do so again, changes nothing", () => {
    const start = four(), set = resizeTo(start, first(start, "clock"), "portrait", { w: 6, h: 2 })!;
    expect(set.pages[0].follow).toBe("landscape");
    expect(letPageFollow(set, 0, "landscape")).toBe(set);
    expect(tidyPage(set, 0, "landscape")).toBe(set);
  });
});

describe("a size", () => {
  const presets = ["small", "medium", "large"] as const, grips = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
  /** A card pulled to this size at each of its corners. */
  const pulled = (set: PageSet, id: string, side: Side, size: Size) => {
    const own = placeOf(set.pages[0], widgetOf(set, id)!, side)!;
    return grips.map(([left, top]) => planResize(set, id, side, { x: left ? own.x + own.w - size.w : own.x, y: top ? own.y + own.h - size.h : own.y, ...size })!);
  };
  it("a button gives can be had by pulling too, in one go or in two", () => {
    let once = 0, twice = 0;
    for (let seed = 1; seed <= 70; seed++) {
      const roll = dice(seed), form = roll.pick(["phone", "tablet"] as const), side = roll.pick(sides);
      let set: PageSet = { form, pages: [newPage(0, roll.next() < .3)] };
      for (let n = 2 + roll.below(6); n > 0; n--) { const added = addWidget(set, 0, { kind: roll.pick(kinds), preset: roll.pick(presets) }, side); if (added?.page === 0) set = added.set; }
      for (const { id, kind } of set.pages[0].widgets) for (const preset of presets) {
        const size = presetOf(kind, form, preset, !!set.pages[0].fine)[side], button = resizeTo(set, id, side, size), there = ({ place }: { place: Place }) => place.w === size.w && place.h === size.h;
        if (!button || button === set) continue;
        sound(button);
        const plans = pulled(set, id, side, size);
        if (plans.some(there)) { once++; continue; }
        expect(plans.some((plan) => pulled(dropMove(set, id, 0, side, plan)!, id, side, size).some(there)), `seed ${seed}: ${kind} ${preset}`).toBe(true);
        twice++;
      }
    }
    expect(once).toBeGreaterThan(400);
    expect(twice).toBeGreaterThan(5);
  });
  it("has room wherever the others fit around it at their smallest", () => {
    // The large card lies between two others that have to share the rows above it.
    const set = filled({ form: "phone", pages: [newPage(0, false)] }, "portrait", [["media", "medium"], ["game", "medium"], ["discord", "small"]]), game = first(set, "game");
    const size = presetOf("game", "phone", "large").portrait, next = resizeTo(set, game, "portrait", size)!;
    expect(sizeOf(next, game, "portrait")).toEqual(size);
    sound(next);
  });
});

describe("a plan", () => {
  const card = { kind: "micmute", preset: "small" } as const;
  it("from before another change of the page is refused, not dropped onto a card", () => {
    const start = addPage(four())!.set, clock = first(start, "clock"), raw = { x: 3, y: 9 };
    const moved = planMove(start, clock, 0, "portrait", raw)!, fresh = planNew(start, 0, card, "portrait", raw)!;
    const later = addWidget(start, 0, { kind: "volume", preset: "small" }, "portrait")!.set, gone = removeWidget(start, first(start, "media"), "portrait");
    for (const set of [later, gone]) {
      expect(dropMove(set, clock, 0, "portrait", moved)).toBeNull();
      expect(dropNew(set, 0, card, "portrait", fresh)).toBeNull();
    }
    // To another page: that one has changed since.
    const across = planMove(start, clock, 1, "portrait", { x: 0, y: 0 })!, taken = moveToPage(start, first(start, "sensors"), 1, "portrait")!;
    expect(dropMove(taken, clock, 1, "portrait", across)).toBeNull();
    expect(dropMove(start, clock, 1, "portrait", across)).not.toBeNull();
  });
});

describe("a page without a card", () => {
  it("is nobody's: what comes there arranges itself on the other side", () => {
    // From before the mark (both sides by hand), and one whose cards all left.
    const old: PageSet = { form: "phone", pages: [{ id: "a", name: "a", widgets: [] }] };
    expect(addWidget(old, 0, { kind: "clock" }, "portrait")!.set.pages[0].follow).toBe("both");
    const plan = planNew(old, 0, { kind: "clock" }, "portrait", { x: 0, y: 0 })!;
    expect(dropNew(old, 0, { kind: "clock" }, "portrait", plan)!.set.pages[0].follow).toBe("landscape");
    const one = dropNew(old, 0, { kind: "clock" }, "landscape", planNew(old, 0, { kind: "clock" }, "landscape", { x: 0, y: 0 })!)!;
    expect(one.set.pages[0].follow).toBe("portrait");
    expect(removeWidget(one.set, one.id, "portrait").pages[0]).toMatchObject({ widgets: [], follow: "both" });
    const byHand: PageSet = { form: "phone", pages: [{ id: "a", name: "a", widgets: [{ ...newWidget("clock", 0, 0), portrait: { x: 0, y: 0, w: 6, h: 3 } }] }, page("b", false)] };
    expect(moveToPage(byHand, byHand.pages[0].widgets[0].id, 1, "portrait")!.pages[0]).toMatchObject({ widgets: [], follow: "both" });
  });
});

/** A board cut into pieces of two cells and more each way, as people leave it: no hole anywhere. */
function pieces(roll: ReturnType<typeof dice>, board: Board, most: number): Box[] {
  const list: Place[] = [{ x: 0, y: 0, w: board.cols, h: board.rows }], out: Place[] = [];
  for (let p = list.pop(); p; p = list.pop()) {
    const across = p.w >= 4, down = p.h >= 4;
    if ((!across && !down) || (p.w * p.h <= most && roll.next() < .5)) { out.push(p); continue; }
    if (across && (!down || roll.next() < .5)) { const at = 2 + roll.below(p.w - 3); list.push({ ...p, w: at }, { ...p, x: p.x + at, w: p.w - at }); }
    else { const at = 2 + roll.below(p.h - 3); list.push({ ...p, h: at }, { ...p, y: p.y + at, h: p.h - at }); }
  }
  return out.map((p, i) => ({ id: `${i}`, ...p }));
}
const apart = (all: readonly Place[]) => all.every((a, i) => all.every((b, j) => j <= i || !overlaps(a, b)));

describe("room on a full board", () => {
  it("is found where the held card and all others need every cell between them", () => {
    const others: Box[] = [[0, 0, 3, 3], [3, 0, 4, 3], [0, 3, 4, 2], [4, 3, 5, 3], [9, 0, 2, 3], [9, 3, 3, 2]].map(([x, y, w, h], i) => ({ id: `${i}`, x, y, w, h }));
    const held = { x: 7, y: 0, w: 4, h: 2 }, board = boardOf(null, "landscape"), moved = makeRoom(board, others, held)!;
    expect(moved.map(({ id, w, h }) => ({ id, w, h }))).toEqual(others.map(({ id, w, h }) => ({ id, w, h })));
    expect(apart([held, ...moved]) && moved.every((p) => inside(board, p))).toBe(true);
  });
  it("is found for every place a card has in the mirror image of the page", () => {
    // Without a free cell the mirror image is often the only arrangement there is.
    for (let seed = 1; seed <= 250; seed++) for (const side of sides) {
      const roll = dice(seed), board = boardOf(null, side), all = pieces(roll, board, 14), across = roll.next() < .5;
      const mirrored = (p: Box): Box => (across ? { ...p, x: board.cols - p.x - p.w } : { ...p, y: board.rows - p.y - p.h });
      const card = all[roll.below(all.length)], others = all.filter((p) => p !== card), held = mirrored(card);
      const moved = makeRoom(board, others, held, card);
      expect(moved, `seed ${seed} ${side}`).not.toBeNull();
      expect(moved!.map((p) => [p.id, p.w, p.h])).toEqual(others.map((p) => [p.id, p.w, p.h]));
      expect(apart([held, ...moved!]) && moved!.every((p) => inside(board, p))).toBe(true);
    }
  });
  it("a card held between the places it can have takes the nearest one", () => {
    // Eight equal cards fill the page: held in the middle of four of them there is no place right beside the hand.
    const [own, ...others] = Array.from({ length: 8 }, (_, i): Box => ({ id: `${i}`, x: i % 2 * 3, y: Math.floor(i / 2) * 3, w: 3, h: 3 })), board = boardOf(null, "portrait"), held = { ...own, x: 1.4, y: 4.6 };
    expect(land(board, others, held, own)).toBeNull();
    const found = land(board, others, held, own, undefined, patience(), FAR)!;
    expect(found.place).toEqual({ x: 0, y: 6, w: 3, h: 3 });
    // The two change places, the others stay.
    expect(found.others).toEqual(others.map((card) => (card.id === "4" ? { ...card, x: 0, y: 0 } : card)));
  });
  it("on its own page a card is nearly never told that there is no room", () => {
    let asked = 0, none = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const roll = dice(seed), side = roll.pick(sides), fine = roll.next() < .3;
      let set: PageSet = { form: roll.pick(["phone", "tablet"] as const), pages: [newPage(0, fine)] };
      for (let n = 3 + roll.below(9); n > 0; n--) { const added = addWidget(set, 0, { kind: roll.pick(kinds), preset: roll.pick(["small", "medium", "large"] as const) }, side); if (added?.page === 0) set = added.set; }
      const board = boardOf(set.pages[0], side), step = board.factor / 2, widget = roll.pick(set.pages[0].widgets), own = placeOf(set.pages[0], widget, side)!;
      for (let y = 0; y + own.h <= board.rows; y += step) for (let x = 0; x + own.w <= board.cols; x += step) {
        const plan = planMove(set, widget.id, 0, side, { x, y });
        asked++;
        if (!plan) { none++; continue; }
        // Never further off than a gap is looked for, and nothing lies on anything.
        expect(Math.hypot(plan.place.x - x, plan.place.y - y) / board.factor, `seed ${seed}: ${x}, ${y}`).toBeLessThanOrEqual(4);
        expect(apart([plan.place, ...plan.others]) && plan.others.every((p) => inside(board, p))).toBe(true);
      }
    }
    expect(asked).toBeGreaterThan(1500);
    expect(none / asked).toBeLessThan(.03);
  });
  it("a pulled card gets the largest size its edges can have, not one that merely fits", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const roll = dice(seed), board = boardOf(null, "landscape"), all = pieces(roll, board, 10).filter((_, i) => i % 4 !== 3), own = all[roll.below(all.length)];
      const others = all.filter((p) => p !== own), keep = (box: Box) => ({ w: box.w, h: box.h }), want = { ...own, w: own.w + 1 + roll.below(4), h: own.h + 1 + roll.below(3) };
      const got = stretch(board, others, own, want, own, keep), near = (p: { w: number; h: number }) => Math.abs(p.w - want.w) + Math.abs(p.h - want.h);
      expect(apart([got.place, ...got.others]) && inside(board, got.place)).toBe(true);
      // No size nearer to the wanted one has room.
      for (let w = own.w; w <= want.w; w++) for (let h = own.h; h <= want.h; h++)
        if (near({ w, h }) < near(got.place)) expect(makeRoom(board, others, { ...own, w, h }, own), `seed ${seed}: ${w}x${h}`).toBeNull();
    }
  });
});
