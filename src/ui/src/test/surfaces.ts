// Contrast of surfaces, lines and texts, computed for every theme from the shares a stylesheet uses (Node, no layout):
// the tokens of a theme as design/dashboard.css sets them, and color-mix as the browser does it.
import { fromOklch, oklch, parseHex, readableAccent, type Rgba } from "../color";
import { paletteVars, themePacks } from "../themePacks";

/** A share in percent read from a stylesheet, so a change there is checked. */
export const share = (css: string, pattern: RegExp) => {
  const m = pattern.exec(css);
  if (!m) throw new Error(`missing: ${pattern}`);
  return Number(m[1]) / 100;
};
/** color-mix(in srgb, a <part>, b). */
export const mix = (a: Rgba, b: Rgba, part: number): Rgba => ({ r: a.r * part + b.r * (1 - part), g: a.g * part + b.g * (1 - part), b: a.b * part + b.b * (1 - part), a: 1 });
/** A tint variable (--tc-nh, --tc-nc) for a colour of the lightness `l`, as the browser computes it: a number, or the way from
 * the surfaces' tint over to the texts' (themePacks.ts). Another form fails the test; it would not be a number. */
export function tintAt(value: string, l: number): number {
  const way = /^calc\(([\d.-]+) \+ ([\d.-]+) \* clamp\(0, l \* 4 - 2, 1\)\)$/.exec(value);
  const tint = way ? Number(way[1]) + Number(way[2]) * Math.min(1, Math.max(0, l * 4 - 2)) : Number(value);
  if (!Number.isFinite(tint)) throw new Error(`unknown tint: ${value}`);
  return tint;
}
/** An Ember literal as the theme shows it (themableColors.ts). */
function themed(hex: string, vars: Record<string, string>, lightness?: number): Rgba {
  const c = oklch(parseHex(hex)!);
  const v = (name: string, fallback: number) => vars[name] === undefined ? fallback : Number(vars[name]);
  const l = lightness ?? Math.min(c.l * v("--tc-la", 1) + v("--tc-lb", 0), c.l * v("--tc-lc", 0) + v("--tc-ld", 1));
  const tint = (name: string, own: number) => vars[name] === undefined ? own : tintAt(vars[name], c.l);
  return parseHex(fromOklch(l, tint("--tc-nc", c.c), tint("--tc-nh", c.h)))!;
}
/** Every theme, dark and light: the panel (--u-base), its ink, secondary text (--muted), and the accents it offers as the
 * app shows them (--accent). */
export const looks = themePacks.flatMap((pack) => (["dark", "light"] as const).map((scheme) => {
  const vars = paletteVars(pack, scheme);
  const ember = pack.id === "ember" && scheme === "dark";
  return {
    name: `${pack.id} ${scheme}`, scheme,
    base: ember ? parseHex("#201f2a")! : themed("#242025", vars),
    muted: ember ? parseHex("#ccc6d0")! : themed("#b6c0d0", vars, vars["--tc-ml"] === undefined ? undefined : Number(vars["--tc-ml"])),
    ink: parseHex(scheme === "light" ? "#241e27" : "#fff8f1")!,
    accents: [pack.accent[scheme], ...pack.accents].map((accent) => parseHex(readableAccent(accent, scheme))!),
  };
}));
