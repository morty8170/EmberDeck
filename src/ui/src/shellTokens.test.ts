// App shell rules read from the stylesheets: 44 px touch areas for the page dots and the small symbol buttons outside
// the widgets, and WCAG AA (4.5:1) for values that are not available, the delete swipe and labels on the accent.
// Rendered sizes are measured in the headless showcase; these checks keep the rules from sliding back.
import { describe, expect, it } from "vitest";
import { contrastRatio, inkOnAccent, parseHex, readableAccent, fromOklch } from "./color";
import { readStyle, readStyles } from "./test/styles";
import { themePacks } from "./themePacks";

const styles = readStyles(), fx = readStyle("themefx.css");
/** The declarations of the first rule that starts with `selector` (exactly, followed by "{"). */
function rule(css: string, selector: string): string {
  const at = css.search(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`));
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
}
const px = (body: string, property: string) => {
  const m = new RegExp(`(^|[;\\s])${property}:\\s*(-?[\\d.]+)px`).exec(body);
  return m ? Number(m[2]) : NaN;
};
const color = (body: string, property: string) => parseHex(new RegExp(`(^|[;\\s])${property}:\\s*(#[\\da-f]+)`, "i").exec(body)?.[2] ?? "")!;
const over = (top: ReturnType<typeof parseHex>, under: ReturnType<typeof parseHex>) => ({
  r: top!.r * top!.a + under!.r * (1 - top!.a), g: top!.g * top!.a + under!.g * (1 - top!.a), b: top!.b * top!.a + under!.b * (1 - top!.a), a: 1,
});

describe("touch areas", () => {
  it("gives every page dot 44 × 44 px around its 6 px row", () => {
    const button = rule(fx, ".page-dots button");
    expect(px(button, "width")).toBeGreaterThanOrEqual(44);
    const inset = /inset:\s*(-?\d+)(?:px)?\s+(-?\d+)(?:px)?\s+(-?\d+)(?:px)?/.exec(rule(fx, ".page-dots button::before"))!;
    const [top, side, bottom] = inset.slice(1).map(Number);
    expect(side).toBe(0); // as wide as the button
    expect(6 - top - bottom).toBeGreaterThanOrEqual(44);
    // Up mostly into the cards' margin and padding (measured: controls start 19 to 31 px above the row).
    expect(-top).toBeLessThanOrEqual(21);
  });

  it("keeps small symbol buttons outside the widgets at 44 px", () => {
    for (const selector of [".icon-button.small", ".stat-pick .icon-button", ".theme-own-actions .icon-button"]) {
      const body = rule(styles, selector);
      for (const property of ["width", "min-width", "height"]) expect(px(body, property), `${selector} ${property}`).toBeGreaterThanOrEqual(44);
    }
  });

  it("lets the quick actions of the 220 px settings column wrap instead of widening it (horizontal scrollbar next to the vertical one)", () => {
    const body = rule(styles, ".settings-side .settings-actions button");
    expect(body).not.toMatch(/white-space:\s*nowrap/);
    expect(body).toMatch(/min-width:\s*0/);
    // Measured in Edge with Segoe UI: at text scale 1.3 the German label fits with this gap and padding.
    expect(px(body, "padding-inline")).toBeLessThanOrEqual(10);
    expect(px(body, "gap")).toBeLessThanOrEqual(6);
  });
});

describe("contrast (WCAG AA 4.5:1)", () => {
  const card = parseHex("#242025")!;
  it("shows values that are not available readably", () => {
    const fg = color(rule(styles, ".stat-value.none"), "color");
    expect(contrastRatio(over(fg, card), card)).toBeGreaterThanOrEqual(4.5);
  });

  it("writes Löschen readably on the delete swipe", () => {
    const body = rule(styles, ".swipe-delete-bg");
    expect(contrastRatio(color(body, "color"), color(body, "background"))).toBeGreaterThanOrEqual(4.5);
  });

  it("sets badges in 12 px bold with the ink chosen for the accent", () => {
    const style = rule(fx, ".style-card .style-badge");
    expect(px(style, "font-size")).toBeGreaterThanOrEqual(12);
    expect(style).toMatch(/color:\s*var\(--accent-ink/);
    const badge = rule(styles, ".badge");
    expect(badge).toMatch(/font-size:\s*max\(12px, calc\(12px/);
    expect(badge).toMatch(/font-weight:\s*700/);
    expect(badge).toMatch(/color:\s*var\(--accent-ink\)/);
  });

  it("writes text on accent surfaces in the ink chosen for the accent, not in a fixed colour", () => {
    // A fixed dark literal follows the theme (themableColors.ts) and turns light in light themes: primary buttons
    // reached 3.5-4.4:1 and the menu bar's order numbers 2.8-3.9:1 there (measured in all ten themes, both schemes).
    // With the sheets whose rules moved out of the global ones (the settings window's mode games, lane BUD) and the mixer's list.
    const surfaces = [...(styles + "\n" + readStyle("settings-window.css") + readStyle("../widgets/mixerApps.css")).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(^|;)\s*background(-color)?:\s*var\(--accent\)\s*(;|$)/.test(body) && /(^|;)\s*color:/.test(body))
      .map(([, selector, body]) => ({ selector: selector.trim(), color: /(?:^|;)\s*color:\s*([^;]+)/.exec(body)![1].trim() }));
    for (const { selector, color } of surfaces) expect(color, selector).toMatch(/^var\(--accent-ink/);
    const selectors = surfaces.map((s) => s.selector).join("\n");
    for (const name of [".primary-button", ".mode-rank", ".tile-order", ".guide-step-number", ".play-button", ".pending-float",
      ".touch-action.primary-action", ".mixer-apps-modes > [aria-checked=\"true\"]", ".mode-game-state", ".badge"])
      expect(selectors, name).toContain(name);
    expect(rule(fx, ".style-card .style-badge")).toMatch(/background:\s*var\(--accent\);[^}]*color:\s*var\(--accent-ink/);
  });

  it("reaches 4.5:1 with the ink on every theme's accents, light and dark", () => {
    for (const pack of themePacks)
      for (const scheme of ["dark", "light"] as const)
        for (const chosen of [pack.accent[scheme], ...pack.accents]) {
          const accent = readableAccent(chosen, scheme);
          expect(contrastRatio(parseHex(accent)!, parseHex(inkOnAccent(accent))!), `${pack.id} ${scheme} ${chosen}`).toBeGreaterThanOrEqual(4.5);
        }
  });

  it("chooses an ink that reaches 4.5:1 on every readable accent, light and dark", () => {
    // Ember keeps its dark ink.
    expect(inkOnAccent("#ffb47a")).toBe("#21160d");
    for (const scheme of ["light", "dark"] as const)
      for (let hue = 0; hue < 360; hue += 15)
        for (const l of [.3, .45, .58, .7, .85])
          for (const c of [.02, .1, .2]) {
            const accent = readableAccent(fromOklch(l, c, hue), scheme);
            expect(contrastRatio(parseHex(accent)!, parseHex(inkOnAccent(accent))!), `${scheme} ${accent}`).toBeGreaterThanOrEqual(4.5);
          }
  });
});
