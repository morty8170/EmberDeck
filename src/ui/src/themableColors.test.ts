import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, fromOklch, oklch, parseHex } from "./color";
import { channelTokens, classify, paletteScopes, themableColorsPlugin, themableCss } from "./themableColors";
import { paletteVars, themePacks } from "./themePacks";
import { lazyStyleFiles, readStyle, styleFiles } from "./test/styles";
import { tintAt } from "./test/surfaces";

/** Every stylesheet the colour step runs over (not the ones marked "fixed-colors"), with its file name; also the ones
 * that load with their part. */
const themable = () => [...[...styleFiles(), ...lazyStyleFiles].map((file) => [file, readStyle(file)] as const), ["setup.css", readFileSync(join(__dirname, "onboarding", "setup.css"), "utf8")] as const]
  .filter(([, css]) => !css.startsWith("/* fixed-colors */"));

describe("themable stylesheet colours", () => {
  it("classifies greys, colours and shadows", () => {
    expect(classify(parseHex("#2a252b")!)).toBe("neutral");
    expect(classify(parseHex("#ffffff14")!)).toBe("neutral");
    expect(classify(parseHex("#ef6a5e")!)).toBe("color");
    expect(classify(parseHex("#0000001f")!)).toBe("shade");
    expect(classify(parseHex("#000")!)).toBe("shade");
  });
  it("uses the same relative colour channels in the compact production sheet", () => {
    const css = ".a{color:#ddd;background:#f54;border-color:#0003}";
    const tokens = new Map(channelTokens.split(";").map((pair) => pair.split(":") as [string, string]));
    const expanded = themableCss(css, true).replace(/var\((--ed-\w+)\)/g, (_, key) => tokens.get(key) ?? "");
    expect(expanded).toBe(themableCss(css));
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

describe("a part of the page with its own palette (the Standby previews on black and photos)", () => {
  // What a browser does with custom properties, for two elements: the root and a part inside it. A declared property is
  // resolved with the variables of the element that declares it; the part inherits the root's result of all others.
  type Vars = Record<string, string>;
  const split = (text: string) => text.split(";").map((d) => /^\s*(--[\w-]+)\s*:\s*([\s\S]+)$/.exec(d)).filter((m) => m !== null).map((m) => [m[1], m[2]] as const);
  function resolve(text: string, vars: Vars): string {
    for (let at = text.lastIndexOf("var("); at >= 0; at = text.lastIndexOf("var(")) {
      const end = text.indexOf(")", at);
      const [name, ...fallback] = text.slice(at + 4, end).split(",");
      text = text.slice(0, at) + (vars[name.trim()] ?? fallback.join(",").trim()) + text.slice(end + 1);
    }
    return text;
  }
  const compute = (declared: Vars, inherited: Vars) => {
    const own = Object.fromEntries(Object.entries(declared).filter(([, value]) => value !== "initial"));
    const all: Vars = { ...inherited, ...own };
    for (const [name, value] of Object.entries(declared)) if (value === "initial") delete all[name];
    for (const name of Object.keys(own)) all[name] = resolve(all[name], all);
    return all;
  };
  /** Lightness a literal gets on an element with these computed variables. */
  const lightness = (literal: string, vars: Vars) => {
    const l = oklch(parseHex(literal)!).l;
    const channels = resolve("var(--ed-n)", vars);
    const [, a, b, c, d] = /^min\(calc\(l \* ([\d.-]+) \+ ([\d.-]+)\), calc\(l \* ([\d.-]+) \+ ([\d.-]+)\)\)/.exec(channels)!.map(Number);
    return Math.min(l * a + b, l * c + d);
  };
  const sheet = themableColorsPlugin().transform(readStyle("base.css"), "/src/styles/base.css")!.code;
  const tokensOf = (scope: string): Vars => Object.fromEntries([...sheet.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .filter(([, selector]) => selector.split(",").some((s) => s.trim() === scope)).flatMap(([, , block]) => split(block)).filter(([name]) => name.startsWith("--ed-")));

  it("shows light text and dark surfaces inside a light theme", () => {
    for (const pack of themePacks) {
      if (!pack.palettes.light) continue;
      const page = compute({ ...paletteVars(pack, "light"), ...tokensOf(":root") }, {});
      const names = ["--tc-nc", "--tc-nh", "--tc-la", "--tc-lb", "--tc-lc", "--tc-ld"];
      const part = compute({ ...Object.fromEntries(names.map((n) => [n, "initial"])), ...paletteVars(pack, "dark"), ...tokensOf(".dark-island") }, page);
      expect(lightness("#f3f5fa", page), `${pack.id}: text of the page`).toBeLessThan(.5);
      expect(lightness("#f3f5fa", part), `${pack.id}: text of the part`).toBeGreaterThan(.8);
      expect(lightness("#242025", part), `${pack.id}: surface of the part`).toBeLessThan(.4);
      // The tokens alone, without the part's own declaration, keep the page's palette: what went wrong before.
      expect(lightness("#f3f5fa", compute(paletteVars(pack, "dark"), page))).toBe(lightness("#f3f5fa", page));
    }
  });
  it("is known to the colour step wherever a palette is set", () => {
    // Every element that gets palette variables is one of the scopes: the root (shell/theme.ts) and the class below.
    const settings = readFileSync(join(__dirname, "standby", "StandbySettings.tsx"), "utf8");
    expect(paletteScopes).toEqual([":root", ".dark-island"]);
    expect(settings).toContain('dark ? " dark-island" : ""');
  });
});

describe("secondary text (--muted) per theme", () => {
  it("takes the lightness from the palette instead of the remap", () => {
    const base = themableCss(readStyle("base.css"));
    expect(base).toMatch(/--muted: oklch\(from #b6c0d0 var\(--tc-ml, l\) var\(--tc-nc, c\) var\(--tc-nh, 290\)\) \/\* keep-color \*\/;/);
  });
  it("stays close to the ink: .08 above it in light themes, .11 below it in dark ones (Winterzauber .9, Weihnachtsabend .875)", () => {
    for (const pack of themePacks)
      for (const scheme of ["light", "dark"] as const) {
        const palette = pack.palettes[scheme];
        const vars = paletteVars(pack, scheme);
        if (!palette) { expect(vars["--tc-ml"]).toBeUndefined(); continue; }
        const muted = Number(vars["--tc-ml"]);
        // The two dark themes with bright snow behind the panes of the Glass design.
        const own = scheme === "dark" ? { winter: .9, xmas: .875 }[pack.id as string] : undefined;
        if (own) expect(muted).toBe(own);
        else expect(muted, `${pack.id} ${scheme}`).toBeCloseTo(scheme === "light" ? palette.ink + .08 : palette.ink - .11, 4);
        // On the theme's plain card surface (the remapped #242025) it reads with a wide margin above 4.5:1; the glass
        // over the scenes costs the rest (widget contrast measurement).
        const surface = oklch(parseHex("#242025")!).l, grey = oklch(parseHex("#b6c0d0")!).l;
        const L = Math.min(surface * +vars["--tc-la"] + +vars["--tc-lb"], surface * +vars["--tc-lc"] + +vars["--tc-ld"]);
        const tinted = (light: number, l: number) => parseHex(fromOklch(light, tintAt(vars["--tc-nc"], l), tintAt(vars["--tc-nh"], l)))!;
        const card = tinted(L, surface), text = tinted(muted, grey);
        expect(contrastRatio(card, text), `${pack.id} ${scheme}`).toBeGreaterThan(7);
      }
  });
});
