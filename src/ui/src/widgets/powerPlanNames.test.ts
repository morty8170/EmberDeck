// Which power plans a card on a phone or tablet shows, and what their tiles leave for the active one's check mark
// (powerPlanNames.ts), asked for every size a card can have there, in both languages. Their corners: direct/evenGrid.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { evenGrid, type EvenGrid } from "./direct/evenGrid";
import { planMark, planNames, planOrder } from "./powerPlanNames";

const plans = {
  de: ["Ausbalanciert", "Energiesparmodus", "Höchstleistung", "Ultimative Leistung", "Leise am Abend", "Videoschnitt und Rendern"],
  en: ["Balanced", "Power saver", "High performance", "Ultimate Performance", "Quiet evening", "Video editing and rendering"],
};
const named = (names: readonly string[]) => names.map((name, i) => ({ id: `p${i}`, name, builtIn: i < 4 }));
/** A cell and the board: phones and tablets, upright and turned. */
const boards = [[58, 47, 6, 12], [70, 67, 6, 12], [52, 38, 12, 6], [73, 60, 12, 6], [97, 118, 6, 12], [120, 90, 12, 6]] as const;
const rooms = boards.flatMap(([w, h, cols, rows]) => Array.from({ length: (cols - 1) * (rows - 1) }, (_, i) => {
  const width = (i % (cols - 1) + 2) * w - 12, height = (Math.floor(i / (cols - 1)) + 2) * h - 12, gap = Math.max(3, Math.min(Math.min(width, height) * .03, 8));
  return { width: width - 2 * gap, height: height - 2 * gap, gap };
}));
/** A tile's size, its symbol and its words in px: [left, top, right, bottom]. */
function tileOf(g: EvenGrid, room: (typeof rooms)[number]) {
  const w = (room.width - (g.slim ? g.slim + room.gap : 0) - (g.cols - 1) * room.gap) / g.cols, h = (room.height - (g.rows - 1) * g.apart) / g.rows;
  const high = (g.lines > 1 ? g.lines * 1.25 : 1.17) * g.font + (g.state ? g.small * 1.17 + 1 : 0);
  if (g.look === "row") {
    const left = (w - g.icon - g.space - g.text) / 2, at = left + g.icon + g.space;
    return { w, h, symbol: [left, (h - g.icon) / 2, left + g.icon, (h + g.icon) / 2], words: [at, (h - high) / 2, at + g.text, (h + high) / 2] };
  }
  const top = (h - g.icon - g.space - high) / 2, at = top + g.icon + g.space;
  return { w, h, symbol: [(w - g.icon) / 2, top, (w + g.icon) / 2, top + g.icon], words: [(w - g.text) / 2, at, (w + g.text) / 2, at + high] };
}
const grid = (order: readonly { name: string }[], room: (typeof rooms)[number], scale = 1) => evenGrid(order.map(({ name }) => ({ names: planNames(name) })), { ...room, scale });

describe("the power plans on a phone's or tablet's card", () => {
  it("always have the active one among them, with its name in the grid", () => {
    for (const lang of ["de", "en"] as const) for (const count of [3, 6]) for (const room of rooms) {
      const all = named(plans[lang]).slice(0, count);
      for (const { id } of all) {
        const { order, shown } = planOrder(all, id, (some) => grid(some, room).shown), where = `${lang} ${count} ${id} ${JSON.stringify(room)}`;
        expect([...order].sort((a, b) => a.id < b.id ? -1 : 1), where).toEqual(all);
        // What the card then draws (EvenTiles.tsx asks for the same grid again).
        if (shown > 1) expect([grid(order, room).shown >= shown, order.slice(0, shown).some((plan) => plan.id === id)], where).toEqual([true, true]);
      }
    }
  });

  it("keep Windows' order as long as the active one is seen anyway", () => {
    const all = named(plans.de);
    expect(planOrder(all, "p1", () => 3)).toEqual({ order: all, shown: 3 });
    expect(planOrder(all, "p5", () => 3).order.map(({ id }) => id)).toEqual(["p0", "p1", "p5", "p2", "p3", "p4"]);
    // Its long name leaves room for two only: it moves up once more.
    expect(planOrder(all, "p5", (order) => order[2].id === "p5" ? 2 : 3)).toMatchObject({ shown: 2, order: [{ id: "p0" }, { id: "p5" }, { id: "p1" }, { id: "p2" }, { id: "p3" }, { id: "p4" }] });
    // Windows reports a plan the card does not know.
    expect(planOrder(all, "other", () => 3)).toEqual({ order: all, shown: 3 });
    expect(planOrder(all, null, () => 3)).toEqual({ order: all, shown: 3 });
  });

  it("mark the active one beside its words, never over them", () => {
    const seen = new Set<string>();
    for (const lang of ["de", "en"] as const) for (const count of [2, 3, 4]) for (const room of rooms) for (const scale of [1, 1.4]) {
      const g = grid(named(plans[lang]).slice(0, count), room, scale), mark = planMark(g, room);
      if (g.shown < 2) continue;
      seen.add(`${g.look} ${!!mark}`);
      if (!mark) continue;
      const { w, symbol, words } = tileOf(g, room), [left, bottom] = [w - mark.inset - mark.size, mark.inset + mark.size];
      for (const [, top, right] of [symbol, words]) expect(right <= left || top >= bottom, `${lang} ${count} ${JSON.stringify(room)} ${JSON.stringify(g)}`).toBe(true);
    }
    // On a small tile full of its name the mark takes the symbol's place.
    expect([...seen].sort()).toEqual(["row false", "row true", "stack false", "stack true"]);
  });

  it("count with the tiles' own gap: a pixel more or less, and the active one would be behind +N", () => {
    const css = readFileSync(join(__dirname, "powerPlanDevice.css"), "utf8");
    expect(css).toMatch(/\.plan-card \{--plan-gap:[^}]*;gap:var\(--plan-gap\)\}/);
    expect(css).toMatch(/\.plan-card \.even-tiles\[data-look\]\[data-look\] \{--tile-gap:var\(--plan-gap\)\}/);
  });

  it("say a shorter word for Windows' own plans, and a plan of one's own by its name only", () => {
    expect(planNames("Energiesparmodus")).toEqual(["Energiesparmodus", "Sparmodus", "Sparen"]);
    expect(planNames("High performance")).toEqual(["High performance", "High"]);
    for (const name of ["Leise am Abend", "constructor"]) expect(planNames(name)).toEqual([name]);
  });
});
