// Rules for the text in cards (cardText.css), read from the stylesheets: the person's font size reaches every card, small
// text keeps a readable floor, and the size thresholds leave no gap for the fractions GridStack produces. How the cards
// look at every size is measured with the real layout (showcase/layout.showcase.ts, test "text sizes").
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultWallBase, themeVars } from "../shell/theme";
import { defaultProfile } from "../profile";
import { appearanceFor } from "../themes";

const files = ["widgets", "widgetFit", "widgetLayout", "controlCards", "collectionFit", "panelCards", "views"];
/** A stylesheet without its comments. */
const read = (name: string) => readFileSync(join(__dirname, `${name}.css`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** Every text size: font-size and the shared steps (--w3-body, --limits-name …) some cards take theirs from. */
const sizes = files.flatMap((file) => [...read(file).matchAll(/(font-size|--w3-\w+|--limits-(?:name|label|small)):([^;}]+)/g)].map((m) => ({ file, value: m[2].trim() })))
  // 0 hides a label whose name stays for screen readers; the others take a size from this list.
  .filter(({ value }) => value !== "0" && value !== "inherit" && !/^var\(--(w3|limits)-/.test(value));
const floor = (value: string) => Number(/^(?:max|clamp)\((\d+(?:\.\d+)?)px,/.exec(value)?.[1] ?? 0);

describe("text in cards", () => {
  it("is read completely", () => expect(sizes.length).toBeGreaterThan(180));

  it("follows the person's font size everywhere", () => {
    const deaf = sizes.filter(({ value }) => !/var\(--(card-text|font-scale|hw-fs)\)/.test(value) && !/\dem\)$/.test(value));
    expect(deaf).toEqual([]);
  });

  it("never falls below 12 px, names and values of 14 px and more never below 13 px", () => {
    expect(sizes.filter(({ value }) => floor(value) < 12)).toEqual([]);
    const sunk = sizes.filter(({ value }) => /^max\(12px,calc\((?:clamp\()?(?:1[4-9]|[2-9]\d)px/.test(value));
    expect(sunk).toEqual([]);
  });

  it("does not mix the two scales: text sized by its card already grows with the window", () => {
    expect(sizes.filter(({ value }) => value.includes("--card-text") && value.includes("--font-scale"))).toEqual([]);
  });

  it("gives larger letters only the room a small card has", () => {
    const css = read("cardText");
    expect(css).toMatch(/\.app \{--card-text:var\(--text-user,1\)\}/);
    // The two forms cardTextScale (featureHooks.ts) reads.
    expect([...css.matchAll(/--card-text:([^;}]+)/g)].map((m) => m[1]).filter((v) => !/^(?:var\(--text-user,1\)|min\(var\(--text-user,1\),[\d.]+\))$/.test(v))).toEqual([]);
    const limits = [...css.matchAll(/min\(var\(--text-user,1\),([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(limits.length).toBeGreaterThan(0);
    // Smaller letters and the normal size pass unchanged.
    expect(Math.min(...limits)).toBeGreaterThanOrEqual(1);
  });
});

describe("the two scales of the app", () => {
  const vars = (fontScale: number, textScale: number, layoutScale?: number) => {
    const look = appearanceFor(defaultProfile().settings, "standard");
    return themeVars({ accent: "#e8913a", wall: look, look, wallBase: defaultWallBase, scheme: "dark", own: undefined, fontScale, textScale, layoutScale }) as Record<string, unknown>;
  };
  it("keep the person's choice apart from the growth with the window", () => {
    expect(vars(1, 1.3)["--text-user"]).toBe(1);
    expect(vars(1.4, 1)["--text-user"]).toBe(1.4);
    expect(vars(0.8, 1.3)["--text-user"]).toBe(0.8);
    expect(vars(1, 1.3)["--font-scale"]).toBe(1.378);
  });
  it("count a device layout's text size against the default of its form, up to the largest step", () => {
    expect(vars(1, 0.9, 1)["--text-user"]).toBe(1);
    expect(vars(1, 1.4, 1.4 / 0.9)["--text-user"]).toBe(1.4);
  });
});

describe("size thresholds of the cards", () => {
  it("are ranges, so no fraction of a pixel falls between two of them", () => {
    const old = [...files, "cardText"].flatMap((file) => [...read(file).matchAll(/@container[^{]*/g)].map((m) => m[0]).filter((query) => /\b(?:min|max)-(?:width|height)|(?:width|height) (?:<=|>) |px < (?:width|height)|\.\d+px/.test(query)));
    expect(old).toEqual([]);
  });

  it("leave the division of the PC actions to the component, which keeps the targets large", () => {
    expect(read("widgets")).not.toMatch(/power-grid[^}]*grid-template/);
  });

  it("find the card by its kind, not by searching its content from the title bar", () => {
    expect(files.filter((file) => /widget-title-bar:has\((?:~|\+)/.test(read(file)))).toEqual([]);
  });
});