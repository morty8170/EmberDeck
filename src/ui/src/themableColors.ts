// Build step for the stylesheet: every fixed colour becomes a relative colour that follows the theme.
//
// The stylesheet keeps its readable literal colours (the Ember design). At build time each literal
// is wrapped in `oklch(from <literal> …)` whose lightness, chroma and hue read theme variables
// (`--tc-*`). Without those variables the expression returns the literal as written, so Ember looks
// that way; only its greys all take one hue (EMBER_HUE). A theme sets the variables on the root element and thereby recolours every
// menu, button and dialog at once — including ones added later, because new literals are covered too.
//
// Three kinds of colour:
// - neutral (greys, white overlays, dark surfaces): lightness is remapped by a "tent" curve
//   (light themes turn dark surfaces light and light text dark) and takes the theme's tint;
// - coloured (status green/red, warnings): same lightness remap, own hue and chroma;
// - shade (black and dark see-through colours: shadows, scrims): stays dark, takes the theme's
//   shadow tint and strength.
// A declaration containing the comment `/* keep-color */` before its semicolon keeps its literals
// (text on photos, for example): `color: #fff /* keep-color */;`.
import { oklch, parseHex, type Rgba } from "./color.ts"; // extension: this module is also loaded by vite.config.ts

export type ColorKind = "neutral" | "color" | "shade";

const L = "min(calc(l * var(--tc-la, 1) + var(--tc-lb, 0)), calc(l * var(--tc-lc, 0) + var(--tc-ld, 1)))";
/** The hue of Ember's own greys (Ember dark has no palette): surfaces that of its panel (#201f2a), texts that of its ink (#fff8f1), by
 * the lightness `l` a colour is written with, as themePacks.ts writes an `inkTint`. Not the literal's own: Chromium calls the hue of
 * a near-neutral colour powerless and takes 0, which turned every violet grey of the stylesheet into a reddish brown beside the panel. */
export const EMBER_HUE = "calc(290 + 138 * clamp(0, l * 4 - 2, 1))";
export const themedExpression = (literal: string, kind: ColorKind) =>
  kind === "shade" ? `oklch(from ${literal} calc(l + var(--tc-hl, 0)) calc(c + var(--tc-hc, 0)) var(--tc-hh, h) / calc(alpha * var(--tc-ha, 1)))`
  : kind === "neutral" ? `oklch(from ${literal} ${L} var(--tc-nc, c) var(--tc-nh, ${EMBER_HUE}))`
  : `oklch(from ${literal} ${L} calc(c * var(--tc-sc, 1)) h)`;

export function classify(color: Rgba): ColorKind {
  const { l, c } = oklch(color);
  if (color.r + color.g + color.b === 0 || (l < .3 && c < .05 && color.a < .6)) return "shade";
  return c < .05 ? "neutral" : "color";
}

function rgbFunction(text: string): Rgba | null {
  const m = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/i.exec(text);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4]);
  return { r: +m[1], g: +m[2], b: +m[3], a };
}
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");
const toHex = (c: Rgba) => "#" + hex2(c.r) + hex2(c.g) + hex2(c.b) + (c.a < 1 ? hex2(c.a * 255) : "");

const token = /\/\*[\s\S]*?\*\/|url\([^)]*\)|#[\da-f]{3,8}\b|(?<![-\w])(?:white|black)(?![-\w])|rgba?\(\s*\d[^()]*\)/gi;

/** Start and end of the declaration around `index` (between the nearest ; { } on each side). */
function declarationAt(css: string, index: number) {
  let start = index, end = index;
  while (start > 0 && !";{}".includes(css[start - 1])) start--;
  while (end < css.length && !";{}".includes(css[end])) end++;
  return [start, end] as const;
}

// Palette inputs are applied on :root (shell/theme.ts). Keep the channel math in one inherited token per kind, evaluated
// as part of the consuming relative colour. The palette inside a token is the one of the element that declares it, so an
// element with a palette of its own (`--tc-…` set on it: class dark-island, standby/StandbySettings.tsx) declares the
// tokens again; without that its colours would follow the document's palette.
/** Where a palette is applied: the document root, and parts of the page with their own one. */
export const paletteScopes = [":root", ".dark-island"];
const channels = (kind: ColorKind) => themedExpression("#000", kind).slice("oklch(from #000 ".length, -1);
export const channelTokens = (["neutral", "color", "shade"] as const)
  .map((kind) => `--ed-${kind[0]}:${channels(kind)};`).join("");

export function themableCss(css: string, compact = false): string {
  // Declarations that keep their colours: marked with /* keep-color */, and masks (they only use alpha).
  const kept: (readonly [number, number])[] = [];
  for (const m of css.matchAll(/\/\*\s*keep-color\s*\*\//g)) kept.push(declarationAt(css, m.index!));
  const isKept = (i: number) => kept.some(([a, b]) => i >= a && i < b);
  let out = "", last = 0;
  for (const match of css.matchAll(token)) {
    const text = match[0], start = match.index!;
    out += css.slice(last, start);
    last = start + text.length;
    const lower = text.toLowerCase();
    if (text.startsWith("/*") || lower.startsWith("url(") || isKept(start)) { out += text; continue; }
    const [declStart] = declarationAt(css, start);
    if (/^\s*(?:-webkit-)?mask[\w-]*\s*:/.test(css.slice(declStart, start))) { out += text; continue; }
    const color = lower === "white" ? { r: 255, g: 255, b: 255, a: 1 } : lower === "black" ? { r: 0, g: 0, b: 0, a: 1 }
      : lower.startsWith("#") ? parseHex(lower) : rgbFunction(lower);
    if (!color) { out += text; continue; }
    const literal = lower.startsWith("#") ? lower : toHex(color);
    const kind = classify(color);
    out += compact ? `oklch(from ${literal} var(--ed-${kind[0]}))` : themedExpression(literal, kind);
  }
  return out + css.slice(last);
}

/** Vite plugin: applies the transform to the app's own stylesheets (not to packages). */
export function themableColorsPlugin() {
  return {
    name: "emberdeck-themable-colors",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      // Theme decoration (themefx.css) sets its own colours per style and opts out with this marker.
      if (!/\.css(\?|$)/.test(id) || id.includes("node_modules") || code.startsWith("/* fixed-colors */")) return null;
      const palette = /[/\\]styles[/\\]base\.css(?:\?|$)/.test(id) ? `${paletteScopes.join()}{${channelTokens}}\n` : "";
      return { code: palette + themableCss(code, true), map: null };
    },
  };
}
