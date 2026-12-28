import { describe, expect, it } from "vitest";
import { editorPlaces, indexAt, nearest, type Box } from "./places";

const row = (n: number, w = 100, gap = 10): Box[] => Array.from({ length: n }, (_, i) => ({ id: `${i}`, x: i * (w + gap), y: 0, w, h: 120 }));
const column = (n: number): Box[] => Array.from({ length: n }, (_, i) => ({ id: `${i}`, x: 0, y: i * 60, w: 300, h: 50 }));
/** Two rows of three. */
const grid: Box[] = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`, x: i % 3 * 110, y: Math.floor(i / 3) * 90, w: 100, h: 80 }));

describe("the part a finger means", () => {
  it("is the one below it, else the nearest, however small the parts are", () => {
    expect(nearest(row(3), { x: 150, y: 40 })?.id).toBe("1");
    expect(nearest(row(3), { x: 104, y: 40 })?.id).toBe("0");
    expect(nearest(row(3), { x: 900, y: 400 })?.id).toBe("2");
    expect(nearest([], { x: 1, y: 1 })).toBeNull();
  });
});

describe("where something lands", () => {
  it("in a row: before or behind the part under the hand, by its middle", () => {
    expect([10, 49, 51, 160, 170, 900].map((x) => indexAt(row(3), { x, y: 60 }))).toEqual([0, 0, 1, 1, 2, 3]);
  });
  it("in a column: above or below it", () => {
    expect([5, 24, 26, 90, 500].map((y) => indexAt(column(3), { x: 290, y }))).toEqual([0, 0, 1, 2, 3]);
  });
  it("in rows: in the row under the hand, also at its end", () => {
    expect(indexAt(grid, { x: 320, y: 40 })).toBe(3);
    expect(indexAt(grid, { x: 5, y: 130 })).toBe(3);
    expect(indexAt(grid, { x: 200, y: 130 })).toBe(5);
    expect(indexAt(grid, { x: 900, y: 900 })).toBe(6);
  });
  it("in an empty widget: first; beside a single part by the side it leaves free", () => {
    expect(indexAt([], { x: 50, y: 50 })).toBe(0);
    expect(indexAt([{ id: "a", x: 0, y: 0, w: 600, h: 100 }], { x: 500, y: 20 })).toBe(1);
    expect(indexAt([{ id: "a", x: 0, y: 0, w: 100, h: 300 }], { x: 90, y: 20 })).toBe(0);
  });
  it("is always a place there is, wherever the hand is", () => {
    for (let x = -50; x < 500; x += 37) for (let y = -50; y < 300; y += 29) for (const boxes of [row(4), column(4), grid]) {
      const at = indexAt(boxes, { x, y });
      expect(at >= 0 && at <= boxes.length).toBe(true);
    }
  });
});

describe("how the editor uses a window", () => {
  const all = [[800, 480], [1024, 600], [1280, 720], [1540, 720], [1920, 480], [1920, 1080], [600, 1024], [720, 1280], [480, 800]] as const;
  it("puts the widget above the shelf in every window higher than wide", () => {
    expect(all.filter(([w, h]) => editorPlaces(w, h).upright)).toEqual([[600, 1024], [720, 1280], [480, 800]]);
  });
  it("shows the dashboard behind only where there is something to see of it", () => {
    expect(all.filter(([w, h]) => !editorPlaces(w, h).calm)).toEqual([[1280, 720], [1540, 720], [1920, 1080]]);
  });
  it("has the search in the head row where height is short", () => {
    expect(all.filter(([w, h]) => editorPlaces(w, h).flat)).toEqual([[800, 480], [1920, 480]]);
  });
  it("gives the shelf enough for three tiles and the widget the larger part of a wide window", () => {
    for (const [w, h] of all) { const { left, upright } = editorPlaces(w, h); if (!upright) { expect(left).toBeGreaterThanOrEqual(370); expect(left).toBeLessThanOrEqual(w * .52); } }
  });
});
