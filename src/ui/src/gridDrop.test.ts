// Where a dragged card goes on a page of the PC (gridDrop.ts): what the pointer aims at, changing places in the middle of a
// card, coming in at its edge, free cells. Then thousands of random pages in every raster: never two cards on one cell, none
// off the page, none below its smallest size, none lost.
import { describe, expect, it } from "vitest";
import { aimAt, BESIDE, planAt, sound, stripOf, swapBlocked, type Aim, type Plan, type Point, type Start } from "./gridDrop";
import { overlaps, samePlace } from "./devices/layout/reflow";
import type { Board, Box, Size } from "./devices/layout/types";
import { random, type Random } from "./test/randomLayouts";

const fine: Board = { cols: 24, rows: 12, factor: 2 }, cell: Size = { w: 50, h: 50 };
const box = (id: string, x: number, y: number, w: number, h: number): Box => ({ id, x, y, w, h });
const startOf = (board: Board, held: string, boxes: Box[], least: Record<string, Size> = {}): Start => ({
  board, card: boxes.find((b) => b.id === held)!, others: boxes.filter((b) => b.id !== held), least: (id) => least[id] ?? { w: 1, h: 1 },
});
/** Held in its middle over a point (cells). */
const at = (start: Start, point: Point, last?: Aim | null) => {
  const aim = aimAt(start, cell, point, last), plan = planAt(start, aim, point, { x: point.x - start.card.w / 2, y: point.y - start.card.h / 2 });
  expect(sound(start, plan), JSON.stringify(plan)).toBe(true);
  return { aim, plan };
};
const middle = ({ x, y, w, h }: Box): Point => ({ x: x + w / 2, y: y + h / 2 });
/** The places by id. */
const places = (start: Start, plan: Plan) => Object.fromEntries([{ id: start.card.id, ...plan.card }, ...plan.others].map((b) => [b.id, [b.x, b.y, b.w, b.h]]));

describe("what the pointer aims at", () => {
  // 300 × 200 px: strips of 44 px at the sides and at the top and bottom.
  const start = startOf(fine, "held", [box("held", 18, 0, 4, 4), box("a", 0, 0, 6, 4), box("b", 6, 0, 6, 4)]);
  const aim = (x: number, y: number, last?: Aim | null) => aimAt(start, cell, { x: x / 50, y: y / 50 }, last);

  it("is the middle of a card, or the nearest of its edges within a narrow strip", () => {
    expect(aim(150, 100)).toEqual({ at: "middle", id: "a" });
    expect(aim(20, 100)).toEqual({ at: "edge", id: "a", edge: "left" });
    expect(aim(280, 100)).toEqual({ at: "edge", id: "a", edge: "right" });
    expect(aim(150, 20)).toEqual({ at: "edge", id: "a", edge: "top" });
    expect(aim(150, 180)).toEqual({ at: "edge", id: "a", edge: "bottom" });
    // In a corner the nearer edge.
    expect(aim(10, 30)).toMatchObject({ edge: "left" });
    expect(aim(30, 10)).toMatchObject({ edge: "top" });
  });

  it("keeps the middle the larger part of a side, from the smallest cards to the largest", () => {
    expect([1200, 200, 100, 60, 40, 20].map((side) => Math.round(stripOf(side)))).toEqual([44, 44, 22, 14, 10, 5]);
    for (let side = 10; side < 1500; side += 7) expect(stripOf(side) * 2).toBeLessThanOrEqual(side / 2);
  });

  it("does not flicker where two aims meet: a few px beyond the border the last one still counts", () => {
    const middleOfA = aim(150, 100), edge = aim(43, 100);
    expect(edge).toMatchObject({ edge: "left" });
    expect(aim(46, 100)).toEqual(middleOfA);
    expect(aim(46, 100, edge)).toEqual(edge);
    expect(aim(43, 100, middleOfA)).toEqual(middleOfA);
    expect(aim(52, 100, edge)).toEqual(middleOfA);
    expect(aim(37, 100, middleOfA)).toEqual(edge);
    // From one card to the next one, too.
    const right = aim(298, 100);
    expect(aim(303, 100, right)).toEqual(right);
    expect(aim(303, 100)).toEqual({ at: "edge", id: "b", edge: "left" });
    expect(aim(308, 100, right)).toEqual({ at: "edge", id: "b", edge: "left" });
  });

  it("is free where no card lies and on the place the card came from; beside the page nothing", () => {
    expect(aim(700, 400)).toEqual({ at: "open" });
    expect(aim(1000, 100)).toEqual({ at: "open" });
    expect(aim(-BESIDE + 2, 100)).toMatchObject({ at: "edge", id: "a", edge: "left" });
    expect(aim(-BESIDE - 2, 100)).toEqual({ at: "away" });
    expect(aim(700, 600 + BESIDE + 2)).toEqual({ at: "away" });
  });
});

describe("over the middle of another card", () => {
  // The full page every profile starts with.
  const page = [box("clock", 0, 0, 8, 6), box("media", 8, 0, 8, 6), box("shortcuts", 16, 0, 8, 6), box("sensors", 0, 6, 12, 6), box("controls", 12, 6, 12, 6)];

  it("a small card and a large one change places and sizes, both ways, and nothing else moves", () => {
    for (const [held, other] of [["clock", "controls"], ["controls", "clock"]]) {
      const start = startOf(fine, held, page), target = page.find((b) => b.id === other)!, { aim, plan } = at(start, middle(target));
      expect(aim).toEqual({ at: "middle", id: other });
      expect(plan).toMatchObject({ kind: "swap", id: other, target: { x: target.x, y: target.y, w: target.w, h: target.h } });
      expect(places(start, plan)).toEqual({ clock: [12, 6, 12, 6], controls: [0, 0, 8, 6], media: [8, 0, 8, 6], shortcuts: [16, 0, 8, 6], sensors: [0, 6, 12, 6] });
      for (const card of start.others) if (card.id !== other) expect(plan.others).toContain(card);
    }
  });

  it("twice is the page as it was", () => {
    const start = startOf(fine, "clock", page), { plan } = at(start, middle(page[4]));
    const again = startOf(fine, "clock", [{ id: "clock", ...plan.card }, ...plan.others]), back = at(again, middle(again.others.find((b) => b.id === "controls")!)).plan;
    expect(places(again, back)).toEqual(Object.fromEntries(page.map((b) => [b.id, [b.x, b.y, b.w, b.h]])));
  });

  // A wide card that may not get narrow, over a row of four small ones; beside them a high card over a flat one.
  const rows = [box("clock", 0, 0, 8, 4), box("weather", 8, 0, 8, 4), box("sensors", 0, 4, 16, 4), box("one", 0, 8, 4, 4), box("two", 4, 8, 4, 4), box("three", 8, 8, 4, 4), box("four", 12, 8, 4, 4), box("talk", 16, 0, 8, 8), box("limits", 16, 8, 8, 4)];
  const wide: Record<string, Size> = { sensors: { w: 10, h: 4 }, talk: { w: 6, h: 6 } };

  it("where the sizes do not fit, both keep theirs: the wide card and the row of small ones change sides", () => {
    for (const [held, over] of [["one", "sensors"], ["three", "sensors"], ["sensors", "one"], ["sensors", "three"]]) {
      const start = startOf(fine, held, rows, wide), { plan } = at(start, middle(rows.find((b) => b.id === over)!)), after = places(start, plan);
      expect(plan.kind, `${held} on ${over}`).toBe("insert");
      expect(after).toMatchObject({ sensors: [0, 8, 16, 4], clock: [0, 0, 8, 4], weather: [8, 0, 8, 4], talk: [16, 0, 8, 8], limits: [16, 8, 8, 4] });
      expect(["one", "two", "three", "four"].map((id) => after[id]).sort((a, b) => a[0] - b[0])).toEqual([[0, 4, 4, 4], [4, 4, 4, 4], [8, 4, 4, 4], [12, 4, 4, 4]]);
      // The small ones keep their order unless one of them is in the hand.
      if (held === "sensors") expect(after).toMatchObject({ one: [0, 4, 4, 4], two: [4, 4, 4, 4], three: [8, 4, 4, 4], four: [12, 4, 4, 4] });
    }
    // One above the other: the flat one goes on top, the high one down.
    for (const [held, over] of [["limits", "talk"], ["talk", "limits"]]) {
      const start = startOf(fine, held, rows, wide), { plan } = at(start, middle(rows.find((b) => b.id === over)!));
      expect(places(start, plan)).toMatchObject({ limits: [16, 0, 8, 4], talk: [16, 4, 8, 8], sensors: [0, 4, 16, 4] });
    }
  });

  it("stays as it is where one of the two would get smaller than it may be and the page has no room either way, and names that one", () => {
    // Only both rows as a whole could change sides: more cards than may move for one.
    const crowd = [box("a", 0, 0, 4, 6), box("b", 4, 0, 4, 6), box("c", 8, 0, 4, 6), box("d", 12, 0, 4, 6), box("e", 16, 0, 8, 6), box("f", 0, 6, 10, 6), box("long", 10, 6, 14, 6)], least = { long: { w: 12, h: 6 } };
    const start = startOf(fine, "a", crowd, least);
    expect(at(start, middle(crowd[6])).plan).toEqual({ kind: "small", id: "long", card: { x: 0, y: 0, w: 4, h: 6 }, others: start.others, target: { x: 10, y: 6, w: 14, h: 6 } });
    // The other way round it is the card in the hand.
    expect(at(startOf(fine, "long", crowd, least), middle(crowd[0])).plan).toMatchObject({ kind: "small", id: "long", card: { x: 10, y: 6 } });
    expect(swapBlocked(page[0], page[4], () => ({ w: 8, h: 6 }))).toBeNull();
    expect(swapBlocked(page[0], page[4], (id) => (id === "clock" ? { w: 4, h: 7 } : { w: 1, h: 1 }))).toBe("clock");
  });
});

describe("over the edge of another card", () => {
  const row = [box("a", 0, 0, 8, 12), box("b", 8, 0, 8, 12), box("c", 16, 0, 8, 12)];

  it("comes in there at its own size, and the others move up in their order", () => {
    const start = startOf(fine, "a", row);
    expect(places(start, at(start, { x: 23.8, y: 6 }).plan)).toEqual({ b: [0, 0, 8, 12], c: [8, 0, 8, 12], a: [16, 0, 8, 12] });
    // Between two cards it is the same from both sides.
    for (const x of [15.7, 16.3]) expect(places(start, at(start, { x, y: 6 }).plan)).toEqual({ b: [0, 0, 8, 12], a: [8, 0, 8, 12], c: [16, 0, 8, 12] });
    // Beside its own place nothing changes.
    expect(at(start, { x: 8.3, y: 6 }).plan).toMatchObject({ kind: "stay", card: { x: 0, y: 0, w: 8, h: 12 } });
  });

  it("keeps cards of different sizes at their sizes", () => {
    const page = [box("wide", 0, 0, 12, 12), box("b", 12, 0, 8, 12), box("c", 20, 0, 4, 12)], start = startOf(fine, "wide", page);
    expect(places(start, at(start, { x: 19.8, y: 6 }).plan)).toEqual({ b: [0, 0, 8, 12], wide: [8, 0, 12, 12], c: [20, 0, 4, 12] });
    expect(places(start, at(start, { x: 23.9, y: 6 }).plan)).toEqual({ b: [0, 0, 8, 12], c: [8, 0, 4, 12], wide: [12, 0, 12, 12] });
  });

  it("sends the card that has to go to the place that got free, where a row has no room", () => {
    const page = [box("a", 0, 0, 12, 6), box("b", 12, 0, 12, 6), box("c", 0, 6, 12, 6), box("d", 12, 6, 12, 6)], start = startOf(fine, "a", page);
    // Beside "d": "c" goes up where the card came from.
    expect(places(start, at(start, { x: 12.2, y: 9 }).plan)).toEqual({ a: [0, 6, 12, 6], b: [12, 0, 12, 6], c: [0, 0, 12, 6], d: [12, 6, 12, 6] });
  });

  it("goes on top or below where two cards side by side are wider than the page", () => {
    const upright: Board = { cols: 12, rows: 24, factor: 2 }, page = [box("a", 0, 0, 12, 8), box("b", 0, 8, 12, 8), box("c", 0, 16, 12, 8)], start = startOf(upright, "a", page);
    expect(places(start, at(start, { x: 11.9, y: 22 }).plan)).toEqual({ b: [0, 0, 12, 8], c: [0, 8, 12, 8], a: [0, 16, 12, 8] });
    expect(places(start, at(start, { x: .1, y: 18 }).plan)).toEqual({ b: [0, 0, 12, 8], a: [0, 8, 12, 8], c: [0, 16, 12, 8] });
  });

  // No other arrangement of these sizes has "a" between "b" and "c": every row is full in one way only.
  const odd = [box("a", 0, 6, 6, 6), box("b", 0, 0, 10, 6), box("c", 10, 0, 10, 6), box("d", 20, 0, 4, 6), box("e", 6, 6, 18, 6)];

  it("makes the others smaller only where nothing else helps, all a little", () => {
    const start = startOf(fine, "a", odd), { plan } = at(start, { x: 10.2, y: 3 });
    expect(places(start, plan)).toEqual({ b: [0, 0, 7, 6], a: [7, 0, 6, 6], c: [13, 0, 8, 6], d: [21, 0, 3, 6], e: [6, 6, 18, 6] });
  });

  it("says that there is no room instead of going below a smallest size or taking the page apart", () => {
    const large = [box("a", 0, 6, 10, 6), box("b", 0, 0, 12, 6), box("c", 12, 0, 12, 6), box("e", 10, 6, 14, 6)];
    for (const start of [startOf(fine, "a", odd, { b: { w: 10, h: 6 }, c: { w: 9, h: 6 }, d: { w: 4, h: 6 } }), startOf(fine, "a", large)]) {
      const { plan } = at(start, { x: start.others[1].x + .2, y: 3 });
      expect(plan).toMatchObject({ kind: "full", card: { x: 0, y: 6, w: start.card.w, h: 6 } });
      expect(plan.others).toBe(start.others);
    }
  });
});

describe("over free cells", () => {
  const page = [box("a", 0, 0, 6, 6), box("b", 12, 0, 6, 6)];

  it("lands there, nothing else moves, and always under the pointer", () => {
    const start = startOf(fine, "a", page), { plan } = at(start, { x: 9.2, y: 9.1 });
    expect(plan).toMatchObject({ kind: "move", card: { x: 6, y: 6, w: 6, h: 6 } });
    expect(plan.others).toBe(start.others);
    // Held by its corner close to another card: the nearest free place, not on top of it.
    const point = { x: 11, y: 1 }, near = planAt(start, aimAt(start, cell, point), point, { x: 10.8, y: .8 });
    expect(near).toMatchObject({ kind: "move", card: { x: 6, y: 1 } });
  });

  it("a small step over its own old place counts, letting go where it was changes nothing", () => {
    const start = startOf(fine, "a", page);
    expect(planAt(start, { at: "open" }, { x: 4, y: 3 }, { x: 1.1, y: .2 })).toMatchObject({ kind: "move", card: { x: 1, y: 0, w: 6, h: 6 } });
    expect(planAt(start, { at: "open" }, { x: 3, y: 3 }, { x: .3, y: -.4 })).toMatchObject({ kind: "stay", card: { x: 0, y: 0, w: 6, h: 6 } });
    expect(planAt(start, { at: "away" }, { x: -5, y: 3 }, { x: -8, y: 0 })).toMatchObject({ kind: "stay" });
  });

  it("too few for it: the cards around them make room", () => {
    const start = startOf(fine, "a", [box("a", 0, 0, 8, 12), box("b", 8, 0, 8, 12), box("c", 18, 0, 6, 12)]), { aim, plan } = at(start, { x: 17, y: 6 });
    expect(aim).toEqual({ at: "open" });
    // Between the two, and "b" goes only as far as it has to.
    expect(places(start, plan)).toEqual({ b: [2, 0, 8, 12], a: [10, 0, 8, 12], c: [18, 0, 6, 12] });
  });
});

describe("any page", () => {
  const boards: { name: string; board: Board; cell: Size; smallest: Size }[] = [
    { name: "24 × 12", board: { cols: 24, rows: 12, factor: 2 }, cell: { w: 52, h: 48 }, smallest: { w: 2, h: 2 } },
    { name: "12 × 24 upright", board: { cols: 12, rows: 24, factor: 2 }, cell: { w: 60, h: 52 }, smallest: { w: 2, h: 2 } },
    { name: "12 × 6", board: { cols: 12, rows: 6, factor: 1 }, cell: { w: 104, h: 96 }, smallest: { w: 1, h: 1 } },
    { name: "6 × 6", board: { cols: 6, rows: 6, factor: 1 }, cell: { w: 208, h: 96 }, smallest: { w: 1, h: 1 } },
    { name: "6 × 12 upright", board: { cols: 6, rows: 12, factor: 1 }, cell: { w: 120, h: 104 }, smallest: { w: 1, h: 1 } },
  ];
  /** Cut into cards like a full page, some of them taken out again; or cards wherever there is room. */
  function randomBoxes(next: Random, board: Board, smallest: Size, most: number): Box[] {
    const cut = [box("0", 0, 0, board.cols, board.rows)];
    for (let tries = 0; tries < 200 && cut.length < most; tries++) {
      const own = cut[next(cut.length)], wide = next(2) === 0, side = wide ? own.w : own.h, min = wide ? smallest.w : smallest.h;
      if (side < 2 * min) continue;
      const part = min + next(side - 2 * min + 1), rest = wide ? box("", own.x + part, own.y, own.w - part, own.h) : box("", own.x, own.y + part, own.w, own.h - part);
      Object.assign(own, wide ? { w: part } : { h: part }); cut.push(rest);
    }
    const holes = next(3) === 0 ? 0 : next(4);
    return cut.slice(0, Math.max(2, cut.length - holes)).map((own, i) => ({ ...own, id: String(i) }));
  }
  const check = ({ board, cell, smallest }: (typeof boards)[number], seed: number, most: number, points: number) => {
    const next = random(seed), boxes = randomBoxes(next, board, smallest, 2 + next(most - 1)), kinds = new Set<string>();
    const least = new Map(boxes.map((own) => [own.id, { w: Math.max(1, own.w - next(own.w)), h: Math.max(1, own.h - next(own.h)) }]));
    const card = boxes[next(boxes.length)], start: Start = { board, card, others: boxes.filter((own) => own !== card), least: (id) => least.get(id)! };
    const before = JSON.stringify(boxes), grab = { x: next(card.w * 10) / 10, y: next(card.h * 10) / 10 };
    let last: Aim | null = null, note = "";
    // expect() for every single fact takes longer than all the answers.
    const holds = (fact: boolean, what: string) => { if (!fact) throw new Error(`${note}: ${what}`); };
    for (let i = 0; i < points; i++) {
      const point = { x: next(board.cols * 20) / 20, y: next(board.rows * 20) / 20 }, corner = { x: point.x - grab.x, y: point.y - grab.y };
      note = `seed ${seed} at ${point.x},${point.y}`;
      const aim: Aim = aimAt(start, cell, point, last), plan = planAt(start, aim, point, corner), still = plan.others.every((own, k) => samePlace(own, start.others[k]));
      kinds.add(plan.kind);
      holds(sound(start, plan), "cannot be saved");
      holds(JSON.stringify(planAt(start, aim, point, corner)) === JSON.stringify(plan), "another answer to the same question");
      holds(plan.kind === "swap" || (plan.card.w === card.w && plan.card.h === card.h), "the card in the hand has another size");
      if (plan.kind === "stay" || plan.kind === "small" || plan.kind === "full") holds(still && samePlace(plan.card, card), "something changed");
      if (plan.kind === "move") holds(still && !samePlace(plan.card, card), "not only the card in the hand moved");
      if (aim.at === "middle") {
        const over = start.others.find((own) => own.id === aim.id)!, blocked = swapBlocked(card, over, start.least) !== null;
        holds(blocked ? plan.kind === "small" || plan.kind === "insert" : plan.kind === "swap", "no swap in the middle");
        if (plan.kind === "insert") holds(overlaps(plan.card, over) && plan.others.every((own, k) => own.w === start.others[k].w && own.h === start.others[k].h), "not at that card, or another size");
      }
      if (plan.kind === "swap") {
        const again: Start = { ...start, card: { id: card.id, ...plan.card }, others: plan.others }, back = planAt(again, aim, point, corner);
        holds(back.kind === "swap" && samePlace(back.card, card) && back.others.every((own, k) => own.id === start.others[k].id && samePlace(own, start.others[k])), "twice is not the start");
      }
      last = aim;
    }
    // The page it began with is not touched.
    holds(JSON.stringify(boxes) === before, "the start changed");
    return kinds;
  };

  it.each(boards)("$name: every answer is a page that can be saved", (raster) => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 260; seed++) for (const kind of check(raster, seed, raster.board.factor === 2 ? 14 : 9, 14)) kinds.add(kind);
    // Everything that can happen did happen.
    expect([...kinds].sort()).toEqual(["full", "insert", "move", "small", "stay", "swap"]);
  });

  it("thirty cards are answered while the hand moves", () => {
    const raster = boards[0], times: number[] = [];
    // What a plan costs, not how long Windows let this worker wait meanwhile: of three times the same plan the shortest counts. A plan
    // that is really too slow is so all three times.
    const cost = (plan: () => void) => Math.min(...[0, 0, 0].map(() => { const began = performance.now(); plan(); return performance.now() - began; }));
    for (let seed = 1; seed <= 60; seed++) {
      const next = random(seed), boxes = randomBoxes(next, raster.board, raster.smallest, 30), card = boxes[next(boxes.length)];
      // Every other page: no card may get smaller, so no two of different sizes change places and all others make room.
      const own = new Map(boxes.map(({ id, w, h }) => [id, { w, h }])), start: Start = { board: raster.board, card, others: boxes.filter((one) => one !== card), least: (id) => (seed % 2 ? { w: 2, h: 2 } : own.get(id)!) };
      for (let i = 0; i < 12; i++) {
        const point = { x: next(480) / 20, y: next(240) / 20 }, corner = { x: point.x - card.w / 2, y: point.y - card.h / 2 };
        times.push(cost(() => planAt(start, aimAt(start, raster.cell, point), point, corner)));
      }
    }
    times.sort((a, b) => a - b);
    // About 8 ms at most on a usual PC; the bound leaves room for a busy one.
    expect(times[Math.floor(times.length * .98)]).toBeLessThan(30);
    if (process.env.GRID_DROP_TIMES) process.stdout.write(`median ${times[times.length >> 1].toFixed(2)} ms, 98 % ${times[Math.floor(times.length * .98)].toFixed(2)} ms, most ${times[times.length - 1].toFixed(2)} ms\n`);
  });

  it("no two cards ever share a cell in the check itself", () => {
    const start = startOf(fine, "a", [box("a", 0, 0, 4, 4), box("b", 4, 0, 4, 4)]);
    expect(overlaps(start.card, start.others[0])).toBe(false);
    expect(sound(start, { card: { x: 2, y: 0, w: 4, h: 4 }, others: start.others })).toBe(false);
    expect(sound(start, { card: { x: 21, y: 0, w: 4, h: 4 }, others: start.others })).toBe(false);
    expect(sound(start, { card: start.card, others: [] })).toBe(false);
    expect(sound(startOf(fine, "a", [box("a", 0, 0, 4, 4), box("b", 4, 0, 4, 4)], { b: { w: 3, h: 3 } }), { card: start.card, others: [box("b", 4, 0, 2, 4)] })).toBe(false);
  });
});