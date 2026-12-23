import { describe, expect, it } from "vitest";
import { flow, lettersOf } from "./direct/lines";
import { windowHeight, windowPick, windowTight } from "./windowPick";
import type { WindowName } from "./windowNames";

const long: WindowName = { title: "Projektplanung für das nächste Quartal", short: "Projektplanung … Quartal", program: "Editor" };
const plain: WindowName = { title: "Rechnungen", short: "Rechnungen", program: "Files" };

describe("an open window in its cell", () => {
  it("has its icon beside the title, or above it where a long word has no room beside one", () => {
    expect(windowPick({ width: 244, height: 52 }, plain)).toMatchObject({ form: "side", title: "Rechnungen", program: true });
    expect(windowPick({ width: 142, height: 66 }, plain)).toMatchObject({ form: "line", title: "Rechnungen", program: true });
    // A cell too flat for a line above two of the title keeps the icon beside them, smaller.
    expect(windowPick({ width: 155, height: 51 }, long)).toMatchObject({ form: "side", icon: 22, title: long.short, program: false });
  });

  it("keeps its form from one card to a higher one", () => {
    // Four of a phone's columns, the rows of a low, a middle and a high card.
    for (const height of [46, 58, 75, 104]) expect(windowPick({ width: 179, height }, long).form, `${height}`).toBe("side");
    for (const height of [58, 75, 104]) expect(windowPick({ width: 131, height }, long).form, `${height}`).toBe("line");
  });

  it("shows the whole title where it has room, before the program's name, else what tells the window from the others", () => {
    expect(windowPick({ width: 190, height: 50 }, long)).toMatchObject({ title: long.short, program: false });
    expect(windowPick({ width: 256, height: 50 }, long)).toMatchObject({ title: long.title, program: false });
    expect(windowPick({ width: 256, height: 66 }, long)).toMatchObject({ title: long.title, program: true });
    expect(windowPick({ width: 256, height: 50 }, plain).program).toBe(true);
    // In three lines, too: the icon already says which program it is. A title of one line leaves its name a place.
    expect(windowPick({ width: 185, height: 68 }, long)).toMatchObject({ form: "side", title: long.title, program: false });
    expect(windowPick({ width: 185, height: 68 }, plain).program).toBe(true);
    // No word is broken for that.
    expect(windowPick({ width: 78, height: 84, alone: true }, long)).toMatchObject({ form: "line", title: long.short, program: true });
  });

  it("counts with the letters of the device", () => {
    const wide = lettersOf(1, (text) => text.length * .75), narrow = lettersOf(1, (text) => text.length * .42), cell = { width: 215, height: 50 };
    expect(windowPick(cell, long, wide).title).toBe(long.short);
    expect(windowPick(cell, long, narrow).title).toBe(long.title);
  });

  it("alone on a high card stands in its middle, everything as large as the card allows", () => {
    const pick = windowPick({ width: 316, height: 540, alone: true }, long);
    expect(pick).toEqual({ form: "top", icon: 56, title: long.title, program: true, small: false });
    expect(windowPick({ width: 316, height: 80, alone: true }, long)).toMatchObject({ form: "side", title: long.title, program: true });
  });

  it("alone on the flattest card says title and program, in smaller letters where they have no room else", () => {
    // One finger high: two lines of the title under the program's name, or beside a larger icon where one line is enough.
    for (const width of [100, 130, 165, 205, 250]) expect(windowPick({ width, height: 48, alone: true }, long), `${width}`).toMatchObject({ form: "line", small: true, program: true });
    expect(windowPick({ width: 165, height: 48, alone: true }, long).title).toBe(long.title);
    expect(windowPick({ width: 345, height: 48, alone: true }, long)).toMatchObject({ form: "side", small: false, title: long.title, program: true });
    expect(windowPick({ width: 165, height: 48, alone: true }, plain)).toMatchObject({ form: "side", program: true });
    expect(windowPick({ width: 130, height: 80, alone: true }, long)).toMatchObject({ form: "line", small: false });
  });

  it("is whole in the sheet, however long", () => {
    const title = "Protokoll ".repeat(30).trim();
    expect(windowPick({ width: 320, height: 64, sheet: true }, { title, short: "Protokoll … 30", program: "Editor" })).toMatchObject({ form: "side", title, program: true });
  });

  it("has two lines for its title in every row of the list, at every width", () => {
    for (let width = 100; width <= 700; width += 7) for (const height of [windowHeight(width), windowTight(width)]) {
      const { form, icon, program } = windowPick({ width, height }, long);
      const inner = height - 8.4, taken = form === "line" ? icon : program ? 15.7 : 0;
      // (A program's name beside a title that needs one line only.)
      if (form === "line" || !program) expect((inner - taken) / (form === "line" ? 16.8 : 18.2), `${width}×${height}`).toBeGreaterThanOrEqual(1.99);
      // A word of 16 letters has room beside the icon, or the whole width below it, in letters of 13 px at least.
      if (width >= 145 && height === windowHeight(width)) expect(flow("Fahrplanauskunft", (width - (width < 180 ? 18 : 22) - (form === "line" ? 0 : icon + 9.8)) / 13).long, `${width}`).toBe(false);
    }
  });
});
