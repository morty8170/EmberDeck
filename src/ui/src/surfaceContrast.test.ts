// Surfaces of dialogs and cards in both designs, computed for every theme (Node, no layout): a button's line stands out
// from the panel with at least 3:1, a box is a visible step above it, and the panes of the Glass design carry their text
// over a bright and a dark part of an own photo, whatever the person sets. The shares are read from the stylesheets, so a
// change there is checked.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { backgroundCatalog } from "./Backgrounds";
import { contrastRatio } from "./color";
import { defaultProfile } from "./profile";
import { glassStrengths, normalGlass, type Glass } from "./design/interfaceDesign";
import { overWallpaper, paneNeeds, themeVars } from "./shell/theme";
import { looks, mix, share } from "./test/surfaces";
import type { ThemeValues } from "./types";

const read = (file: string) => readFileSync(join(__dirname, "design", file), "utf8");

describe("surfaces in dialogs", () => {
  const css = read("controls.css");
  const well = share(css, /--u-well:color-mix\(in srgb,var\(--u-ink\) (\d+)%,var\(--u-base\)\)/);
  const line = { dark: share(css, /--control-line:color-mix\(in srgb,var\(--u-ink\) var\(--line-ink,(\d+)%\)/), light: share(css, /\[data-scheme=light\] \{--line-ink:(\d+)%\}/) };
  it.each(looks)("$name: a button's line has 3:1, a box is a visible step", ({ scheme, base, ink }) => {
    expect(contrastRatio(mix(ink, base, line[scheme]), base)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(mix(ink, base, well), base)).toBeGreaterThan(1.12);
  });
});

// "Nur für dieses Gerät", "Rückgängig": words in the accent's colour that can be pressed, in the notes below the shelf.
describe("the phone and tablet window", () => {
  const css = readFileSync(join(__dirname, "devices", "studio", "studio.css"), "utf8");
  const ground = { dark: share(css, /--st-bg: color-mix\(in srgb, var\(--u-base\) (\d+)%, #000/), light: share(css, /\[data-scheme="light"\] \.phone-studio \{ --st-bg: color-mix\(in srgb, var\(--u-base\) (\d+)%, var\(--u-ink\)\)/) };
  const shelf = share(css, /--st-shelf: color-mix\(in srgb, var\(--st-surface\) (\d+)%, var\(--st-bg\)\)/), note = share(css, /--st-well: color-mix\(in srgb, var\(--u-ink\) (\d+)%, transparent\)/);
  const words = share(css, /\[data-scheme="light"\] \.phone-studio \.text-button \{ color: color-mix\(in srgb, var\(--accent\) (\d+)%, var\(--st-ink\)\)/);
  it.each(looks)("$name: a word to press in a note has 4.5:1", ({ scheme, base, ink, accents }) => {
    const around = mix(base, scheme === "light" ? ink : { r: 0, g: 0, b: 0, a: 1 }, ground[scheme]);
    const under = mix(ink, mix(base, around, shelf), note);
    for (const accent of accents) expect(contrastRatio(scheme === "light" ? mix(accent, ink, words) : accent, under)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("panes of the Glass design", () => {
  // The fills as the stylesheet has them: a card in dark themes, in light ones, the menu bar.
  const fills = [...read("material.css").matchAll(/calc\((\.\d+) \+ var\(--pane-frost,0\) \+ var\(--pane-extra,0\) \+ var\(--pane-solid,0\) \+ var\(--glass-opacity\) \* (\.\d+)\)/g)].map((m) => ({ least: Number(m[1]), more: Number(m[2]) }));
  const plain = defaultProfile().settings as unknown as ThemeValues;
  const photo = { type: "image", url: "https://media.emberdeck.local/demo.png" } as ThemeValues["backgroundMedia"];
  /** What the panes get from the app over this background. */
  const pane = (wall: ThemeValues, scheme: "dark" | "light", glass: Glass = normalGlass) => {
    const vars = themeVars({ accent: "#ffb47a", wall, wallBase: ["#000", "#000", "#000", "#000"], scheme, look: wall, own: undefined, fontScale: 1, textScale: 1, glass }) as Record<string, unknown>;
    return { light: Number(/^brightness\(([\d.]+)\)$/.exec(String(vars["--pane-light"] ?? "brightness(1)"))![1]), solid: Number(vars["--pane-solid"]), dense: Number(vars["--pane-dense"] ?? 0) };
  };

  it("know the pictures that lie over the wallpaper: a Standby's photos, the album cover", () => {
    const calm: ThemeValues = { ...plain, background: "black" };
    for (const picture of Object.values(overWallpaper)) {
      expect(paneNeeds(calm, .78, "dark", picture).light).toBeLessThan(1);
      expect(paneNeeds({ ...calm, background: "graphite" }, .78, "light", picture).solid).toBeGreaterThan(0);
    }
    expect(paneNeeds(calm, .78, "dark")).toEqual({ light: 1, dense: 0, solid: 0 });
  });

  it("let all light through over calm backgrounds, less over bright ones and pictures nobody knows", () => {
    expect(fills).toHaveLength(3);
    const over = (background: ThemeValues["background"], more: Partial<ThemeValues> = {}) => pane({ ...plain, background, ...more }, "dark").light;
    expect([over("black"), over("graphite"), over("silk")]).toEqual([1, 1, 1]);
    expect(over("winter")).toBeLessThan(over("ocean"));
    expect(over("black", { backgroundMedia: photo })).toBeLessThan(.7);
    // Dimmed by the person: the same picture needs less of it.
    expect(over("winter", { backgroundDim: .7 })).toBe(1);
    // Never less see-through than needed: a good part of the picture stays in sight.
    for (const background of Object.keys(backgroundCatalog) as ThemeValues["background"][]) expect(over(background), background).toBeGreaterThanOrEqual(.5);
  });

  const settings = [[.9, .25], [1, .08], [1.2, 0], [.6, .5]] as const;
  it.each(looks)("$name: secondary text and the menu bar's names keep 4.5:1 on a large bright and a large dark part of a photo, however it is set", ({ scheme, base, ink, muted }) => {
    const card = fills[scheme === "light" ? 1 : 0], bar = fills[2];
    for (const glass of [normalGlass, ...Object.values(glassStrengths)]) for (const [backgroundBrightness, backgroundDim] of settings) for (const transparency of [.4, .6, .78, 1]) for (const part of [255, 0]) {
      const needs = pane({ ...plain, transparency, backgroundMedia: photo, backgroundBrightness, backgroundDim }, scheme, glass);
      const behind = Math.min(255, part * backgroundBrightness) * (1 - backgroundDim) + (scheme === "light" ? 232 * backgroundDim : 0);
      const contrast = (seen: number, extra: number, text = muted, { least, more } = card) => contrastRatio(text, mix(base, { r: seen, g: seen, b: seen, a: 1 }, least + glass.fill + extra + transparency * more));
      const how = `${part} ${backgroundBrightness} ${backgroundDim} ${transparency} ${glass.fill}`;
      expect(contrast(behind * needs.light, needs.solid), how).toBeGreaterThanOrEqual(4.5);
      expect(contrast(behind * needs.light, needs.solid, ink, bar), `${how}, menu bar`).toBeGreaterThanOrEqual(4.5);
      // Where nothing dims (Safari, cards on the move): the fill in its place.
      expect(contrast(behind, needs.solid + needs.dense), `${how}, not dimmed`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
