// The sizes of the Gaming page for every screen it stands on: nothing is wider or higher than its box, the number is the largest thing, the
// people never stand on the words, and more room never makes anything smaller.
import { describe, expect, it } from "vitest";
import { keyGrid, linesOf, stagePlan, type PartNeed, type Stage, type StageAsk } from "./stage";

const DIGIT = .555, TALL = .74;
const boxes: [string, number, number][] = [["800 × 480", 780, 396], ["1024 × 600", 1004, 510], ["1280 × 720", 1252, 614], ["1280 × 800", 1252, 693], ["1920 × 1080", 1884, 960], ["1920 × 480", 1900, 396], ["phone", 369, 712], ["small phone", 344, 540], ["phone across", 720, 316], ["tablet", 1156, 720], ["tablet upright", 796, 1080], ["screen upright", 1056, 1810], ["480 × 800", 460, 702], ["600 × 1024", 580, 926], ["800 × 1280", 772, 1166], ["480 × 1920", 460, 1822], ["phone across, small", 700, 296]];
const ask = (width: number, height: number, more: Partial<StageAsk> = {}): StageAsk => ({ width, height, text: 1, game: true, digits: 3, words: 5, people: 0, ...more });
/** The right edge of the number with the words beside it, and the left edge of the people. */
const edges = ({ side, mega, unit, word, face, gap, shown, form }: Stage, { width, digits, words, people }: StageAsk) => ({
  words: form === "wide" ? side + mega * digits * DIGIT + 22 + Math.max(unit * 2, word * words) : side + unit * 2,
  people: width - side - (shown + (shown < people ? 1 : 0)) * (face + gap) + gap,
});

describe("the sizes", () => {
  it.each(boxes)("fit into %s with every number, text size and call", (_, width, height) => {
    for (const text of [.8, 1, 1.4]) for (const digits of [1, 2, 3, 4]) for (const people of [0, 1, 4, 9, 25]) for (const words of [5, 9.4]) {
      const asked = ask(width, height, { text, digits, people, words }), stage = stagePlan(asked), at = `${text} ${digits} digits ${people} people`;
      expect(stage.head + stage.land + stage.ground, at).toBeLessThan(height);
      const row = height - stage.head - stage.land - stage.ground;
      expect(stage.mega, at).toBeGreaterThanOrEqual(48);
      // On a flat screen the number may reach a little into the line of the game's name.
      expect(stage.mega * TALL, at).toBeLessThanOrEqual(Math.max(row + 20, 48));
      const { words: right, people: left } = edges(stage, asked);
      expect(stage.side + stage.mega * digits * DIGIT, at).toBeLessThanOrEqual(width);
      if (people) { expect(left, at).toBeGreaterThanOrEqual(right - 1); expect(stage.face, at).toBeGreaterThanOrEqual(34); expect(stage.shown, at).toBeGreaterThanOrEqual(1); }
      expect(right, at).toBeLessThanOrEqual(width);
    }
  });

  it("are those of the chosen pictures", () => {
    const pc = stagePlan(ask(1252, 693, { people: 4 }));
    expect(pc).toMatchObject({ form: "wide", low: false, shown: 4 });
    expect([pc.head, pc.land, pc.ground, pc.mega, pc.face].map(Math.round)).toEqual([76, 176, 184, 236, 86]);
    // The values stand together, each as wide as its words; the keys are large tiles beside them (they were 56 px).
    expect([pc.pair, pc.keyWide, pc.keyHigh, pc.keyRows].map(Math.round)).toEqual([84, 125, 117, 1]);
    expect(pc.cols.map(Math.round)).toEqual([207, 179, 179]);
    expect(stagePlan(ask(1252, 693, { people: 9 })).shown).toBe(9);
    const phone = stagePlan(ask(369, 712, { people: 4 }));
    expect(phone).toMatchObject({ form: "tall", shown: 4 });
    expect(phone.mega).toBeGreaterThan(125);
    expect(stagePlan(ask(369, 712, { people: 9 })).shown).toBeLessThan(6);
  });

  it("without a game the covers have a good part of the page, on a flat screen as well", () => {
    for (const [, w, h] of boxes) { const { ground, covers, form } = stagePlan(ask(w, h, { game: false })); expect((form === "tall" ? covers : ground) / h, `${w} × ${h}`).toBeGreaterThan(form === "tall" ? .2 : .32); }
  });
  /** What a part of the PC needs: its name, its number and its facts below each other, or (a row) the number beside the two others. */
  const needsHigh = ({ pair, label, small }: Stage, row = false) => row ? Math.max(pair * 1.02, label * 1.2 + small * 1.3) : label * 1.2 + pair * 1.02 + small * 1.3;
  const german: PartNeed[] = [{ name: 5.4, facts: 12.2, least: 8.6 }, { name: 4.7, facts: 9.4, least: 4.2 }, { name: 2.2, facts: 7.8, least: 3.4 }], english = german.map((need, i) => (i ? need : { ...need, name: 6.4 }));
  const keys: [number, number][] = [[4, 0], [3, 1], [3, 0]];
  /** What the ground is wide inside its edges. */
  const inside = ({ side, form }: Stage, width: number) => width - side * (form === "wide" ? 1.72 : 2), sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
  it.each(boxes)("the parts of the PC and the keys have room on %s, a finger on every key", (_, width, height) => {
    for (const text of [.8, 1, 1.4]) for (const parts of [1, 2, 3]) for (const look of [undefined, "bars", "graph"] as const) for (const [squares, named] of keys) for (const needs of [german, english]) {
      const plan = stagePlan(ask(width, height, { text, parts, look, squares, named, needs, people: 4 })), at = `${text} ${parts} ${look} ${squares}+${named} ${needs[0].name}`, bar = look === "bars" ? 5 : 0;
      expect(plan.key, at).toBeGreaterThanOrEqual(height < 350 ? 44 : 48);
      // The frame rate stays the largest number.
      expect(plan.mega, at).toBeGreaterThan(plan.pair);
      if (plan.form === "wide") {
        // Every name, without its sign where there is little room, "100 %" and the shortest facts stand in their part.
        plan.cols.forEach((col, i) => expect(Math.max(plan.label * (needs[i].name + (plan.bare ? 0 : 1.9)), plan.pair * 2.1, plan.small * needs[i].least), `${at} part ${i}`).toBeLessThanOrEqual(col));
        expect(sum(plan.cols) + parts * plan.between + plan.row, at).toBeLessThanOrEqual(inside(plan, width) + .5);
        expect(needs.length && needsHigh(plan) + bar - (plan.facts === "beside" ? plan.small * 1.3 : 0), at).toBeLessThanOrEqual(plan.ground * .86 + .5);
        if (plan.facts === "beside") expect(plan.pair * 2.06 + plan.small * 11.5, at).toBeLessThan(plan.cols[0]);
        expect(plan.keyRows * (plan.keyHigh + plan.keyGap) - plan.keyGap + plan.note + plan.small * 1.3, at).toBeLessThanOrEqual(plan.ground * .86 + .5);
      } else {
        expect(plan.label * (needs[0].name + (plan.bare ? 0 : 1.9)) + (plan.band === "rows" ? plan.pair * 2 : 0), at).toBeLessThanOrEqual(plan.part);
        expect(plan.pair * 2, at).toBeLessThanOrEqual(plan.part);
        expect(plan.pair, at).toBeGreaterThanOrEqual(30);
        const { band } = plan, block = band === "cols" ? needsHigh(plan) + bar : band === "halves" ? needsHigh(plan) + needsHigh(plan, true) + 2 * bar + 14 : parts * (needsHigh(plan, true) + bar) + (parts - 1) * 18;
        expect(block + (band === "rows" ? 18 : 14) + plan.keyRows * (plan.keyHigh + plan.keyGap) - plan.keyGap + 5 + plan.small * 1.3 + 26, at).toBeLessThanOrEqual(plan.ground + .5);
        expect(plan.row, at).toBeLessThanOrEqual(inside(plan, width) + .5);
      }
    }
  });
  it("the values stand together and the keys have all the rest of the ground", () => {
    for (const [name, width, height] of boxes) for (const text of [.8, 1, 1.4]) for (const look of [undefined, "bars"] as const) for (const [squares, named] of keys) {
      const plan = stagePlan(ask(width, height, { text, look, squares, named, people: 4 })), at = `${name} ${text} ${look} ${squares}+${named}`;
      // (Only on the long flat bar, where a key is as broad as it may be, a part of it goes between the values.)
      expect((sum(plan.cols) + plan.row) / inside(plan, width), at).toBeGreaterThan(width > height * 4 ? .72 : .85);
      if (width <= height * 4) expect(plan.between, at).toBeLessThanOrEqual(Math.max(44, width * .05));
    }
  });
  it("the values stay where they are when a call begins or ends", () => {
    for (const [name, width, height] of boxes) for (const text of [.8, 1, 1.4]) for (const look of [undefined, "graph"] as const) {
      const of = (squares: number, named: number, people: number) => { const { cols, pair, label, bare, facts, part } = stagePlan(ask(width, height, { text, look, squares, named, people, needs: english })); return { cols, pair, label, bare, facts, part }; };
      expect(of(3, 1, 0), `${name} ${text} ${look}`).toEqual(of(4, 0, 4)); expect(of(3, 0, 0), `${name} ${text} ${look}`).toEqual(of(4, 0, 4));
    }
  });
  it("a key is as large as the screen lets it be", () => {
    const key = (name: string, more: Partial<StageAsk> = {}) => { const [, width, height] = boxes.find((box) => box[0] === name)!; return Math.round(stagePlan(ask(width, height, { people: 4, ...more })).key); };
    // (They were between 48 and 72 px.)
    const floors: [string, number][] = [["800 × 480", 64], ["1024 × 600", 84], ["1280 × 720", 100], ["1280 × 800", 115], ["1920 × 1080", 155], ["1920 × 480", 72], ["phone", 72], ["small phone", 54], ["phone across", 62], ["tablet", 96], ["tablet upright", 140], ["480 × 800", 68], ["600 × 1024", 90], ["800 × 1280", 150], ["480 × 1920", 140]];
    for (const [name, floor] of floors) expect(key(name), name).toBeGreaterThanOrEqual(floor);
    // Never much wider than high, and as large in a call as without one; on a long flat bar a little broader, so that no hole is left.
    for (const [name, width, height] of boxes) for (const parts of [0, 1, 3]) { const plan = stagePlan(ask(width, height, { parts })); if (plan.form === "wide") expect(plan.keyWide / plan.keyHigh, name).toBeLessThanOrEqual(width > height * 3.4 ? (parts ? 3.21 : 4.01) : parts > 1 ? 2.21 : 2.61); expect(stagePlan(ask(width, height, { parts, people: 4 })).key, name).toBe(plan.key); }
  });
  it("a long flat bar has no hole: what its keys do not take stands evenly between all of them and the values, edge to edge", () => {
    for (const parts of [0, 1, 2, 3]) for (const text of [.8, 1, 1.4]) {
      const plan = stagePlan(ask(1900, 396, { parts, text, people: 4 })), at = `${parts} ${text}`;
      expect(sum(plan.cols) + parts * plan.between + plan.row, at).toBeCloseTo(inside(plan, 1900), 0);
      if (parts && plan.keyAcross > 20) expect(Math.abs(plan.between - plan.keyAcross), at).toBeLessThan(40);
      // (The room below each other, and to the line of words, stays as it is.)
      expect(plan.keyGap, at).toBeLessThanOrEqual(12);
    }
  });
  it("the keys stand in two rows only where that makes them larger", () => {
    const grid = (width: number, high: number, squares: number, named = 0, more = {}) => keyGrid({ width, high, squares, named, ...more });
    expect([grid(533, 117, 4), grid(414, 310, 4), grid(231, 193, 3)].map(({ keyRows, lead }) => [keyRows, lead])).toEqual([[1, false], [2, false], [2, true]]);
    // Of an odd number the first one has the upper row; all others are equally wide.
    expect(grid(230, 193, 3).tracks).toEqual([110.5, 110.5].map((n) => expect.closeTo(n, 0)));
    for (const count of [1, 2, 3, 4, 5]) for (let width = 150; width < 1500; width += 90) for (let high = 60; high < 420; high += 40) {
      const { key, keyRows, keyWide, keyHigh, keyGap, row, tracks } = grid(width, high, count), cols = Math.ceil(count / keyRows), other = keyRows === 1 ? 2 : 1, others = Math.ceil(count / other);
      expect(row).toBeLessThanOrEqual(width + .5); expect(keyRows * (keyHigh + keyGap) - keyGap).toBeLessThanOrEqual(high + .5); expect(tracks).toHaveLength(cols); expect(new Set(tracks).size).toBe(1);
      if (count > 1) expect(key + .5).toBeGreaterThanOrEqual(Math.min((width - (others - 1) * 12) / others, (high - (other - 1) * 12) / other, keyWide * 9) - .01);
    }
    // A name takes what it needs from the others where an equal share is too narrow for it, and leaves each a finger's width.
    const narrow = grid(300, 77, 3, 1, { need: 95 });
    expect([narrow.named, narrow.keyWide > 58, narrow.key >= 48]).toEqual([95, true, true]);
    expect(grid(533, 117, 3, 1, { need: 95 })).toMatchObject(grid(533, 117, 4));
  });
  it("without a game the same keys have room beside or below the covers", () => {
    for (const [, width, height] of boxes) for (const text of [.8, 1, 1.4]) for (const [squares, named] of [[3, 0], [1, 1], [1, 2], [1, 0]]) {
      if (named === 2 && (height < 500 || width < height * 1.08)) continue; // (Scene.tsx leaves the second channel out there.)
      const plan = stagePlan(ask(width, height, { game: false, text, squares, named, people: 4 })), { form, key, keyGap, keyHigh, keyRows, row, ground, covers, small } = plan, at = `${width} × ${height} ${text} ${squares}+${named}`, high = keyRows * (keyHigh + keyGap) - keyGap;
      expect(key, at).toBeGreaterThanOrEqual(48);
      if (form === "wide") {
        expect(high + plan.note + small * .84 * 1.3, at).toBeLessThanOrEqual(ground * .82 + .5);
        // They fill the height of their column; the covers keep what they had.
        expect(high + plan.note + small * 1.3, at).toBeGreaterThan(ground * .8);
        expect(row, at).toBeLessThan(width * .3);
      } else { expect(covers + 14 + high + 5 + small * 1.3 + 26, at).toBeLessThanOrEqual(ground + .5); expect(row, at).toBeGreaterThan((width - 2 * plan.side) * .95); }
    }
  });
  it("without a game the keys take what a few covers leave free, and never any of what many covers need", () => {
    const row = (width: number, height: number, shelf?: number, squares = 3) => stagePlan(ask(width, height, { game: false, squares, shelf })).row;
    expect([row(1252, 693, 5), row(1252, 693, 20), row(1252, 693, 0)]).toEqual([row(1252, 693), row(1252, 693), row(1252, 693)]);
    for (const [name, width, height] of boxes) if (width > height * 1.08) for (const shelf of [1, 2, 3, 5, 8]) {
      const plan = stagePlan(ask(width, height, { game: false, squares: 3, shelf })), high = plan.ground * .82, covers = (shelf * 2 / 3 + .52) * high + shelf * 8, at = `${name} ${shelf}`;
      expect(plan.row, at).toBeGreaterThanOrEqual(row(width, height) - .5);
      if (plan.row > row(width, height) + 1) expect(covers + plan.row, at).toBeLessThan(inside(plan, width));
    }
    expect(row(1900, 396, 5)).toBeGreaterThan(row(1900, 396) * 2);
  });
  it("upright three parts stand beside each other only where their facts stay whole, else two halves with the memory as a row below", () => {
    const at = (width: number, height: number, parts = 3) => stagePlan(ask(width, height, { parts })).band;
    expect([at(369, 712), at(460, 702), at(1056, 1810), at(460, 1822), at(369, 712, 2), at(369, 712, 1)]).toEqual(["halves", "halves", "cols", "rows", "cols", "rows"]);
  });
  it("on a flat bar the facts stand beside the number, so it is much larger there", () => {
    const at = (width: number, height: number) => stagePlan(ask(width, height));
    expect([at(1900, 396), at(780, 396), at(1252, 693), at(720, 316)].map(({ facts }) => facts)).toEqual(["beside", "below", "below", "below"]);
    expect(at(1900, 396).pair).toBeGreaterThan(70);
  });
  it("without the values of the PC the ground is only as high as the keys need", () => {
    for (const [, w, h] of boxes) expect(stagePlan(ask(w, h, { parts: 0 })).ground, `${w} × ${h}`).toBeLessThanOrEqual(stagePlan(ask(w, h)).ground);
  });

  it("upright the island stands between the name and the switches, or above both, and never on them", () => {
    const at = (width: number, height: number) => stagePlan(ask(width, height, { people: 4, over: 44 }));
    expect([at(460, 702), at(580, 926), at(772, 1166)].map(({ split, over }) => [split, over])).toEqual([[true, 0], [true, 0], [false, 44]]);
    expect(at(1252, 693)).toMatchObject({ form: "wide", over: 0, split: false });
  });
  it("a very high screen has a number, parts and covers of its own size", () => {
    const usual = stagePlan(ask(460, 702, { over: 44 })), high = stagePlan(ask(460, 1822, { over: 44 }));
    expect([usual.slim, high.slim]).toEqual([false, true]);
    expect([high.mega > usual.mega * 1.3, high.pair > usual.pair * 1.4]).toEqual([true, true]);
  });

  it("a very flat screen with large letters puts the unit and the 1 % low in one row, and else below each other", () => {
    expect([stagePlan(ask(700, 262, { people: 4, text: 1.55 })).inline, stagePlan(ask(700, 296, { people: 4, text: 1.55 })).inline]).toEqual([true, false]);
    for (const [, w, h] of boxes) expect(stagePlan(ask(w, h, { people: 4 })).inline, `${w} × ${h}`).toBe(false);
  });
  it("small values that need a second line get it, instead of standing on the number", () => {
    expect([linesOf([5, 5], 12, 1), linesOf([5, 5], 11, 1), linesOf([20], 10, 1), linesOf([], 10, 1)]).toEqual([1, 2, 1, 1]);
    // (From the third line on nothing stands beside them any more.)
    expect([linesOf([5, 5, 5, 5], 13, 1, 5), linesOf([5, 5, 5, 5], 13, 1), linesOf([9, 2], 13, 1, 5)]).toEqual([3, 2, 3]);
    // Across as well; one line changes nothing.
    const wide = (texts: number[]) => stagePlan(ask(780, 396, { people: 4, text: 1.4, texts }));
    expect([wide([11]).head, wide([11, 8, 5, 7]).head > 60]).toEqual([52, true]);
    const few = stagePlan(ask(460, 702, { people: 4, over: 44, aside: "allow", texts: [11] })), many = stagePlan(ask(460, 702, { people: 4, over: 44, aside: "allow", texts: [11, 8, 5, 7] }));
    expect([few.aside > 100, many.head > few.head + 10, many.mega < few.mega]).toEqual([true, true, true]);
    // Without the button the whole line is free.
    expect(stagePlan(ask(460, 702, { people: 4, over: 44, texts: [11] })).aside).toBe(0);
  });
  it("where the people leave the 1 % low no room beside the number, it has its room among the small values", () => {
    const call = (more: Partial<StageAsk>) => stagePlan(ask(369, 712, { people: 4, words: 6.4, texts: [7, 7, 7], ...more }));
    expect([call({}).apart, call({ people: 0 }).apart]).toEqual([true, false]);
    expect(call({ low: 7 }).head).toBeGreaterThan(call({}).head + 10);
    expect(call({ low: 7, people: 0 }).head).toBe(call({ people: 0 }).head);
  });

  it("the number is the largest thing on the page, in every size", () => {
    for (const [, width, height] of boxes) for (const digits of [2, 3]) { const { mega, unit, word } = stagePlan(ask(width, height, { digits, people: 4 })); expect(mega).toBeGreaterThan(unit * 1.5); expect(unit).toBeGreaterThanOrEqual(word * .9); }
  });

  it("the picture is dark wherever words lie on it", () => {
    for (const [, width, height] of boxes) for (const digits of [3, 4]) { const asked = ask(width, height, { digits, words: 9.4 }), stage = stagePlan(asked); expect(stage.dark * width).toBeGreaterThanOrEqual(Math.min(width * .93, stage.side + stage.mega * digits * DIGIT) - 1); }
  });

  it("without a game the covers have more room than the values, and the last game's name is large", () => {
    const idle = stagePlan(ask(1252, 693, { game: false, people: 4 }));
    expect(idle.land).toBe(0);
    expect(Math.round(idle.ground)).toBe(270);
    const upright = stagePlan(ask(369, 712, { game: false, people: 4 }));
    expect(upright.ground).toBeGreaterThan(upright.covers + 48);
    expect(Math.round(idle.title)).toBe(91);
  });
});
