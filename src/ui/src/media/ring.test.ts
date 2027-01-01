// The circle around a cover: which place a finger means, that a pull past the top stays at the end; and the music in its four looks:
// even all around, closed without a seam, inside its field, each look a shape of its own.
import { describe, expect, it } from "vitest";
import { visualizerStyles } from "../bars";
import { allBlocks, around, BANDS, bodyOf, follow, GAP, musicPath, polar, reach, RING, SAMPLE, STEPS, strokeOf, turnOf, wayAround } from "./ring";

describe("the ring as a timeline", () => {
  it("reads the place from the top, clockwise, and finds it again", () => {
    expect([turnOf(0, -10), turnOf(10, 0), turnOf(0, 10), turnOf(-10, 0)]).toEqual([0, .25, .5, .75]);
    for (let turn = 0; turn < 1; turn += .05) expect(turnOf(...polar(RING.line, turn))).toBeCloseTo(turn, 3);
  });

  it("follows the finger the short way and stops at both ends", () => {
    expect(follow(.2, .3)).toBeCloseTo(.3);
    expect(follow(.3, .2)).toBeCloseTo(.2);
    // Past the top from the end: the end, not the beginning. And the other way round.
    expect(follow(.97, .04)).toBe(1);
    expect(follow(.03, .95)).toBe(0);
    // A pull in steps past the top and back again.
    let at = .9;
    for (const turn of [.95, .99, .02, .1, .05, .98, .9]) at = follow(at, turn);
    expect(at).toBeCloseTo(.9);
  });

  it("goes once around from the top, clockwise", () => {
    expect(wayAround()).toBe(`M0 -${RING.line}A${RING.line} ${RING.line} 0 0 1 0 ${RING.line}A${RING.line} ${RING.line} 0 0 1 0 -${RING.line}`);
  });

  it("gives a finger at least 44 px, and leaves most of the cover to play and pause", () => {
    for (const side of [180, 240, 312, 374, 598, 912]) {
      const { from, to } = reach(side), px = side / (2 * RING.half);
      expect((to - from) * px, `${side}`).toBeGreaterThan(side < 200 ? 38 : 43.9);
      // The part of the cover that plays and pauses: at least a finger.
      expect(2 * Math.min(from, RING.record.cover) * px, `${side}`).toBeGreaterThanOrEqual(Math.max(44, .54 * side));
      expect(to).toBeGreaterThan(RING.half);
    }
  });
});

const places = [RING.record.music, RING.card.music], numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
/** How far from the middle a path's points lie (the two of every stroke; of a curve also those that only bend it). */
const radii = (d: string) => { const all = numbers(d); return Array.from({ length: all.length / 2 }, (_, i) => Math.hypot(all[2 * i]!, all[2 * i + 1]!)); };
const uneven = Array.from({ length: BANDS }, (_, i) => .15 + .8 * Math.abs(Math.sin(i * 1.7)));

describe("the music around the cover", () => {
  it("has about a sixth of the side on a card, and a good part of it inside the record's timeline", () => {
    const share = ({ from, to }: { from: number; to: number }) => (to - from) / (2 * RING.half);
    expect(share(RING.card.music)).toBeGreaterThan(.155);
    expect(share(RING.record.music)).toBeGreaterThan(.11);
    expect(RING.record.music.to + strokeOf("line", RING.record.music, true).width / 2).toBeLessThan(RING.line - 4);
    for (const place of [RING.record, RING.card]) expect(place.music.from).toBeGreaterThan(place.cover);
    expect(RING.card.music.to).toBeLessThanOrEqual(RING.half);
  });

  it("goes through the bands twice, so top and bottom, left and right are alike, and closes with the band it begins with", () => {
    for (const count of [24, 48, 72, 96]) {
      const all = around(uneven, count), half = count / 2;
      expect(all).toHaveLength(count);
      expect(all.slice(0, half)).toEqual(all.slice(half));
      expect(all).toEqual([...all].reverse());
      expect(all[0]).toBe(all.at(-1));
      // No band is left out: the loudest of all stands there.
      expect(Math.max(...all)).toBe(Math.max(...uneven));
    }
  });

  it("stays in its field at every level, for every look and size", () => {
    for (const field of places) for (const look of visualizerStyles) for (const fine of [true, false]) for (const levels of [[], Array(BANDS).fill(1), uneven, SAMPLE, uneven.map((v, i) => i % 2 ? v : 0)]) {
      const at = `${look} ${fine}`, all = radii(musicPath(look, levels, field, fine)), { width } = strokeOf(look, field, fine), over = look === "blocks" ? 0 : width / 2;
      expect(Math.min(...all), at).toBeGreaterThanOrEqual(field.from - .2);
      // (A curve's bending points may lie a little farther out than the curve.)
      expect(Math.max(...all) + over, at).toBeLessThanOrEqual(field.to + (look === "line" || look === "wave" ? 4 : 1));
      expect(musicPath(look, levels, field, fine)).not.toMatch(/NaN|Infinity/);
    }
  });

  it("draws the curves closed and smooth: at the seam as everywhere else", () => {
    for (const look of ["line", "wave"] as const) for (const fine of [true, false]) {
      const d = musicPath(look, uneven, places[0]!, fine), all = numbers(d);
      expect(d.endsWith("Z")).toBe(true);
      // It ends where it began …
      expect(all.slice(-2)).toEqual(all.slice(0, 2));
      // … and in the same direction: the last bending point, the seam and the first one lie on one line.
      const [x, y] = all, [c, e] = [all[2]! - x!, all[3]! - y!], [a, b] = [x! - all[all.length - 4]!, y! - all[all.length - 3]!];
      expect(Math.abs(a * e - b * c) / (Math.hypot(a, b) * Math.hypot(c, e)), `${look} ${fine}`).toBeLessThan(.06);
    }
  });

  it("is a different shape in every look, at rest and in motion", () => {
    for (const levels of [[], uneven]) expect(new Set(visualizerStyles.map((look) => musicPath(look, levels, places[1]!, true))).size).toBe(4);
    // Strokes are strokes, a curve is one line; only the wave has a body, with a hole for the cover.
    expect((["bars", "blocks", "line"] as const).map((look) => musicPath(look, uneven, places[1]!, true).match(/M/g)!.length)).toEqual([96, 48, 1]);
    expect(bodyOf(musicPath("wave", uneven, places[1]!, true), places[1]!).match(/M/g)).toHaveLength(2);
  });

  it("lights whole segments of the blocks only, one of them in silence", () => {
    for (const field of places) {
      const step = (field.to - field.from) / STEPS, ends = (levels: readonly number[]) => [...new Set(radii(musicPath("blocks", levels, field, true)).filter((_, i) => i % 2).map((r) => Math.round((r + GAP - field.from) / step * 100) / 100))].sort();
      for (const end of ends(uneven)) expect(Math.abs(end - Math.round(end))).toBeLessThan(.02);
      expect(ends([]).map(Math.round)).toEqual([1]);
      expect(Math.max(...radii(allBlocks(field, true)))).toBeCloseTo(field.to - GAP, 0);
    }
  });
});
