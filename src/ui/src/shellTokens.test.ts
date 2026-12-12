// App shell rules read from the stylesheets: 44 px touch areas for the page dots and the small symbol buttons outside
// the widgets, and WCAG AA (4.5:1) for values that are not available, the delete swipe and labels on the accent.
// Rendered sizes are measured in the headless showcase; these checks keep the rules from sliding back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, inkOnAccent, parseHex, readableAccent, fromOklch } from "./color";

const read = (name: string) => readFileSync(join(__dirname, name), "utf8");
const styles = read("styles.css"), fx = read("themefx.css");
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

  it("keeps the quick actions of the 220 px settings column on one line (\"EmberDeck beenden\" broke at text scale 1.2)", () => {
    const body = rule(styles, ".settings-side .settings-actions button");
    expect(body).toMatch(/white-space:\s*nowrap/);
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
    expect(badge).toMatch(/font-size:\s*calc\(12px/);
    expect(badge).toMatch(/font-weight:\s*700/);
    expect(badge).toMatch(/color:\s*var\(--accent-ink\)/);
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
