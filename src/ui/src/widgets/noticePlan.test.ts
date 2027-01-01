import { describe, expect, it } from "vitest";
import { noticeColumnGap, noticePlan, type NoticePlan } from "./noticePlan";

const sizes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = sizes(170, 1880, 45), heights = sizes(60, 1000, 13);
/** Widths of the messages' titles in em: short ones, and lists in which some or all are longer than a column. */
const lists = [...[1, 2, 3, 5, 12].map((count) => Array<number>(count).fill(6)), [27, 4, 7, 21], Array.from({ length: 12 }, (_, i) => [27, 4, 7, 21, 9][i % 5]), Array<number>(12).fill(60)];
/** Height of the messages with every line of their titles and texts: the highest of a row counts. */
const used = (plan: NoticePlan, titles: readonly number[], width: number) => {
  const room = (width - noticeColumnGap * (plan.across - 1)) / plan.across - 19, wraps = (row: number) => titles.slice(0, plan.shown).some((em, i) => i % plan.rows === row && em * plan.title > room);
  const heads = Array.from({ length: plan.rows }, (_, row) => (wraps(row) ? plan.titleLines : 1)).reduce((sum, lines) => sum + lines, 0);
  return 1.28 * (heads * plan.title + plan.rows * (plan.lines * plan.text + plan.source)) + plan.rows * (plan.source ? 4 : 2) + plan.gap * (plan.rows - 1);
};

describe("messages of the notifications card on the PC", () => {
  it("shows only whole messages, in letters one can read", () => {
    const wrong: string[] = [];
    for (const width of widths) for (const height of heights) for (const titles of lists) {
      const count = titles.length, plan = noticePlan({ width, height }, titles), at = `${width}x${height} ${titles.join()}`, needed = used(plan, titles, width);
      if (needed > height + .5) wrong.push(`${at}: ${Math.round(needed)} px high`);
      if (plan.title < 14 || plan.text < 12 || (plan.source && plan.source < 12)) wrong.push(`${at}: letters`);
      if (plan.shown < 1 || plan.shown > count || plan.shown > plan.rows * plan.across) wrong.push(`${at}: ${plan.shown} shown`);
      if (plan.across > 1 && (width - noticeColumnGap * (plan.across - 1)) / plan.across < 430) wrong.push(`${at}: narrow columns`);
    }
    expect(wrong).toEqual([]);
  });

  it("keeps them whole with small letters too, which never go below 12 px", () => {
    // 80 %: 12 px are 15 of the card's own.
    const wrong: string[] = [];
    for (const width of widths) for (const height of heights) for (const titles of lists) {
      const plan = noticePlan({ width, height }, titles, 15), at = `${width}x${height} ${titles.join()}`;
      if (plan.text < 15 || (plan.source && plan.source < 15)) wrong.push(`${at}: letters`);
      if (used(plan, titles, width) > height + .5) wrong.push(`${at}: ${Math.round(used(plan, titles, width))} px high`);
    }
    expect(wrong).toEqual([]);
  });

  it("never shows fewer messages on a larger card, nor much smaller letters", () => {
    const worse: string[] = [];
    for (const width of widths) for (const height of heights) for (const titles of lists) {
      const plan = noticePlan({ width, height }, titles);
      for (const larger of [{ width: width + 45, height }, { width, height: height + 13 }]) {
        const next = noticePlan(larger, titles), at = `${width}x${height} -> ${larger.width}x${larger.height}, ${titles.join()}`;
        if (next.shown < plan.shown) worse.push(`${at}: ${plan.shown} -> ${next.shown}`);
        // Another message or column costs a little of their size.
        if (next.title < plan.title * (next.shown > plan.shown ? .8 : .87)) worse.push(`${at}: title ${plan.title.toFixed(1)} -> ${next.title.toFixed(1)}`);
      }
    }
    expect(worse).toEqual([]);
  });

  it("has the first three with their source at the usual sizes, and more where there is room", () => {
    // Room of the cards 3x2, 3x3, 4x3, 4x4, 12x2 and 4x6 of a 1540 x 720 window.
    const at = (width: number, height: number, count = 12) => noticePlan({ width, height }, Array<number>(count).fill(8));
    expect(at(334, 137)).toMatchObject({ shown: 2, across: 1, source: 0 });
    expect(at(334, 236).shown).toBe(3);
    expect(at(460, 236)).toMatchObject({ shown: 3, lines: 1 });
    expect(at(460, 236).source).toBeGreaterThan(12);
    expect(at(460, 339)).toMatchObject({ shown: 3, lines: 2 });
    expect(at(1468, 137).shown).toBeGreaterThanOrEqual(6);
    expect(at(460, 544).shown).toBeGreaterThanOrEqual(4);
    // Few messages: more of their text instead.
    expect(at(460, 544, 2).lines).toBe(5);
  });

  it("gives a long title its second line where the card has the height, before a third line of the text", () => {
    const titles = [27, 4, 7, 21, 6, 9, 5, 18, 21, 7, 9, 6];
    // Room of the cards 4x4, 3x4, 4x6, 6x6, 8x5 and 12x6.
    for (const [width, height] of [[460, 339], [334, 339], [460, 544], [712, 544], [964, 441], [1468, 544]]) {
      const plan = noticePlan({ width, height }, titles), short = noticePlan({ width, height }, titles.map(() => 6));
      expect(plan, `${width}x${height}`).toMatchObject({ titleLines: 2, shown: short.shown });
      expect(plan.lines, `${width}x${height}`).toBeGreaterThanOrEqual(2);
      expect(plan.title, `${width}x${height}`).toBeGreaterThan(short.title * .89);
    }
  });
});
