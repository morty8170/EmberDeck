// How the HDR card divides its room (hdrFace.ts): all switches equal, as many as fit, the rest behind "+N", every one of them
// large enough for a finger, and a larger card never with less than a smaller one.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import { hdrFace, withLine, type HdrFace, type HdrRoom } from "./hdrFace";

const em = (text: string) => nameWidth(text, 1);
const words = ["HDR aus", "HDR an"];
const room = (width: number, height: number, scale = 1): HdrRoom => ({ width, height, scale, gap: 7, em });
const named = [["Links"], ["Mitte"], ["Rechts"], ["Bildschirm 4", "Nr. 4"], ["Bildschirm 5", "Nr. 5"], ["Bildschirm 6", "Nr. 6"]];
const face = (count: number, width: number, height: number, scale = 1, names = named) => hdrFace(names.slice(0, count), words, room(width, height, scale));
/** Where every cell and the "+N" lie, in px. */
function boxes(f: HdrFace, width: number, height: number) {
  const cells = f.chip === "cell" ? f.shown + 1 : f.shown, all: { w: number; h: number }[] = [];
  for (let i = 0; i < cells; i++) all.push({ w: f.width, h: f.height });
  if (f.chip === "side") all.push({ w: f.chipSize, h: height });
  if (f.chip === "below") all.push({ w: width, h: f.chipSize });
  if (f.chip === "all") all.push({ w: width, h: height });
  return all;
}
/** From the smallest card on 800 x 480 to a whole page on a large screen, in steps of about half a cell. */
const sizes = [100, 120, 140, 170, 200, 240, 270, 320, 400, 520, 700, 1000, 1500].flatMap((w) => [62, 78, 96, 110, 130, 160, 200, 260, 340, 460, 640, 900].map((h) => [w, h] as const));

describe("the room of the HDR card", () => {
  it("shows two screens below each other on the usual card, with symbol, whole name, word and switch", () => {
    const f = face(2, 325, 126);
    expect([f.look, f.cols, f.rows, f.shown, f.chip]).toEqual(["row", 1, 2, 2, null]);
    expect(f.icon).toBeGreaterThan(17);
    expect(f.toggle).toBeGreaterThan(33);
    expect(f.wording).toEqual([0, 0]);
  });

  it("puts them side by side on a wide, flat card", () => {
    const f = face(2, 640, 80);
    expect([f.cols, f.rows, f.shown]).toEqual([2, 1, 2]);
  });

  it("makes one screen the whole card", () => {
    for (const [w, h] of sizes) {
      const f = face(1, w, h, 1, [["Hauptbildschirm", "Bildschirm"]]);
      expect([f.cols, f.rows, f.shown, f.chip, f.width, f.height], `${w}x${h}`).toEqual([1, 1, 1, null, w, h]);
      // The smallest card of the smallest window is about 115 x 85.
      if (w >= 110 && h >= 78) expect(f.toggle, `${w}x${h}`).toBeGreaterThan(0);
    }
  });

  it("keeps every switch and the +N at 44 px or more and inside the card, at every size and count", () => {
    for (const [w, h] of sizes) for (let count = 1; count <= 6; count++) for (const scale of [.8, 1, 1.4]) {
      const f = face(count, w, h, scale), at = `${count} on ${w}x${h} at ${scale}`;
      for (const box of boxes(f, w, h)) { expect(box.w, at).toBeGreaterThanOrEqual(43.9); expect(box.h, at).toBeGreaterThanOrEqual(43.9); }
      const g = 7, across = f.cols * f.width + (f.cols - 1) * g + (f.chip === "side" ? g + f.chipSize : 0), down = f.rows * f.height + (f.rows - 1) * g + (f.chip === "below" ? g + f.chipSize : 0);
      expect(across, at).toBeLessThanOrEqual(w + .1);
      expect(down, at).toBeLessThanOrEqual(h + .1);
      expect(f.shown < count, at).toBe(f.chip !== null);
      // Only a card too small for one switch beside the way to the others is that way as a whole.
      expect(f.shown === 0, at).toBe(f.chip === "all");
      if (w >= 120 && h >= 96) expect(f.shown, at).toBeGreaterThanOrEqual(1);
      expect((f.chip === "cell" ? f.shown + 1 : f.shown) <= f.cols * f.rows, at).toBe(true);
    }
  });

  it("keeps every text readable and inside its switch", () => {
    for (const [w, h] of sizes) for (let count = 1; count <= 6; count++) for (const scale of [.8, 1, 1.4]) {
      const f = face(count, w, h, scale), at = `${count} on ${w}x${h} at ${scale}, ${f.look}`;
      expect(f.name, at).toBeGreaterThanOrEqual(13);
      expect(f.small, at).toBeGreaterThanOrEqual(12);
      const beside = f.look === "row" ? (f.icon ? f.icon + f.space : 0) + (f.toggle ? f.toggle + f.space : 0) : 0;
      const text = f.width - 2 * f.side - beside;
      for (const [i, choice] of f.wording.entries()) expect(em(named[i][choice]) * f.name, at).toBeLessThanOrEqual(text + .1);
      for (const word of ["HDR aus", "HDR an"]) expect(em(word) * f.small, at).toBeLessThanOrEqual(text + .1);
      const lines = (f.name + f.small) * 1.22, toggle = f.toggle * .575;
      const used = f.look === "row" ? Math.max(lines, f.icon, toggle) : f.look === "corner" ? Math.max(f.icon, toggle) + f.space + lines
        : (f.icon ? f.icon + f.space : 0) + lines + (f.toggle ? f.space + toggle : 0);
      expect(used, at).toBeLessThanOrEqual(f.height);
    }
  });

  it("never shows less on a larger card", () => {
    const less: string[] = [];
    for (let count = 1; count <= 6; count++) for (const [w, h] of sizes) for (const [ww, hh] of sizes) {
      if (ww < w || hh < h || (ww === w && hh === h)) continue;
      const small = face(count, w, h), large = face(count, ww, hh);
      if (large.shown < small.shown) less.push(`${count}: ${w}x${h} shows ${small.shown}, ${ww}x${hh} ${large.shown}`);
    }
    expect(less).toEqual([]);
  });

  it("never mixes long and short names", () => {
    for (const [w, h] of sizes) for (let count = 4; count <= 6; count++) {
      const some = named.slice(3, count), used = new Set(hdrFace(some, words, room(w, h)).wording);
      expect(used.size, `${count - 3} on ${w}x${h}`).toBe(1);
    }
    // One is a little wider than the others: all of them give way.
    const wide = [["Bildschirm 1", "Nr. 1"], ["Bildschirm 44", "Nr. 44"]], mixed = sizes.filter(([w, h]) => new Set(hdrFace(wide, words, room(w, h)).wording).size > 1);
    expect(mixed).toEqual([]);
    expect(sizes.some(([w, h]) => hdrFace(wide, words, room(w, h)).wording.every((i) => i === 1))).toBe(true);
  });

  it("has a quiet line below the switches only where it takes nothing from them", () => {
    const line = (w: number, h: number, count = 2) => withLine(named.slice(0, count), words, room(w, h), 21);
    expect([line(325, 126)?.shown, line(230, 104), line(116, 96), line(230, 104, 5)]).toEqual([2, null, null, null]);
    const lost: string[] = [];
    for (let count = 1; count <= 6; count++) for (const [w, h] of sizes) {
      const f = line(w, h, count);
      if (f && (f.shown < count || !f.icon || !f.toggle || f.wording.some(Boolean))) lost.push(`${count} on ${w}x${h}`);
    }
    expect(lost).toEqual([]);
  });

  it("gives larger letters to a larger text size where there is room", () => {
    expect(face(2, 500, 260, 1.4).name).toBeGreaterThan(face(2, 500, 260).name);
  });
});
