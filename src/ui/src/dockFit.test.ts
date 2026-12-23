import { describe, expect, it } from "vitest";
import { dockFitsNames, editNames, type EditMeasure } from "./dockFit";

describe("menu bar names", () => {
  it("shows names only while every one fits its button", () => {
    expect(dockFitsNames([{ need: 80, width: 150 }, { need: 140, width: 150 }])).toBe(true);
    expect(dockFitsNames([{ need: 80, width: 90 }, { need: 140, width: 90 }])).toBe(false); // "Notifications" on a narrow bar
    expect(dockFitsNames([])).toBe(true);
  });
});

describe("the layout editor's bar", () => {
  const minor: EditMeasure = { beside: 130, below: 84, minor: true }, main: EditMeasure = { beside: 110, below: 60, minor: false };
  const items = [minor, minor, minor, main, main, main];
  it("puts the names beside the icons, below them, then keeps those of the main steps, as the room shrinks", () => {
    // Equally wide buttons: the widest name decides.
    expect(editNames(items, 6 * 130, 50)).toBe("beside");
    expect(editNames(items, 6 * 130 - 1, 50)).toBe("below");
    expect(editNames(items, 6 * 84, 50)).toBe("below");
    expect(editNames(items, 6 * 84 - 1, 50)).toBe("main");
    expect(editNames(items, 3 * 60 + 3 * 50, 50)).toBe("main");
    expect(editNames(items, 3 * 60 + 3 * 50 - 1, 50)).toBe("none");
  });
  it("counts a bar without minor buttons the same way", () => {
    expect(editNames([main, main], 220, 50)).toBe("beside");
    expect(editNames([main, main], 119, 50)).toBe("none");
  });
});
