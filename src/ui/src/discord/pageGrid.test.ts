// Where the parts of the Discord page stand (pageGrid.ts): every screen has its own arrangement, and a part this device may not show
// leaves no empty place.
import { describe, expect, it } from "vitest";
import { formOf, gridOf, hasTabs, leavesInHead, type Form } from "./pageGrid";

const forms: Form[] = ["wide", "bar", "tall", "long", "low", "phone", "across"];
/** The parts of a grid-template, row by row. */
const parts = (grid: string) => [...grid.matchAll(/"([^"]+)"/g)].map(([, row]) => row);
const columns = (grid: string) => grid.split(" / ")[1].match(/minmax\([^)]*\)|clamp\([^)]*\)|\S+/g)!.length;

describe("the forms of the Discord page", () => {
  it.each([
    ["PC 1280 x 800", 1256, 712, "wide"], ["PC 1024 x 600", 1000, 512, "wide"], ["PC 1920 x 1080", 1896, 992, "wide"], ["PC 1920 x 480", 1896, 392, "bar"], ["PC 800 x 480", 776, 392, "low"],
    ["PC 480 x 800", 456, 712, "phone"], ["PC 600 x 1024", 576, 936, "tall"], ["PC 800 x 1280", 776, 1190, "tall"], ["PC 480 x 1920", 456, 1830, "long"],
    ["phone", 378, 760, "phone"], ["phone on its side", 832, 366, "across"], ["small phone on its side", 728, 336, "across"], ["tablet", 1168, 796, "wide"], ["tablet upright", 808, 1150, "tall"],
  ] as [string, number, number, Form][])("%s", (_, width, height, form) => { expect(formOf(width, height)).toBe(form); });

  it("have wider columns for larger letters: where three or two would be too narrow, a tab leads to the others", () => {
    expect([formOf(1000, 512, 1.4), formOf(576, 936, 1.4), formOf(1256, 712, 1.4), formOf(776, 1190, 1.4)]).toEqual(["low", "phone", "wide", "tall"]);
  });

  it("have the call and the keys in every one, and everything that there is", () => {
    for (const form of forms) for (const tree of [true, false]) for (const side of ["chat", "stack", null] as const) {
      const grid = gridOf(form, { tree, side }), rows = parts(grid), all = new Set(rows.flatMap((row) => row.split(" ")));
      expect([form, all.has("call"), all.has("keys")]).toEqual([form, true, true]);
      if (!hasTabs(form)) expect([form, tree, side, all.has("tree"), form !== "across" && all.has("side")]).toEqual([form, tree, side, tree, form !== "across" && !!side]);
      // Every row has as many places as there are columns.
      for (const row of rows) expect([grid, row.split(" ").length]).toEqual([grid, columns(grid)]);
    }
  });

  it("give the mixer more width for larger letters, so the microphone keeps its column, and the chat never more", () => {
    const side = (form: Form, kind: "chat" | "stack", text: number) => gridOf(form, { tree: true, side: kind, text }).split(" ").at(form === "wide" || form === "bar" ? -2 : 0);
    for (const form of ["wide", "bar"] as const) {
      expect([form, side(form, "stack", 1.4)]).not.toEqual([form, side(form, "stack", 1)]);
      expect([form, side(form, "chat", 1.4)]).toEqual([form, side(form, "chat", 1)]);
    }
  });

  it("leave only where the keys have no third place far from the microphone in the call's own line", () => {
    expect(forms.filter(leavesInHead)).toEqual(["phone", "across"]);
  });
});
