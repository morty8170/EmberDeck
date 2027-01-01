// The shelf of covers: whole pictures of one height in their own proportions, as large and as many as the room takes, never on each other.
import { describe, expect, it } from "vitest";
import { shelf, type ShelfAsk } from "./shelfPlan";

const tall = 2 / 3, epic = 3 / 4;
const mixed = (n: number) => Array.from({ length: n }, (_, i) => (i % 4 === 1 ? epic : i % 7 === 5 ? 1 : tall));
const plan = (width: number, height: number, shapes: readonly (number | undefined)[], more: Partial<ShelfAsk> = {}) => shelf({ width, height, shapes, more: "rest", ...more });
/** PC cards and page rows, phone and tablet cards, upright and across. */
const boxes: [number, number][] = [[262, 124], [262, 210], [350, 124], [540, 180], [420, 330], [850, 560], [560, 560], [1240, 660], [900, 220], [330, 190], [440, 130], [430, 420], [160, 60], [128, 46], [340, 200], [340, 520], [760, 80], [120, 300], [1700, 190]];

describe("the shelf", () => {
  it("keeps every picture whole, of one height, inside the room and apart from the others", () => {
    for (const [width, height] of boxes) for (const count of [1, 2, 3, 5, 8, 20, 90]) for (const more of ["always", "rest", "never"] as const) {
      const shapes = mixed(count), { tiles, tile, shown } = plan(width, height, shapes, { more }), all = tile ? [...tiles, tile] : tiles, at = `${count} in ${width} × ${height}, ${more}`;
      expect(shown, at).toBe(tiles.length);
      expect(shown, at).toBeGreaterThan(0);
      for (const [i, one] of all.entries()) {
        expect(one.height, at).toBeCloseTo(all[0].height, 5);
        if (i < tiles.length) expect(one.width / one.height, at).toBeCloseTo(shapes[i], 2);
        expect([one.x >= -.01, one.y >= -.01, one.x + one.width <= width + .6, one.y + one.height <= height + .6], at).toEqual([true, true, true, true]);
        for (const other of all.slice(i + 1)) expect(one.x + one.width <= other.x + .01 || other.x + other.width <= one.x + .01 || one.y + one.height <= other.y + .01 || other.y + other.height <= one.y + .01, at).toBe(true);
      }
    }
  });
  it("leads to the others wherever some are missing, and always where the library is more than its covers", () => {
    for (const [width, height] of boxes) for (const count of [1, 3, 8, 40]) {
      const at = `${count} in ${width} × ${height}`;
      const rest = plan(width, height, mixed(count));
      // (Only where not even one cover and the way to the others stand beside each other the way is missing.)
      expect(!!rest.tile, at).toBe(rest.shown < count);
      expect(plan(width, height, mixed(count), { more: "always" }).tile, at).not.toBeNull();
      expect(plan(width, height, mixed(count), { more: "never" }).tile, at).toBeNull();
    }
    expect(plan(300, 200, [], { more: "always" })).toMatchObject({ shown: 0, tiles: [] });
    expect(plan(300, 200, []).tile).toBeNull();
  });
  it("fills the room: a few games stand large, many in several rows", () => {
    const area = (width: number, height: number, count: number) => { const { tiles, tile } = plan(width, height, Array(count).fill(tall)); return [...tiles, ...(tile ? [tile] : [])].reduce((sum, one) => sum + one.width * one.height, 0) / (width * height); };
    for (const [width, height] of boxes.filter(([w, h]) => w > 200 && h > 100)) expect(area(width, height, 40), `${width} × ${height}`).toBeGreaterThan(.6);
    // A handful is never hidden behind "+N" for the sake of size.
    for (const [width, height] of boxes.filter(([w, h]) => w >= 330 && h >= 120)) for (const count of [1, 2, 3]) expect(plan(width, height, Array(count).fill(tall)).shown, `${count} in ${width} × ${height}`).toBe(count);
    const few = plan(850, 560, Array(9).fill(tall), { more: "always" }), many = plan(850, 560, Array(60).fill(tall));
    expect(few.shown).toBe(9);
    expect(few.tiles[0].height).toBeGreaterThan(220);
    expect(many.shown).toBeGreaterThan(8);
    expect(many.tiles[0].height).toBeGreaterThan(170);
    // Never so large that a cover is pulled beyond its picture.
    expect(plan(1240, 660, [tall]).tiles[0].height).toBeLessThanOrEqual(400);
  });
  it("leaves a finger its room, also where covers are small", () => {
    for (const [width, height] of boxes) {
      const { tiles, tile } = plan(width, height, Array(30).fill(tall)), row = [...tiles, ...(tile ? [tile] : [])].filter((one) => one.y === tiles[0].y);
      for (const [i, one] of row.slice(1).entries()) expect(one.x - row[i].x, `${width} × ${height}`).toBeGreaterThanOrEqual(43.9);
    }
  });
  it("fills whole rows from edge to edge and starts the last one where they start", () => {
    const { tiles, tile } = plan(850, 560, Array(60).fill(tall)), all = [...tiles, tile!], rows = [...new Set(all.map(({ y }) => y))];
    const left = rows.map((y) => Math.min(...all.filter((one) => one.y === y).map(({ x }) => x)));
    expect(new Set(left.map(Math.round)).size).toBe(1);
    // Pictures of different shapes as well: every row but the last one ends at the right edge.
    const ragged = plan(560, 330, mixed(40)), each = [...ragged.tiles, ragged.tile!];
    for (const y of [...new Set(each.map((one) => one.y))].slice(0, -1)) expect(Math.max(...each.filter((one) => one.y === y).map((one) => one.x + one.width))).toBeCloseTo(560, 0);
    // A single row of a few covers stands in the middle, on the page at the edge where its headline stands.
    const { tiles: middle } = plan(850, 200, Array(2).fill(tall)), { tiles: edge } = plan(850, 200, Array(2).fill(tall), { align: "start" });
    expect(middle[0].x).toBeGreaterThan(200);
    expect(edge[0].x).toBe(0);
  });
  it("lets covers in several rows stand below each other, not three spread out above four", () => {
    for (const [width, height] of [[192, 148], [200, 150], [262, 210], [420, 330]]) {
      const { tiles, tile } = plan(width, height, Array(6).fill(tall), { more: "always" }), all = [...tiles, tile!], rows = [...new Set(all.map(({ y }) => y))];
      if (rows.length < 2) continue;
      const first = all.filter((one) => one.y === rows[0]), gaps = first.slice(1).map((one, i) => one.x - first[i].x - first[i].width);
      expect(Math.max(...gaps), `${width} × ${height}`).toBeLessThanOrEqual(28);
      expect(first.length, `${width} × ${height}`).toBeGreaterThanOrEqual(all.filter((one) => one.y === rows[1]).length);
    }
  });
  it("gives a game without a cover the width of its longest word, never more than its height", () => {
    const { tiles } = plan(850, 100, [undefined, undefined, undefined], { needs: [undefined, 84, 400] });
    expect(tiles.map(({ width, height }) => [Math.round(width), height])).toEqual([[67, 100], [84, 100], [100, 100]]);
  });
  it("takes a picture that is no cover as an upright tile, and one not known yet as a usual cover", () => {
    const { tiles } = plan(850, 200, [undefined, 16 / 9, .3, 1]);
    expect(tiles.map(({ width, height }) => Math.round(width / height * 100) / 100)).toEqual([.67, .75, .6, 1]);
  });
});
