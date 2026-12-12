import { describe, expect, it } from "vitest";
import { glassQualityFor } from "./glass";

const frames = (count: number, ms: number) => Array.from({ length: count }, () => ms);

describe("automatic glass quality", () => {
  it("keeps the full glass at a normal frame rate, also with a few slow frames", () => {
    expect(glassQualityFor(frames(180, 16.7))).toBe("full");
    expect(glassQualityFor([...frames(150, 16.7), ...frames(30, 80)])).toBe("full");
    expect(glassQualityFor(frames(120, 33))).toBe("full");
  });
  it("lowers it when the frame rate stays low or many frames are long", () => {
    expect(glassQualityFor(frames(60, 45))).toBe("simple");
    expect(glassQualityFor([...frames(60, 16.7), ...frames(40, 70)])).toBe("simple");
  });
  it("decides nothing from too few frames (hidden window, short sample)", () => {
    expect(glassQualityFor(frames(10, 100))).toBeNull();
    expect(glassQualityFor([])).toBeNull();
  });
});
