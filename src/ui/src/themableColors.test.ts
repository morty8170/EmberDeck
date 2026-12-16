import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, fromOklch, oklch, parseHex } from "./color";
import { classify, themableCss } from "./themableColors";
import { paletteVars, themePacks } from "./themePacks";
import { lazyStyleFiles, readStyle, styleFiles } from "./test/styles";

/** Every stylesheet the colour step runs over (not the ones marked "fixed-colors"), with its file name; also the ones
 * that load with their part. */
const themable = () => [...[...styleFiles(), ...lazyStyleFiles].map((file) => [file, readStyle(file)] as const), ["setup.css", readFileSync(join(__dirname, "onboarding", "setup.css"), "utf8")] as const,
  ["setup-steps.css", readFileSync(join(__dirname, "onboarding", "setup-steps.css"), "utf8")] as const]
  .filter(([, css]) => !css.startsWith("/* fixed-colors */"));

describe("themable stylesheet colours", () => {
  it("classifies greys, colours and shadows", () => {
    expect(classify(parseHex("#2a252b")!)).toBe("neutral");
    expect(classify(parseHex("#ffffff14")!)).toBe("neutral");
    expect(classify(parseHex("#ef6a5e")!)).toBe("color");
    expect(classify(parseHex("#0000001f")!)).toBe("shade");
    expect(classify(parseHex("#000")!)).toBe("shade");
  });
  it("wraps literals and leaves everything else alone", () => {
    const out = themableCss(".a { color: #fff5ee; white-space: nowrap; box-shadow: 0 1px 0 white, 0 2px #0003; }");
    expect(out).toContain("oklch(from #fff5ee");
    expect(out).toContain("white-space: nowrap");
    expect(out).toContain("oklch(from #ffffff");
    expect(out).toContain("oklch(from #0003 calc(l + var(--tc-hl, 0))");
  });
  it("converts rgb() literals and keeps comments, urls, masks and marked declarations", () => {
    const css = `/* #fff */ .a { background: url(x.svg#abc); mask-image: linear-gradient(black, transparent); color: rgba(255, 255, 255, 0.5); }
.b { color: #fff /* keep-color */; border-color: #000; }`;
    const out = themableCss(css);
    expect(out).toContain("/* #fff */");
    expect(out).toContain("url(x.svg#abc)");
    expect(out).toContain("linear-gradient(black, transparent)");
    expect(out).toContain("oklch(from #ffffff80");
    expect(out).toContain("color: #fff /* keep-color */;");
    expect(out).toContain("border-color: oklch(from #000");
  });
  it("leaves no light-scheme rule whose colours would be remapped a second time", () => {
    // A light literal in a [data-scheme=light] rule is remapped like an Ember colour and comes out dark: the saved-key
    // and connection rows in Integrations turned into dark boxes with dark text (1.04:1). Such a rule either keeps its
    // colours (/* keep-color */) or does not exist; the remap of the dark colours already gives the light look.
    const remapped = themable().flatMap(([file, css]) => [...themableCss(css).matchAll(/([^{}]*\[data-scheme=("light"|light)\][^{}]*)\{([^{}]*)\}/g)]
      .filter((m) => m[3].includes("oklch(from")).map((m) => `${file}: ${m[1].trim()}`));
    expect(remapped).toEqual([]);
  });
});

describe("secondary text (--muted) per theme", () => {
  it("takes the lightness from the palette instead of the remap", () => {
    const base = themableCss(readStyle("base.css"));
    expect(base).toMatch(/--muted: oklch\(from #b6c0d0 var\(--tc-ml, l\) var\(--tc-nc, c\) var\(--tc-nh, h\)\) \/\* keep-color \*\/;/);
  });
  it("stays close to the ink: .08 above it in light themes, .11 below it in dark ones (Winterzauber .9)", () => {
    for (const pack of themePacks)
      for (const scheme of ["light", "dark"] as const) {
        const palette = pack.palettes[scheme];
        const vars = paletteVars(pack, scheme);
        if (!palette) { expect(vars["--tc-ml"]).toBeUndefined(); continue; }
        const muted = Number(vars["--tc-ml"]);
        if (pack.id === "winter" && scheme === "dark") expect(muted).toBe(.9);
        else expect(muted, `${pack.id} ${scheme}`).toBeCloseTo(scheme === "light" ? palette.ink + .08 : palette.ink - .11, 4);
        // On the theme's plain card surface (the remapped #242025) it reads with a wide margin above 4.5:1; the glass
        // over the scenes costs the rest (widget contrast measurement).
        const surface = oklch(parseHex("#242025")!).l;
        const L = Math.min(surface * +vars["--tc-la"] + +vars["--tc-lb"], surface * +vars["--tc-lc"] + +vars["--tc-ld"]);
        const card = parseHex(fromOklch(L, palette.chroma, palette.hue))!, text = parseHex(fromOklch(muted, palette.chroma, palette.hue))!;
        expect(contrastRatio(card, text), `${pack.id} ${scheme}`).toBeGreaterThan(7);
      }
  });
});
