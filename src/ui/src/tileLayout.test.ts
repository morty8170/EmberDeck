// Single tiles of the PC controls (and the switch widgets) read from the stylesheet: on a flat tile the icon goes beside
// the text from about 130 px, so the smallest PC controls card (3 × 2) shows name and state in full. Rendered sizes come
// from the headless showcase with demo data (1280 × 720: tiles 131 × 77 px; stacked, "Aus" under "Mikro stumm" was cut
// off at 73 %); this test keeps the thresholds from sliding back.
import { describe, expect, it } from "vitest";
import { widgetCatalog } from "./profile";
import { readStyle } from "./test/styles";

const css = readStyle("tiles.css").replace(/\/\*[\s\S]*?\*\//g, "");
/** The body of the first `@container tile (…) { … }` block whose condition matches. */
function containerBlock(condition: RegExp) {
  const at = [...css.matchAll(/@container tile ([^{]+)\{/g)].find((m) => condition.test(m[1]));
  expect(at, String(condition)).toBeDefined();
  let depth = 0, i = at!.index! + at![0].length - 1;
  const start = i + 1;
  for (; i < css.length; i++) { if (css[i] === "{") depth++; else if (css[i] === "}" && --depth === 0) break; }
  return { condition: at![1], body: css.slice(start, i) };
}
const px = (text: string, feature: string) => Number(new RegExp(`${feature}:\\s*([\\d.]+)px`).exec(text)?.[1]);

describe("PC control tiles", () => {
  it("put the icon beside the text on flat tiles from about 130 px", () => {
    const row = containerBlock(/max-height:\s*104px\)\s*and\s*\(min-width/);
    expect(row.body).toMatch(/flex-direction:\s*row/);
    // A 131 px tile (3 × 2 card at 1280 × 720) is 129 px inside its 1 px border: the query must take it.
    expect(px(row.condition, "min-width")).toBeLessThanOrEqual(129);
    // Below 104 px the tile shows its icon only; the row layout must not start there.
    expect(px(row.condition, "min-width")).toBeGreaterThan(104);
  });

  it("leaves the narrow row tiles the width for whole words (\"Lautstärke\" broke inside the word at 10 px gaps)", () => {
    const narrow = containerBlock(/min-width:\s*[\d.]+px\)\s*and\s*\(max-width/);
    expect(px(narrow.condition, "max-width")).toBeLessThan(170);
    expect(px(narrow.body, "gap")).toBeLessThanOrEqual(6);
    expect(px(narrow.body, "padding-inline")).toBeLessThanOrEqual(6);
  });

  it("keeps the card's minimum and default size", () => {
    expect(widgetCatalog.controls).toMatchObject({ minW: 3, minH: 2, w: 4, h: 2 });
  });
});
