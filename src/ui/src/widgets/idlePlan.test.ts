// The PC's media card while nothing plays, over the cards of a small panel up to a full page: everything stands inside its
// card, a larger card never shows less, and every app has a button or is behind "⋯".
import { describe, expect, it } from "vitest";
import { idlePlan, type IdleParts, type IdlePlan } from "./idlePlan";

const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = range(150, 1850, 20), heights = range(74, 890, 12);
const parts = (over: Partial<IdleParts> = {}): IdleParts => ({ apps: 3, name: 150, resume: true, label: 160, lines: 1, words: 8.4, offer: true, ...over });
/** What a card may have to show: nothing but apps, a last title, many apps, a player's error, long names. */
const cases: Record<string, IdleParts> = { usual: parts(), first: parts({ resume: false, lines: 0 }), one: parts({ apps: 1 }), many: parts({ apps: 9 }), title: parts({ apps: 0 }),
  error: parts({ lines: 2, resume: false }), long: parts({ name: 230 }), noOffer: parts({ offer: false }) };
const each = (check: (plan: IdlePlan, at: string, width: number, height: number, given: IdleParts) => void) => {
  for (const [name, given] of Object.entries(cases)) for (const width of widths) for (const height of heights) check(idlePlan({ width, height }, given), `${name} ${width}x${height}`, width, height, given);
};

describe("idlePlan", () => {
  it("stands inside its card, with letters and buttons one can read and hit", () => {
    each((plan, at, width, height, { apps, name, label, words, lines }) => {
      const column = width - (plan.look === "beside" ? plan.art + plan.near : 0), places = plan.apps + Number(plan.more);
      const shared = plan.resume === "icon", rows = Number(plan.resume === "row") + Math.ceil((plan.named ? places : places + Number(shared)) / plan.across) + Number(plan.offer);
      const text = plan.title * 1.25 + (plan.line ? 2 + plan.line * 1.3 * lines : 0), high = text + (rows ? plan.gap + rows * (plan.button + 8) - 8 : 0) + (plan.look === "tall" ? plan.art + plan.gap : 0);
      expect(Math.max(high, plan.art), at).toBeLessThanOrEqual(height + 1);
      expect(plan.title * words, at).toBeLessThanOrEqual(column + 1);
      expect(plan.title, at).toBeGreaterThanOrEqual(13);
      if (plan.resume === "row") expect(label, at).toBeLessThanOrEqual(column + 1);
      const row = plan.named ? Math.min(places, plan.across) * (name + 8) - 8 + (shared ? 52 : 0) : Math.min(places + Number(shared), plan.across) * (plan.button + 8) - 8;
      expect(row, at).toBeLessThanOrEqual(column + 1);
      expect(plan.button, at).toBeGreaterThanOrEqual(44);
      // Nothing is left out without a word: the others are behind "⋯".
      expect(plan.more, at).toBe(plan.apps < apps);
    });
  });

  it("never shows less on a larger card", () => {
    const worse: string[] = [];
    each((plan, at, width, height, given) => {
      for (const [w, h] of [[width + 20, height], [width, height + 12]]) {
        const larger = idlePlan({ width: w, height: h }, given);
        const less = [plan.apps > larger.apps && "app", plan.art && !larger.art && "cover", plan.named && !larger.named && "names", plan.offer && !larger.offer && "offer", plan.line && !larger.line && "line", plan.resume === "row" && larger.resume !== "row" && "words"];
        for (const part of less) if (part) worse.push(`${part} ${at} > ${w}x${h}`);
      }
    });
    expect(worse).toEqual([]);
  });

  it("shows cover, last title and every app on the usual cards", () => {
    // 3 to 6 columns and 2 to 4 rows on a page of 1540 × 720 px.
    for (const width of [334, 460, 586, 712]) for (const height of [137, 236, 339]) {
      const plan = idlePlan({ width, height }, parts()), at = `${width}x${height}`;
      expect([plan.apps, plan.more, plan.line > 0, plan.art >= 56], at).toEqual([3, false, true, true]);
      expect(plan.resume, at).toBe(height > 200 ? "row" : "icon");
    }
  });

  it("keeps whole buttons on the lowest cards, which say only by them that nothing plays", () => {
    for (const height of [46, 56, 66]) {
      const plan = idlePlan({ width: 320, height }, parts());
      expect([plan.title, plan.line, plan.gap, plan.resume, plan.apps + Number(plan.more), Math.round(plan.button) <= height]).toEqual([0, 0, 0, "icon", 3, true]);
    }
    expect(idlePlan({ width: 320, height: 67 }, parts()).title).toBe(15);
  });

  it("has a usual size before the card is measured", () => {
    expect(idlePlan({ width: 0, height: 0 }, parts())).toEqual(idlePlan({ width: 460, height: 236 }, parts()));
  });
});
