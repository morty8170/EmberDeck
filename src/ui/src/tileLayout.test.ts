// Single tiles of the PC controls (and the switch widgets) read from the stylesheet: on a flat tile the icon goes beside
// the text from about 130 px, so the smallest PC controls card (3 × 2) shows name and state in full. Rendered sizes come
// from the headless showcase with demo data (1280 × 720: tiles 131 × 77 px; stacked, "Aus" under "Mikro stumm" was cut
// off at 73 %); this test keeps the thresholds from sliding back. The icon beside the text must not grow with the height
// on these narrow tiles, or the 3 × 3 card in edit mode breaks its names (WID-040).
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
/** A CSS length from px, cqw, cqh, min(), max() and clamp() for a container of w × h px. */
function length(expr: string, w: number, h: number) {
  const s = expr.replace(/\s+/g, "");
  let i = 0;
  const value = (): number => {
    const fn = /^(min|max|clamp)\(/.exec(s.slice(i));
    if (fn) {
      i += fn[0].length;
      const args = [value()];
      while (s[i] === ",") { i++; args.push(value()); }
      expect(s[i++], expr).toBe(")");
      return fn[1] === "min" ? Math.min(...args) : fn[1] === "max" ? Math.max(...args) : Math.min(Math.max(args[0], args[1]), args[2]);
    }
    const n = /^([\d.]+)(px|cqw|cqh)/.exec(s.slice(i));
    expect(n, expr).not.toBeNull();
    i += n![0].length;
    return n![2] === "px" ? Number(n![1]) : Number(n![1]) * (n![2] === "cqw" ? w : h) / 100;
  };
  return value();
}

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

  // Headless with demo data at 1280 × 720: a 3 × 2 card has 131 × 77 px tiles, a 3 × 3 card in edit mode (its header
  // takes room) 131 × 106 px; both take the row layout. The longest words need about 81 px at the tile's 16.5 px
  // ("protection" 81.4, "Lautstärke" 80.9). A 34 px icon left the 3 × 3 tile 77 px: "OLED protecti…", "Lautstärk-e".
  it.each([["3 × 2", 129, 75], ["3 × 3 in edit mode", 129, 104]])("leave whole words beside the icon on a %s card at 1280 × 720", (_card, w, h) => {
    const row = containerBlock(/max-height:\s*104px\)\s*and\s*\(min-width/);
    const narrow = containerBlock(/min-width:\s*[\d.]+px\)\s*and\s*\(max-width/);
    // Inside the 1 px border; the tile takes the row layout with the narrow tiles' gaps.
    expect(h).toBeLessThanOrEqual(px(row.condition, "max-height"));
    expect(w).toBeGreaterThanOrEqual(px(narrow.condition, "min-width"));
    expect(w).toBeLessThan(px(narrow.condition, "max-width"));
    const icon = length(/\.deck-tile-icon svg\s*\{\s*width:\s*([^;]+);/.exec(row.body)![1], w, h);
    expect(icon).toBeGreaterThanOrEqual(24);
    expect(w - 2 * px(narrow.body, "padding-inline") - px(narrow.body, "gap") - icon).toBeGreaterThanOrEqual(82);
  });

  it("keeps the card's minimum and default size", () => {
    expect(widgetCatalog.controls).toMatchObject({ minW: 3, minH: 2, w: 4, h: 2 });
  });
});
