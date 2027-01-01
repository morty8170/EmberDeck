// Override layers in the start stylesheets (src/styles, src/design): the cascade carries no values that can never apply, and
// !important stays limited to what has to win (reduced motion and transparency, forced colours, GridStack's inline
// sizes, the user's own colours). Values that a later rule with the same selector always replaced made design changes
// guesswork: the rule one found first was often not the one that applied.
import { describe, expect, it } from "vitest";
import { cssRules, deadDeclarations } from "./test/cssRules";
import { bundleOrder, readStyle, styleFiles } from "./test/styles";

/** !important declarations at the last consolidation; a new one needs a reason (and this number raised with it).
 * 68 → 71: the -webkit-backdrop-filter twins of the reduced-transparency and forced-colours overrides (glass.css), which
 * Safari before 18 on iPhone and iPad reads instead of backdrop-filter. 71 → 72: the music visualizers keep their glide
 * against the blanket transition: none of reduced motion (nowplaying.css, 0.30.0). 68 → 69: the tap feedback lights up without
 * movement against the blanket animation: none (themefx.css, .fx-calm). */
const IMPORTANT_LIMIT = 69;
/** The Classic and Glass layer (src/design), 17 of them for reduced transparency and more contrast (refraction.css).
 * Contrast themes count on their own: every edge and fill there has to win against more specific rules that partly load
 * later. */
const DESIGN_LIMIT = 44, CONTRAST_LIMIT = 24;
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
    const count = (group: string[]) => group.reduce((sum, file) => sum + (readStyle(file).replace(/\/\*[\s\S]*?\*\//g, "").match(/!\s*important/gi) ?? []).length, 0);
    const design = files.filter((file) => file.startsWith("../design/"));
    expect(count(files.filter((file) => !design.includes(file)))).toBeLessThanOrEqual(IMPORTANT_LIMIT);
    expect(count(design.filter((file) => !file.endsWith("/contrast.css")))).toBeLessThanOrEqual(DESIGN_LIMIT);
    expect(count(["../design/contrast.css"])).toBeLessThanOrEqual(CONTRAST_LIMIT);
  });

  it("are read in the order of the build, the design layer last and contrast themes at its end", () => {
    for (const entry of ["main.tsx", "remote/RemoteApp.tsx"]) {
      const order = bundleOrder(entry).map((file) => file.startsWith("styles/") ? file.slice(7) : `../${file}`);
      const shared = files.filter((file) => order.includes(file));
      expect(order.filter((file) => shared.includes(file)), entry).toEqual(shared);
      // What a component imports itself stands before the global sheets; a design file there would lose every tie.
      const first = order.indexOf("base.css");
      expect(first, entry).toBeGreaterThan(0);
      expect(order.slice(0, first).filter((file) => file.startsWith("../design/")), entry).toEqual([]);
    }
    const index = files.slice(0, files.indexOf("../design/contrast.css") + 1);
    const start = index.findIndex((file) => file.startsWith("../design/"));
    expect(index.slice(start).every((file) => file.startsWith("../design/"))).toBe(true);
  });
});
