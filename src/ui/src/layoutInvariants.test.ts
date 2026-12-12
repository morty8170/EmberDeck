// Invariants of the pure layout algorithms over many pseudo-random pages (fixed seeds, so every run checks the same
// cases and a failure names its seed): nothing overlaps, everything stays inside the raster, no size drops below the
// widget's minimum, results are whole numbers, valid layouts stay as they are and the input is never changed.
import { describe, expect, it } from "vitest";
import { dockFitsNames } from "./dockFit";
import { roomToTheRight, type Box } from "./gridPush";
import { PORTRAIT_COLUMNS, PORTRAIT_ROWS, portraitLayout, validPlacement, withPortrait, type Placement } from "./portrait";
import { freePosition, newWidget, overlaps, widgetCatalog } from "./profile";
import type { Widget, WidgetKind } from "./types";

/** mulberry32: small deterministic generator. */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)) };
}
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const COLS = 12, ROWS = 6;
const kinds = Object.keys(widgetCatalog) as WidgetKind[];
const whole = (b: { x: number; y: number; w: number; h: number }) => [b.x, b.y, b.w, b.h].every(Number.isInteger);
const noOverlap = <T extends { x: number; y: number; w: number; h: number }>(list: T[]) =>
  list.every((a, i) => list.slice(i + 1).every((b) => !overlaps(a, b)));

/** A valid landscape page: random cards placed only where they fit (12 × 6 raster, at least 1 × 1). */
function landscapePage(seed: number, count = 8): Box[] {
  const r = random(seed);
  const boxes: Box[] = [];
  for (let i = 0; i < count * 4 && boxes.length < count; i++) {
    const w = r.int(1, 6), h = r.int(1, 4);
    const box = { id: `c${i}`, x: r.int(0, COLS - w), y: r.int(0, ROWS - h), w, h };
    if (!boxes.some((b) => overlaps(b, box))) boxes.push(box);
  }
  return boxes;
}
/** Landscape widgets of random kinds; some carry a stored portrait place (valid, outside, too small or overlapping). */
function widgetPage(seed: number): Widget[] {
  const r = random(seed * 7919);
  return landscapePage(seed, r.int(1, 9)).map((box, i) => {
    const kind = kinds[r.int(0, kinds.length - 1)];
    const widget: Widget = { ...newWidget(kind, box.x, box.y), id: `w${i}`, w: box.w, h: box.h };
    const roll = r.next();
    if (roll < 0.25) widget.portrait = { x: r.int(0, 5), y: r.int(0, 11), w: r.int(1, 6), h: r.int(1, 6) };
    else if (roll < 0.3) widget.portrait = { x: -1, y: 0, w: 2, h: 2 };
    return widget;
  });
}

describe("gridPush: making room to the right", () => {
  it("only ever moves cards right, inside the raster and without overlaps", () => {
    let applied = 0;
    for (const seed of SEEDS) {
      const r = random(seed * 31);
      const boxes = landscapePage(seed);
      const before = JSON.stringify(boxes);
      for (const card of boxes) {
        const wantW = card.w + r.int(1, 6);
        const moves = roomToTheRight(boxes, card, wantW, COLS);
        expect(JSON.stringify(boxes), `seed ${seed}`).toBe(before);
        if (!moves) continue;
        applied++;
        const widened = { ...card, w: Math.min(COLS, card.x + wantW) - card.x };
        const after = boxes.map((b) => (b.id === card.id ? widened : { ...b, x: moves.find((m) => m.id === b.id)?.x ?? b.x }));
        for (const move of moves) {
          const original = boxes.find((b) => b.id === move.id)!;
          expect(move.x, `seed ${seed}`).toBeGreaterThan(original.x);
          expect(Number.isInteger(move.x), `seed ${seed}`).toBe(true);
        }
        expect(after.every((b) => b.x >= 0 && b.x + b.w <= COLS && b.y >= 0 && b.y + b.h <= ROWS), `seed ${seed}`).toBe(true);
        expect(noOverlap(after), `seed ${seed} card ${card.id}`).toBe(true);
        // Grid.tsx applies the moves one by one while the card still has its old width: each lands on free columns.
        const stepwise = boxes.map((b) => ({ ...b }));
        for (const move of moves) {
          const box = stepwise.find((b) => b.id === move.id)!;
          box.x = move.x;
          expect(stepwise.some((o) => o.id !== box.id && overlaps(o, box)), `seed ${seed} stepwise ${move.id}`).toBe(false);
        }
      }
    }
    // The generated pages must really exercise the moving branch, not only the refusals.
    expect(applied).toBeGreaterThan(50);
  });

  it("changes nothing when the card does not grow", () => {
    for (const seed of SEEDS.slice(0, 50))
      for (const card of landscapePage(seed)) expect(roomToTheRight(landscapePage(seed), card, card.w, COLS)).toBeNull();
  });
});

describe("profile: free position for a new widget", () => {
  it("returns a whole-number slot inside 12 × 6 that overlaps nothing and keeps the minimum size, or null only when nothing fits", () => {
    for (const seed of SEEDS) {
      const r = random(seed * 131);
      const widgets = landscapePage(seed).map((b) => ({ ...newWidget("clock", b.x, b.y), id: b.id, w: b.w, h: b.h }));
      const step = r.next() < 0.3 ? 2 : 1;
      const minW = r.int(1, 4), minH = r.int(1, 3);
      const w = minW + r.int(0, 4), h = minH + r.int(0, 3);
      const slot = freePosition(widgets, w, h, minW, minH, step);
      if (!slot) {
        // Brute force: not even the smallest allowed size fits anywhere.
        const smallest = Math.ceil(minW / step) * step;
        for (let y = 0; y + minH <= ROWS; y++)
          for (let x = 0; x + smallest <= COLS; x += step)
            expect(widgets.some((o) => overlaps({ x, y, w: smallest, h: minH }, o)), `seed ${seed} ${x},${y}`).toBe(true);
        continue;
      }
      expect(whole(slot), `seed ${seed}`).toBe(true);
      expect(slot.x >= 0 && slot.y >= 0 && slot.x + slot.w <= COLS && slot.y + slot.h <= ROWS, `seed ${seed}`).toBe(true);
      expect(slot.w >= minW && slot.h >= minH, `seed ${seed}`).toBe(true);
      expect(slot.x % step === 0 && slot.w % step === 0, `seed ${seed}`).toBe(true);
      expect(widgets.some((o) => overlaps(slot, o)), `seed ${seed}`).toBe(false);
    }
  });
});

describe("portrait raster", () => {
  it("places widgets inside 6 × 12, at least at their minimum size and without overlaps", () => {
    for (const seed of SEEDS) {
      const page = widgetPage(seed);
      const before = JSON.stringify(page);
      const places = portraitLayout(page);
      expect(JSON.stringify(page), `seed ${seed}`).toBe(before);
      const list = [...places.entries()];
      for (const [id, place] of list) {
        const widget = page.find((w) => w.id === id)!;
        expect(validPlacement(place, widget), `seed ${seed} ${id} ${JSON.stringify(place)}`).toBe(true);
        expect(place.x + place.w <= PORTRAIT_COLUMNS && place.y + place.h <= PORTRAIT_ROWS).toBe(true);
      }
      expect(noOverlap(list.map(([, p]) => p)), `seed ${seed}`).toBe(true);
    }
  });

  it("keeps every valid stored place that does not collide with an earlier one", () => {
    for (const seed of SEEDS) {
      const page = widgetPage(seed);
      const places = portraitLayout(page);
      const kept: Placement[] = [];
      for (const widget of page) {
        const stored = widget.portrait;
        if (!validPlacement(stored, widget) || kept.some((k) => overlaps(stored, k))) continue;
        kept.push(stored);
        expect(places.get(widget.id), `seed ${seed} ${widget.id}`).toEqual(stored);
      }
    }
  });

  it("is stable: a stored portrait arrangement comes back unchanged, and the same page gives the same result", () => {
    for (const seed of SEEDS) {
      const page = widgetPage(seed);
      const places = portraitLayout(page);
      const byId = (map: Map<string, Placement>) => Object.fromEntries(map);
      expect(byId(portraitLayout(page)), `seed ${seed}`).toEqual(byId(places));
      const arranged = withPortrait(page, places);
      expect(byId(portraitLayout(arranged)), `seed ${seed}`).toEqual(byId(places));
      // Arranging in portrait never touches the landscape layout.
      expect(arranged.map((w) => [w.x, w.y, w.w, w.h]), `seed ${seed}`).toEqual(page.map((w) => [w.x, w.y, w.w, w.h]));
    }
  });
});

describe("menu bar names", () => {
  it("shows names exactly when every name fits, and a wider bar never hides them again", () => {
    for (const seed of SEEDS) {
      const r = random(seed * 17);
      const items = Array.from({ length: r.int(0, 8) }, () => ({ need: r.int(40, 160), width: r.int(40, 160) }));
      expect(dockFitsNames(items)).toBe(items.every((i) => i.need <= i.width));
      if (dockFitsNames(items)) expect(dockFitsNames(items.map((i) => ({ ...i, width: i.width + r.int(0, 50) })))).toBe(true);
    }
  });
});
