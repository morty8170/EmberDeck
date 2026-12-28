import { describe, expect, it } from "vitest";
import { mixerSelection, mixerStripCapacity, volumeStep } from "./mixer";
import type { Widget } from "./types";

// Which programs a mixer shows, their places and their levels: mixerRule.test.ts.
describe("how many strips a mixer card has room for", () => {
  it("counts the width alone, never fewer than two; larger text gets wider strips, smaller text never narrower ones", () => {
    const places = (width: number, text = 1) => mixerStripCapacity(width, 8, text);
    expect([80, 140, 206, 280, 350, 660].map((width) => places(width))).toEqual([2, 2, 3, 4, 5, 9]);
    expect(places(280, 1.4)).toBe(3);
    expect(places(280, .8)).toBe(places(280));
  });
});

describe("− and + on the volume tile", () => {
  it("steps to the next multiple of 5 %, within 0-100 %", () => {
    expect(volumeStep(0.47, 1)).toBe(0.5);
    expect(volumeStep(0.47, -1)).toBe(0.45);
    expect(volumeStep(0.5, 1)).toBe(0.55);
    expect(volumeStep(0.5, -1)).toBe(0.45);
    expect(volumeStep(0.995, 1)).toBe(1);
    expect(volumeStep(1, 1)).toBe(1);
    expect(volumeStep(0.02, -1)).toBe(0);
    expect(volumeStep(0, -1)).toBe(0);
  });
});

describe("the card whose choice a mixer without one of its own uses", () => {
  it("is the one it was opened from, else one on the page, else any", () => {
    const mixer = (id: string) => ({ id, kind: "mixer", x: 0, y: 0, w: 4, h: 3, config: {} }) as Widget, a = mixer("a"), b = mixer("b");
    expect(mixerSelection([a, b], [b], "a")).toBe(a);
    expect(mixerSelection([a, b], [b], null)).toBe(b);
    expect(mixerSelection([a, b], [], null)).toBe(a);
    expect(mixerSelection([], [], null)).toBeUndefined();
  });
});
