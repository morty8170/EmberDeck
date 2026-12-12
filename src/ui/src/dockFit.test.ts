import { describe, expect, it } from "vitest";
import { dockFitsNames } from "./dockFit";

describe("menu bar names", () => {
  it("shows names only while every one fits its button", () => {
    expect(dockFitsNames([{ need: 80, width: 150 }, { need: 140, width: 150 }])).toBe(true);
    expect(dockFitsNames([{ need: 80, width: 90 }, { need: 140, width: 90 }])).toBe(false); // "Notifications" on a narrow bar
    expect(dockFitsNames([])).toBe(true);
  });
});
