// The game card in every size: everything it shows has room, the frame rate stays the largest thing, and it is there on the smallest card too.
import { describe, expect, it } from "vitest";
import { cardPlan, type CardAsk } from "./cardPlan";

const ask = (width: number, height: number, more: Partial<CardAsk> = {}): CardAsk => ({ width, height, text: 1, digits: 3, digit: .555, words: 6, ...more });
const boxes = [[140, 90], [180, 80], [220, 60], [250, 120], [285, 168], [285, 260], [390, 168], [500, 390], [700, 120], [760, 480], [900, 640]] as const;

describe("the game card", () => {
  it.each(boxes)("has room for all it shows at %d × %d, with every number and text size", (width, height) => {
    for (const text of [.8, 1, 1.4]) for (const digits of [0, 1, 2, 3, 4]) {
      const plan = cardPlan(ask(width, height, { text, digits })), at = `${text} ${digits}`, words = plan.title * 1.2 * plan.lines + (plan.under ? plan.small * 1.32 : 0);
      if (plan.form === "scene") {
        expect(plan.mega * .74 + plan.land + plan.ground, at).toBeLessThanOrEqual(height);
        expect(words, at).toBeLessThanOrEqual(plan.ground);
        expect(plan.mega * digits * .555 + Math.max(plan.unit * 2.1, plan.low === "beside" ? plan.word * 6.2 : 0), at).toBeLessThanOrEqual(width - plan.pad * 2 + 1);
        expect(plan.mega, at).toBeGreaterThan(plan.title);
      } else expect(plan.mega * .74, at).toBeLessThanOrEqual(height - plan.pad * 2 + 1);
      expect(Math.min(plan.small, plan.title), at).toBeGreaterThanOrEqual(12.5);
      if (digits) expect(plan.mega, at).toBeGreaterThan(0);
    }
  });
  it("shows the horizon as soon as there is room for one, and the lowest point's time only where it can be read", () => {
    expect(boxes.map(([w, h]) => cardPlan(ask(w, h)).form)).toEqual(["scene", "line", "line", "scene", "scene", "scene", "scene", "scene", "scene", "scene", "scene"]);
    expect([cardPlan(ask(285, 168)).axis, cardPlan(ask(500, 390)).axis]).toEqual([false, true]);
  });
  it("has the 1 % low wherever there is a place for it, and no place for one that is not measured", () => {
    for (const [w, h] of [[285, 168], [500, 390], [390, 168], [900, 640]]) {
      expect(cardPlan(ask(w, h)).low, `${w} × ${h}`).not.toBeNull();
      expect(cardPlan(ask(w, h, { words: 0 })).low, `${w} × ${h}`).not.toBe("beside");
    }
  });
  it("without a frame rate the name is large, as it was before", () => {
    const plan = cardPlan(ask(500, 390, { digits: 0 }));
    expect(plan).toMatchObject({ form: "line", mega: 0, lines: 2, under: true, above: true });
    expect(plan.title).toBeGreaterThan(40);
  });
});
