// Burn-in care in the Standby view (shell/display.ts): the minute pixel shift and the night dimming.
import { describe, expect, it } from "vitest";
import { nightDim, standbyShift } from "./display";

const at = (hours: number, minutes: number) => new Date(2026, 11, 12, hours, minutes);

describe("standbyShift", () => {
  it("moves the content to a new position every minute, at most a few pixels", () => {
    const positions = Array.from({ length: 60 }, (_, minute) => standbyShift(at(3, minute), "standby", false) as Record<string, string>);
    expect(positions[0]).toEqual({ "--shift-x": "-6px", "--shift-y": "-4px" });
    expect(positions[1]).toEqual({ "--shift-x": "1px", "--shift-y": "1px" });
    for (const position of positions) {
      expect(Math.abs(parseInt(position["--shift-x"]))).toBeLessThanOrEqual(6);
      expect(Math.abs(parseInt(position["--shift-y"]))).toBeLessThanOrEqual(4);
    }
    expect(new Set(positions.map((p) => p["--shift-x"] + p["--shift-y"])).size).toBeGreaterThan(10);
  });

  it("does nothing outside Standby or with reduced motion", () => {
    expect(standbyShift(at(3, 5), "standard", false)).toBeUndefined();
    expect(standbyShift(at(3, 5), "standby", true)).toBeUndefined();
  });
});

describe("nightDim", () => {
  it("dims Standby from 22:00 to 7:00", () => {
    expect([at(21, 59), at(22, 0), at(3, 0), at(6, 59), at(7, 0)].map((tick) => nightDim(tick, "standby"))).toEqual([false, true, true, true, false]);
  });

  it("never dims another view", () => {
    expect(nightDim(at(23, 0), "media")).toBe(false);
  });
});
