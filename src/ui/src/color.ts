// Small colour helpers shared by the theme engine and the stylesheet transform (no DOM).

export type Rgba = { r: number; g: number; b: number; a: number };

export function parseHex(hex: string): Rgba | null {
  const m = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(hex);
  if (!m) return null;
  let h = m[1];
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

const linear = (v: number) => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };

/** OKLCH of an sRGB colour: lightness 0..1, chroma, hue in degrees. */
export function oklch({ r, g, b }: Rgba) {
  const R = linear(r), G = linear(g), B = linear(b);
  const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B);
  const m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B);
  const s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
  const L = .2104542553 * l + .793617785 * m - .0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
  const Bb = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return { l: L, c: Math.hypot(A, Bb), h: (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360 };
}

export const lightness = (hex: string) => { const c = parseHex(hex); return c ? oklch(c).l : 0; };

const gamma = (v: number) => { const c = v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; return Math.round(Math.min(1, Math.max(0, c)) * 255); };
/** sRGB (0 to 255) of an OKLCH colour; out-of-gamut chroma is reduced until it fits, its lightness stays. */
export function rgbOfOklch(l: number, c: number, h: number): [number, number, number] {
  for (let chroma = c; ; chroma *= .9) {
    const a = chroma * Math.cos(h * Math.PI / 180), b = chroma * Math.sin(h * Math.PI / 180);
    const L = (l + .3963377774 * a + .2158037573 * b) ** 3, M = (l - .1055613458 * a - .0638541728 * b) ** 3, S = (l - .0894841775 * a - 1.291485548 * b) ** 3;
    const r = 4.0767416621 * L - 3.3077115913 * M + .2309699292 * S, g = -1.2684380046 * L + 2.6097574011 * M - .3413193965 * S, bl = -.0041960863 * L - .7034186147 * M + 1.707614701 * S;
    if ((r >= -.001 && r <= 1.001 && g >= -.001 && g <= 1.001 && bl >= -.001 && bl <= 1.001) || chroma < .002)
      return [gamma(r), gamma(g), gamma(bl)];
  }
}
/** The same as hex. */
export const fromOklch = (l: number, c: number, h: number) => "#" + rgbOfOklch(l, c, h).map((x) => x.toString(16).padStart(2, "0")).join("");

/** sRGB hex of a computed CSS colour, in the forms a browser answers with: `rgb()`, `oklch()` and, for a mix in sRGB,
 * `color(srgb …)`. Null for any other form and for a colour that lets something through. */
export function computedHex(value: string): string | null {
  const m = /^(rgb|oklch|color)a?\((?:srgb )?([^()]+)\)$/.exec(value.trim());
  if (!m) return null;
  const [a, b, c, alpha = 1] = m[2].split(/[\s,/]+/).map((part) => part === "none" ? 0 : Number(part));
  if (![a, b, c].every(Number.isFinite) || alpha !== 1) return null;
  if (m[1] === "oklch") return fromOklch(a, b, c);
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, m[1] === "rgb" ? v : v * 255))).toString(16).padStart(2, "0");
  return `#${part(a)}${part(b)}${part(c)}`;
}

/** WCAG 2 contrast ratio of two opaque sRGB colours (1 to 21; AA asks 4.5 for normal text). */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const y = ({ r, g, b: bl }: Rgba) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(bl);
  const [hi, lo] = [y(a), y(b)].sort((p, q) => q - p);
  return (hi + .05) / (lo + .05);
}

/** Text colour for labels on the accent (badges): the usual dark ink while it reaches WCAG AA (4.5:1), otherwise
 * black or white, whichever reads better. Light themes darken the accent (readableAccent) so far that the dark ink
 * fails (4.2:1 measured on Honigbär); one of black and white always reaches at least 4.58:1. */
export function inkOnAccent(accent: string, ink = "#21160d"): string {
  const bg = parseHex(accent), dark = parseHex(ink);
  if (!bg || !dark || contrastRatio(bg, dark) >= 4.5) return ink;
  const black = { r: 0, g: 0, b: 0, a: 1 }, white = { r: 255, g: 255, b: 255, a: 1 };
  return contrastRatio(bg, black) >= contrastRatio(bg, white) ? "#000000" : "#ffffff";
}

/** The accent made readable on the theme's surfaces: darker on light themes, brighter on dark ones. */
export function readableAccent(hex: string, scheme: "dark" | "light"): string {
  const parsed = parseHex(hex);
  if (!parsed) return hex;
  const { l, c, h } = oklch(parsed);
  if (scheme === "light" && l > .62) return fromOklch(.58, c, h);
  if (scheme === "dark" && l < .66) return fromOklch(.72, c, h);
  return hex;
}
