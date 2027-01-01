// What the volume card has room for, from the smallest card of a phone to a whole page, and on every window of the PC.
import { describe, expect, it } from "vitest";
import { levelAxis, volumeForm } from "./volumeForm";

const line = (from: number, step: number, n: number) => Array.from({ length: n }, (_, i) => Math.round(from + i * step));
const every = [line(88, 23, 40), line(60, 19, 45)] as const;

describe("the volume card's form", () => {
  it("runs along its longer side, upright unless the card is clearly wide", () => {
    expect([levelAxis(104, 100), levelAxis(162, 156), levelAxis(336, 661), levelAxis(336, 100), levelAxis(616, 217), levelAxis(120, 60)]).toEqual(["y", "y", "y", "x", "x", "y"]);
  });

  it("has symbol and name on the smallest card, then the mixer's button, and never − and + by itself", () => {
    expect(volumeForm(104, 70)).toMatchObject({ mixer: null, row: false });
    // The smallest one of the PC on 800 × 480.
    expect(volumeForm(116, 82)).toMatchObject({ mixer: "corner" });
    // A phone's small card keeps its tap: the button comes with more room there.
    expect(volumeForm(118, 100, { corner: 150 })).toMatchObject({ mixer: null });
    expect(volumeForm(245, 200)).toMatchObject({ mixer: "corner", row: false });
    expect(volumeForm(245, 96)).toMatchObject({ axis: "x", mixer: "row" });
    for (const w of every[0]) for (const h of every[1]) expect(volumeForm(w, h).steps, `${w} × ${h}`).toBe(false);
  });

  it("counts the symbol beside the name on a flat tile", () => {
    expect(volumeForm(110, 50).room).toBe(110 - 8 - 26);
    expect(volumeForm(110, 70).room).toBe(110 - 8);
  });

  it("with the buttons somebody asked for has −, mute and + first, then the mixer", () => {
    expect(volumeForm(172, 120, { asked: true })).toMatchObject({ steps: true, mixer: null });
    expect(volumeForm(400, 300, { asked: true })).toMatchObject({ steps: true, mixer: "row" });
    expect(volumeForm(230, 100, { asked: true })).toMatchObject({ axis: "x", steps: true, bare: true });
  });

  it("never lets its parts run into each other, at any size and text size", () => {
    for (const scale of [.8, 1, 1.4]) for (const asked of [false, true]) for (const w of every[0]) for (const h of every[1]) {
      const { axis, letters, sign, pad, mixer, steps, row, bare } = volumeForm(w, h, { scale, asked }), where = `${w} × ${h}, text ${scale}${asked ? ", asked" : ""}`;
      const buttons = (steps ? 3 : 0) + (mixer === "row" ? 1 : 0), taken = buttons ? buttons * 44 + (buttons - 1) * 8 : 0, name = bare ? 0 : letters * 5.2;
      expect(letters, where).toBeGreaterThanOrEqual(12);
      if (axis === "x") {
        expect(1.4 * pad + sign + 16 + name + (taken && taken + pad), where).toBeLessThanOrEqual(w + 1);
        if (taken) expect(h, where).toBeGreaterThanOrEqual(46);
      } else {
        expect(taken + 2 * pad, where).toBeLessThanOrEqual(w);
        // The name in its line, the symbol over it, the buttons under them, one in the corner beside or over the symbol.
        if (h >= 64 && w >= 100) expect(pad + (row ? 44 + pad : 0) + letters * 1.2 + sign, where).toBeLessThanOrEqual(h);
        if (mixer === "corner") expect(h - (row ? 44 + pad : 0) - pad - letters * 1.2, where).toBeGreaterThanOrEqual(44 - sign);
      }
    }
  });

  it("shows on a larger card everything a smaller one has", () => {
    const parts = (w: number, h: number) => { const f = volumeForm(w, h); return [f.mixer !== null, f.detail].filter(Boolean).length; };
    for (const h of [80, 100, 160, 220, 400]) for (const from of [100, 400]) {
      const seen = line(from, 20, 12).map((w) => ({ axis: levelAxis(w, h), n: parts(w, h) }));
      seen.forEach((now, i) => { if (i && now.axis === seen[i - 1].axis) expect(now.n, `${from + i * 20} × ${h}`).toBeGreaterThanOrEqual(seen[i - 1].n); });
    }
  });
});
