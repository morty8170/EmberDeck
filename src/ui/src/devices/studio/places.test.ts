// Where the parts of the phone and tablet window stand comes from one function and the window's own size only: switching
// between "Gestalten" and "Einstellungen", turning the device or choosing a card never moves the device or a bar.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { placesFor } from "./places";

const folder = fileURLToPath(new URL(".", import.meta.url));
const sheets = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
const css = (name: string) => readFileSync(folder + name, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Every rule of a sheet with its own selector, queries aside. */
const rules = (name: string) => [...css(name).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));

describe("the places in the window", () => {
  it("come from the window's size alone", () => {
    expect(placesFor(1280, 720)).toEqual({ side: 408, pages: 118, top: 62, row: 62, foot: 70, pad: 16 });
    expect(placesFor(800, 480)).toEqual({ side: 272, pages: 92, top: 54, row: 54, foot: 58, pad: 8 });
    expect(placesFor(1920, 1040)).toEqual({ side: 724, pages: 128, top: 74, row: 74, foot: 78, pad: 16 });
    // A narrow one (a small screen on its side): two rows on top, the button to close stays in the first.
    expect(placesFor(464, 784)).toEqual({ side: 190, pages: 92, top: 126, row: 74, foot: 78, pad: 8 });
  });
  it("leave the device most of the room, in every window from the smallest one on", () => {
    for (let width = 800; width <= 3840; width += 16) for (const height of [480, 600, 720, 900, 1440]) {
      const { side, pages, top, foot, pad } = placesFor(width, height);
      expect(width - side - pages - pad, `${width} px wide`).toBeGreaterThan(width * .42);
      expect(height - top - foot, `${height} px high`).toBeGreaterThan(height * .74);
    }
  });
  it("never jump by more than the window grew", () => {
    for (let width = 640; width < 2600; width++) expect(placesFor(width + 1, 720).side - placesFor(width, 720).side, `${width} px`).toBeLessThanOrEqual(2);
  });
  it("are set nowhere else, for no half and no device", () => {
    const setting = sheets.flatMap((name) => rules(name).filter(({ body }) => /--st-(side|pages|top|foot|pad)\s*:/.test(body)).map(({ selector }) => `${name}: ${selector}`));
    expect(setting).toEqual([]);
    const columns = rules("studio.css").filter(({ body }) => /grid-template/.test(body) && /--st-side/.test(body));
    expect(columns.map(({ selector }) => selector)).toEqual([".phone-studio"]);
  });
  it("the window's own styles ask the window, not the screen", () => {
    const own = ["studio.css", "stage.css", "shelf.css", "still.css", "rail.css", "bars.css", "ui.css"].filter((name) => sheets.includes(name));
    expect(own.flatMap((name) => [...css(name).matchAll(/@media[^{]*(?:width|height)[^{]*/g)].map(([query]) => `${name}: ${query.trim()}`))).toEqual([]);
  });
});
