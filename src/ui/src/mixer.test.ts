import { describe, expect, it } from "vitest";
import { columnMost, loose, mixerSelection, mixerStripCapacity, volumeStep } from "./mixer";
import type { Widget } from "./types";

// Which programs a mixer shows, their places and their levels: mixerRule.test.ts.
describe("how many strips a mixer card has room for", () => {
  it("counts the width alone, never fewer than two; larger text gets wider strips, smaller text never narrower ones", () => {
    const places = (width: number, text = 1) => mixerStripCapacity(width, 8, text);
    expect([80, 140, 206, 280, 350, 660].map((width) => places(width))).toEqual([2, 2, 3, 4, 5, 10]);
    expect(places(280, 1.4)).toBe(3);
    expect(places(280, .8)).toBe(places(280));
    // Beside a call (the page "Discord") the output, three programs and the microphone share this width.
    expect(mixerStripCapacity(318, 4, 1)).toBe(5);
    // A row too low for two lines: rather one channel less than names that end in the middle.
    expect([false, true].map((low) => mixerStripCapacity(326, 4, 1.08, low))).toEqual([5, 4]);
  });

  it("are at most 100 px wide, with larger text as much wider as it is larger, with smaller text no narrower", () => {
    expect([.8, 1, 1.2, 1.4].map((text) => columnMost(text))).toEqual([100, 100, 120, 140]);
  });
});

describe("a program's name of one word", () => {
  it("may break before a capital or a number and after “_”; with a space it breaks there only", () => {
    expect(loose("SkylineDriftNorth").split("\u200b")).toEqual(["Skyline", "Drift", "North"]);
    expect(loose("voice2client_win64").split("\u200b")).toEqual(["voice", "2client_", "win", "64"]);
    for (const name of ["Demo-Player", "DemoPlayer Studio", "browser", "Ausgabe"]) expect(loose(name)).toBe(name);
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
