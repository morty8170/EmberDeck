// Classic is what a profile without a choice shows after the update, so it must not overrule what the person set: the own
// background, tint and card colours, the card styles and the opacity of the menu bar. `ownBackground` tells an own
// background from the theme's; the rules are read from the stylesheet (happy-dom has no cascade for them).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultProfile } from "./profile";
import { profile034 } from "./test/savedProfiles";
import { appearanceFor, applyStyle, currentValues, ownBackground, presetThemes } from "./themes";
import { themePacks } from "./themePacks";

describe("ownBackground", () => {
  it("is false for every theme as it comes, light and dark, and for a new profile", () => {
    expect(ownBackground(currentValues(defaultProfile().settings))).toBe(false);
    for (const theme of presetThemes) expect(ownBackground(theme.values), theme.id).toBe(false);
    for (const pack of themePacks) for (const scheme of ["light", "dark"] as const) {
      const { settings } = defaultProfile();
      applyStyle(settings, pack.id, scheme);
      expect(ownBackground(currentValues(settings)), `${pack.id} ${scheme}`).toBe(false);
    }
  });

  it("is true for another motif and for each slider moved", () => {
    for (const change of [{ background: "peaks" as const }, { backgroundBrightness: 1.2 }, { backgroundTint: 0.3 }, { backgroundDim: 0 }])
      expect(ownBackground({ ...currentValues(defaultProfile().settings), ...change }), JSON.stringify(change)).toBe(true);
    expect(ownBackground(appearanceFor(profile034().settings, "standard"))).toBe(true);
  });
});

describe("Classic's own tones", () => {
  // One rule per line in this stylesheet; its few nested ones set no tones.
  const css = readFileSync(join(__dirname, "design", "dashboard.css"), "utf8");
  const all = [...css.matchAll(/^\s*(:root[^{\n]+)\{([^}\n]*)\}/gm)].map(([, selector, body]) => ({ selector, body }));
  const rules = all.filter((rule) => /(^|;)(background|--u-base|opacity)\b/.test(rule.body) && rule.selector.includes("[data-style=ember][data-scheme=dark]"));
  const about = (part: string) => rules.filter((rule) => rule.selector.includes(part));

  it("step back for an own tint, card colour and card style", () => {
    expect(rules.length).toBeGreaterThanOrEqual(5);
    for (const { selector } of [...about(".widget"), ...about(".deck-dock"), ...rules.filter((r) => r.body.includes("--u-base:"))])
      expect(selector, selector).toContain("[data-own-tint]");
    for (const { selector } of about(".widget")) {
      expect(selector).toContain("[data-cards=glass]");
      expect(selector).toContain(".widget:not([data-card])");
    }
    // The tiles take their tone from --u-tile, only on glass cards; an own card colour shows through them.
    const tiles = css.split("\n").filter((line) => line.includes("--u-tile:"));
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toContain("[data-style=ember][data-scheme=dark]:not([data-own-tint])");
    expect(tiles[1]).toMatch(/\[data-card-color\].*transparent/);
    expect(css).toMatch(/\[data-cards=glass\] :is\(\[data-widget-kind=controls\],\[data-widget-kind=shortcuts\]\) \.widget:not\(\[data-card\]\) [^{]*\{\s*background:var\(--u-tile,var\(--u-well\)\)/);
  });

  it("keep an own background visible and the menu bar's opacity as set", () => {
    expect(about(".background-art").map((r) => r.selector)).toEqual([expect.stringContaining(".dashboard-wallpaper:not([data-own])")]);
    expect(about(".deck-dock").map((r) => r.body)).toEqual([expect.stringContaining("var(--glass-opacity)")]);
  });
});
