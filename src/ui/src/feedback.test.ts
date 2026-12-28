import { describe, expect, it } from "vitest";
import { fitTiles } from "./tiles";
import { defaultProfile, validateProfile } from "./profile";
import { validColors } from "./themes";

describe("tile grid", () => {
  it("arranges tiles to fill the card", () => {
    // The same four controls previously lost every label when the card grew from 300 to 354 px.
    for (const width of [264, 288, 320, 354, 406])
      expect(fitTiles(4, width, 134, 6)).toEqual({ cols: 2, rows: 2 });
    expect(fitTiles(4, 306, 88, 8)).toEqual({ cols: 4, rows: 1 });
    expect(fitTiles(4, 800, 200)).toMatchObject({ cols: 4, rows: 1 });
    expect(fitTiles(4, 300, 300)).toMatchObject({ cols: 2, rows: 2 });
    expect(fitTiles(6, 300, 600)).toMatchObject({ cols: 2, rows: 3 });
    expect(fitTiles(5, 500, 400).cols * fitTiles(5, 500, 400).rows).toBeGreaterThanOrEqual(5);
  });

  it("has no row lower than 32 px where another grid avoids it", () => {
    // All ten PC controls on a card of 248 and of 216 px: three rows were 30 px high.
    for (const width of [246, 214]) expect(fitTiles(10, width, 114, 12)).toEqual({ cols: 5, rows: 2 });
  });
});

describe("profile changes of 0.19.1", () => {
  it("turns the automatic view switch off once, then keeps the choice", () => {
    const old = defaultProfile();
    old.settings.autoMode = true;
    delete old.settings.autoModeReviewed;
    const migrated = validateProfile(structuredClone(old));
    expect(migrated.settings.autoMode).toBe(false);
    expect(migrated.settings.autoModeReviewed).toBe(true);
    migrated.settings.autoMode = true;
    expect(validateProfile(structuredClone(migrated)).settings.autoMode).toBe(true);
    expect(defaultProfile().settings.autoMode).toBe(false);
  });
  it("checks own colours, saved accents and the widget options", () => {
    expect(validColors({ enabled: true, card: "#112233", hue: 200, chroma: .05 })).toBe(true);
    expect(validColors({ enabled: true, hue: 400 })).toBe(false);
    expect(validColors({ card: "#112233" })).toBe(false);
    const p = defaultProfile();
    p.settings.savedAccents = ["#ff0000", "red"];
    expect(() => validateProfile(structuredClone(p))).toThrow();
    const q = defaultProfile();
    q.layouts.standard[0].widgets[0].config.controlTiles = ["volume", "volume"];
    expect(() => validateProfile(structuredClone(q))).toThrow();
  });
});
