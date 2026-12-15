// Override layers in the global stylesheets (src/styles): the cascade carries no values that can never apply, and
// !important stays limited to what has to win (reduced motion and transparency, forced colours, GridStack's inline
// sizes, the user's own colours). Values that a later rule with the same selector always replaced made design changes
// guesswork: the rule one found first was often not the one that applied.
import { describe, expect, it } from "vitest";
import { cssRules, deadDeclarations } from "./test/cssRules";
import { readStyle, styleFiles } from "./test/styles";

/** !important declarations at the last consolidation; a new one needs a reason (and this number raised with it).
 * 68 → 71: the -webkit-backdrop-filter twins of the reduced-transparency and forced-colours overrides (glass.css), which
 * Safari before 18 on iPhone and iPad reads instead of backdrop-filter. 71 → 72: the music visualizers keep their glide
 * against the blanket transition: none of reduced motion (nowplaying.css, 0.30.0). */
const IMPORTANT_LIMIT = 72;
const files = styleFiles();
const rules = files.flatMap((file) => cssRules(readStyle(file), file));

describe("stylesheet layers", () => {
  it("are read completely", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(rules.length).toBeGreaterThan(2500);
    expect(rules.every((r) => r.selector && !r.selector.includes("{"))).toBe(true);
  });

  it("find a value that a later rule with the same selector always replaces", () => {
    const sample = cssRules(".a { color: red; gap: 1px } @media (x) { .a { color: blue; padding-top: 2px } } .a { color: green; padding: 0 } .b { color: red }");
    expect(deadDeclarations(sample)).toHaveLength(3);
    // A later rule that applies only sometimes does not replace an unconditional one; !important wins either way.
    expect(deadDeclarations(cssRules(".a { color: red } @media (x) { .a { color: blue } }"))).toEqual([]);
    expect(deadDeclarations(cssRules(".a { color: red !important } @media (x) { .a { color: blue } }"))).toHaveLength(1);
  });

  it("carry no declaration that never applies", () => {
    expect(deadDeclarations(rules)).toEqual([]);
  });

  it("keep !important rare", () => {
    const count = files.reduce((sum, file) => sum + (readStyle(file).replace(/\/\*[\s\S]*?\*\//g, "").match(/!\s*important/gi) ?? []).length, 0);
    expect(count).toBeLessThanOrEqual(IMPORTANT_LIMIT);
  });
});
