// The place of the editor's tools beside a card: over every smallest card size of the catalogue, at the small panel and
// a large one, in both rasters, the tools stay inside the grid and never lie on the card's own resize grip.
import { describe, expect, it } from "vitest";
import { gripOf, gripSize, toolsPlace } from "./editToolsPlace";
import { coarseUnit, fineUnit } from "./gridUnit";
import { minSize, widgetCatalog } from "./profile";
import type { Placement } from "./portrait";
import type { WidgetKind } from "./types";

const tools = { w: 280, h: 48 }; // design/gridEdit.css: 48 px high, at most 280 px wide
const overlap = (a: Placement, b: Placement) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

describe("toolsPlace", () => {
  it("keeps the tools in the grid and off the card's own grip, for every size at every place", () => {
    let checked = 0;
    // The small panel, a large one, a bar, a turned phone; upright a phone and a panel.
    for (const grid of [{ w: 780, h: 380 }, { w: 1260, h: 690 }, { w: 1900, h: 380 }, { w: 700, h: 240 }, { w: 344, h: 640 }, { w: 780, h: 1180 }]) {
      const upright = grid.h > grid.w;
      for (const [cols, rows, unit] of upright ? [[6, 12, coarseUnit], [12, 24, fineUnit]] as const : [[12, 6, coarseUnit], [24, 12, fineUnit]] as const) {
        const cw = grid.w / cols, ch = grid.h / rows;
        const sizes = new Set([...Object.keys(widgetCatalog) as WidgetKind[]].map((kind) => { const m = minSize(kind, unit); return `${Math.min(cols, m.w)}x${m.h}`; }));
        for (const full of [`${cols}x${rows}`, `4x${rows}`, `${cols}x${unit.factor}`, `4x${rows - 1}`]) sizes.add(full);
        for (const size of sizes) {
          const [w, h] = size.split("x").map(Number);
          for (let x = 0; x + w <= cols; x++) for (let y = 0; y + h <= rows; y++) {
            const card = { x: x * cw, y: y * ch, w: w * cw, h: h * ch };
            const at = toolsPlace(card, [], grid, tools, 6), box = { ...at, ...tools };
            const inGrid = at.x >= 0 && at.y >= 0 && at.x + tools.w <= grid.w + 0.01 && at.y + tools.h <= grid.h + 0.01;
            if (!inGrid || overlap(box, gripOf(card))) throw new Error(`${size} at ${x},${y} in ${cols}x${rows} on ${grid.w}x${grid.h}: ${JSON.stringify(box)}`);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("stands above the card, below a card in the first row, inside a card as high as the grid", () => {
    const grid = { w: 780, h: 390 };
    expect(toolsPlace({ x: 0, y: 130, w: 260, h: 130 }, [], grid, tools).y).toBe(130 - tools.h);
    expect(toolsPlace({ x: 0, y: 0, w: 260, h: 130 }, [], grid, tools).y).toBe(130);
    expect(toolsPlace({ x: 0, y: 0, w: 260, h: 390 }, [], grid, tools, 6).y).toBe(12);
  });

  it("leaves the grips of the other cards free when there is room, so they can still be pressed", () => {
    const grid = { w: 780, h: 390 };
    const card = { x: 260, y: 130, w: 260, h: 130 };
    // The card right above ends in its grip where the tools would start on the left.
    const above = { x: 195, y: 0, w: 130, h: 130 };
    const at = toolsPlace(card, [above], grid, { w: 200, h: 48 });
    expect(overlap({ ...at, w: 200, h: 48 }, gripOf(above))).toBe(false);
    expect(at.y).toBe(130 - 48);
    expect(gripSize).toBeGreaterThanOrEqual(44);
  });
});