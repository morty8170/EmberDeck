// The app's look as values (shell/theme.ts): evening hours, wallpaper values with slider previews and the CSS
// variables on the app element. Values are invented.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inkOnAccent } from "../color";
import { glassOf, glassStrengths, normalGlass } from "../design/interfaceDesign";
import { defaultProfile } from "../profile";
import { currentValues } from "../themes";
import type { GlassStrength, ThemeValues } from "../types";
import { defaultWallBase, inEvening, themeVars, wallValues } from "./theme";

const look = (): ThemeValues => ({ ...currentValues(defaultProfile().settings), backgroundBrightness: 0.9, backgroundTint: 0.72, backgroundBlur: 0 });

describe("inEvening", () => {
  it("counts the start hour and not the end hour on the same day", () => {
    const evening = { enabled: true, from: 20, to: 23, brightness: 0.5 };
    expect([19, 20, 22, 23].map((hour) => inEvening(evening, hour))).toEqual([false, true, true, false]);
  });

  it("wraps past midnight when the start comes after the end", () => {
    const evening = { enabled: true, from: 22, to: 6, brightness: 0.5 };
    expect([21, 22, 3, 6, 12].map((hour) => inEvening(evening, hour))).toEqual([false, true, true, false, false]);
  });

  it("is off when switched off or not set", () => {
    expect(inEvening({ enabled: false, from: 0, to: 24, brightness: 0.5 }, 12)).toBe(false);
    expect(inEvening(undefined, 12)).toBe(false);
  });
});

describe("wallValues", () => {
  const evening = { enabled: true, from: 20, to: 23, brightness: 0.5 };

  it("dims the wallpaper inside the evening hours without changing the look", () => {
    const base = look();
    expect(wallValues(base, null, evening, 21).backgroundBrightness).toBeCloseTo(0.45);
    expect(wallValues(base, null, evening, 12).backgroundBrightness).toBeCloseTo(0.9);
    expect(base.backgroundBrightness).toBe(0.9);
  });

  it("shows a slider preview as it is, also in the evening", () => {
    const wall = wallValues(look(), { values: { backgroundBrightness: 0.4, backgroundBlur: 6 }, hideUi: false }, evening, 21);
    expect(wall.backgroundBrightness).toBe(0.4);
    expect(wall.backgroundBlur).toBe(6);
  });
});

describe("themeVars", () => {
  const base = { accent: "#e8913a", wallBase: defaultWallBase, scheme: "dark" as const, own: undefined, fontScale: 1, textScale: 1 };

  it("mixes the accent into the wallpaper colours and keeps labels on the accent readable", () => {
    const vars = themeVars({ ...base, wall: look(), look: look() }) as Record<string, unknown>;
    expect(vars["--accent"]).toBe("#e8913a");
    expect(vars["--accent-ink"]).toBe(inkOnAccent("#e8913a"));
    expect(vars["--wall-a"]).toBe(`color-mix(in srgb, #e8913a 72.0%, ${defaultWallBase[0]})`);
    expect(vars["--wall-b"]).toBe(`color-mix(in srgb, #e8913a 28%, ${defaultWallBase[1]})`);
    expect(vars["--wall-base"]).toBe(defaultWallBase[3]);
    expect(vars["--wall-brightness"]).toBe(0.9);
  });

  it("darkens dimmed dark themes and lightens light ones", () => {
    expect((themeVars({ ...base, wall: look(), look: look() }) as Record<string, unknown>)["--wall-dim-color"]).toBe("#000");
    expect((themeVars({ ...base, scheme: "light", wall: look(), look: look() }) as Record<string, unknown>)["--wall-dim-color"]).toBe(defaultWallBase[3]);
  });

  it("zooms a blurred wallpaper slightly so its soft edges stay outside the screen", () => {
    const sharp = themeVars({ ...base, wall: look(), look: look() }) as Record<string, unknown>;
    const blurred = themeVars({ ...base, wall: { ...look(), backgroundBlur: 8 }, look: look() }) as Record<string, unknown>;
    expect([sharp["--wall-blur"], sharp["--wall-zoom"]]).toEqual(["0px", 1]);
    expect([blurred["--wall-blur"], blurred["--wall-zoom"]]).toEqual(["8px", 1.08]);
  });

  it("multiplies the font size with the window's text scale and rounds to three places", () => {
    const vars = themeVars({ ...base, fontScale: 1.1, textScale: 1.2, wall: look(), look: look() }) as Record<string, unknown>;
    expect(vars["--font-scale"]).toBe(1.399);
  });

  it("gives the glass more or less fill and blur by its strength, and nothing for the normal one", () => {
    const vars = (strength?: GlassStrength, transparency = .78) => themeVars({ ...base, wall: { ...look(), background: "winter" }, look: { ...look(), transparency }, glass: glassOf(strength) }) as Record<string, unknown>;
    expect(["--pane-frost", "--glass-blur"].filter((name) => name in vars())).toEqual([]);
    const blur = (["clear", "frosted", "dense"] as const).map((strength) => parseFloat(String(vars(strength)["--glass-blur"])));
    expect(blur).toEqual([...blur].sort((a, b) => a - b));
    expect([Number(vars("clear")["--pane-frost"]) < 0, Number(vars("dense")["--pane-frost"]) > Number(vars("frosted")["--pane-frost"])]).toEqual([true, true]);
    // Clear glass dims a bright picture more, so the texts stay readable; dense glass needs less of it.
    const light = (strength?: GlassStrength) => Number(/[\d.]+/.exec(String(vars(strength)["--pane-light"] ?? "1"))![0]);
    expect(light("clear")).toBeLessThan(light());
    expect(light("dense")).toBeGreaterThan(light());
    // Safari takes no blur from a variable: the fixed values for iPhone and iPad are the same (4/3 of these, as in material.css).
    const css = readFileSync(join(__dirname, "..", "remote", "remote.css"), "utf8");
    for (const [strength, { blur: own }] of Object.entries(glassStrengths))
      expect(new RegExp(`\\[data-glass=${strength}\\][^{]*\\{backdrop-filter:blur\\((\\d+)px\\)`).exec(css)?.[1], strength).toBe(String(own * 4 / 3));
    // One of a later version draws the normal glass.
    expect(glassOf("mirror" as GlassStrength)).toBe(normalGlass);
  });

  it("names fonts with the system fallbacks and leaves them out when none is chosen", () => {
    const vars = themeVars({ ...base, wall: look(), look: { ...look(), fontFamily: "Inter", clockFont: undefined } }) as Record<string, unknown>;
    expect(vars["--font-family"]).toBe('"Inter", "Segoe UI Variable", "Segoe UI", sans-serif');
    expect(vars["--clock-font"]).toBeUndefined();
  });

  it("adds the theme editor's own colours only when they are set", () => {
    expect(Object.keys(themeVars({ ...base, wall: look(), look: look() }))).not.toContain("--user-card");
    const vars = themeVars({ ...base, own: { enabled: true, card: "#202020", particles: "#ffcc00" }, wall: look(), look: look() }) as Record<string, unknown>;
    expect(vars["--user-card"]).toBe("#202020");
    expect(vars["--user-particles"]).toBe("#ffcc00");
    expect(Object.keys(vars)).not.toContain("--user-window");
  });
});
