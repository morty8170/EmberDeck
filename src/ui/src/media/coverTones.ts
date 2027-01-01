// What the media page, card and window take from a cover: only its hue and its strength. The lightness is always ours, so every
// text on it keeps its contrast whatever the cover looks like (coverTones.test.ts computes it for every theme). A light theme
// gets the same with the lightness mirrored. Pure up to `softPicture`, which needs a canvas.
import { useMemo } from "react";
import { fromOklch, oklch, rgbOfOklch } from "../color";
import { SIDE, useCover, type Cover, type CoverSample } from "../coverSample";
import type { Scheme } from "../types";

export interface CoverTones {
  /** What is filled or switched on: play, the way that is gone, the strokes, the level. And what is written on it. */
  accent: string; ink: string;
  /** The end of the room's band that is farthest from the texts: the dark ring of the record stands on it. */
  ground: string;
}

/** The room: its band of lightness (from the cover's darkest place to its lightest), and the most strength it takes. */
const ROOM = { dark: { from: .175, to: .34, most: .095, more: 1.7 }, light: { from: .868, to: .97, most: .055, more: 1.3 } } as const;
/** The accent's lightness with a colour, and without one: cream in the dark, a soft black on a light ground. */
const ACCENT = { dark: { l: .81, plain: .9, ink: "#1d140c" }, light: { l: .47, plain: .36, ink: "#ffffff" } } as const;
const clamp = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

/** Lightness, and the two axes of colour (OKLab), of every pixel. */
function lab(pixels: ArrayLike<number>) {
  const n = pixels.length / 4, out = { l: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    const { l, c, h } = oklch({ r: pixels[i * 4]!, g: pixels[i * 4 + 1]!, b: pixels[i * 4 + 2]!, a: 1 }), turn = h * Math.PI / 180;
    out.l[i] = l; out.a[i] = c * Math.cos(turn); out.b[i] = c * Math.sin(turn);
  }
  return out;
}
const average = (values: Float32Array) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);
/** The cover's tone as a whole: hue in degrees, and how strong it is. */
export function meanTone(pixels: ArrayLike<number>) {
  const { a, b } = lab(pixels), x = average(a), y = average(b);
  return { c: Math.hypot(x, y), h: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 };
}

/** The accent follows the most colourful spot. A cover without one (black and white) gives a calm tone of its own, hardly tinted
 * by the whole, never the theme's accent: that would be a colour the cover does not have. */
export function accentOf({ spot, pixels }: Pick<CoverSample, "spot" | "pixels">, scheme: Scheme): Pick<CoverTones, "accent" | "ink"> {
  const { l, plain, ink } = ACCENT[scheme];
  if (!spot) { const { c, h } = meanTone(pixels); return { accent: fromOklch(plain, Math.min(.012, c), h), ink }; }
  const { r, g, b } = { r: parseInt(spot.slice(1, 3), 16), g: parseInt(spot.slice(3, 5), 16), b: parseInt(spot.slice(5, 7), 16) }, { c, h } = oklch({ r, g, b, a: 1 });
  return { accent: fromOklch(l, clamp(.05, c, .15), h), ink };
}

/** A dark yellow is an olive to the eye: in the dark room yellows and oranges lie nearer to orange. Smooth at both ends, and no other hue
 * moves (45° is a warm orange, 140° a green). */
export const warmed = (hue: number) => hue <= 45 || hue >= 140 ? hue : 45 + 95 * ((hue - 45) / 95) ** 1.9;

/** Pixels of the soft picture before it is drawn large. */
const SMALL = 32;
/** The cover as a soft, small picture: averaged, blurred, and its lightness pressed into the room's band. Its own darkest and
 * lightest places take the two ends, so a black cover keeps its shapes and a white one does not glare. */
export function softRoom(pixels: ArrayLike<number>, side: number, scheme: Scheme): { side: number; pixels: Uint8ClampedArray<ArrayBuffer>; ground: string } {
  const { from, to, most, more } = ROOM[scheme], full = lab(pixels), n = SMALL;
  const shrink = (channel: Float32Array) => {
    const out = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const x0 = Math.floor(x * side / n), x1 = Math.max(x0 + 1, Math.ceil((x + 1) * side / n)), y0 = Math.floor(y * side / n), y1 = Math.max(y0 + 1, Math.ceil((y + 1) * side / n));
      let sum = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) sum += channel[v * side + u]!;
      out[y * n + x] = sum / ((x1 - x0) * (y1 - y0));
    }
    return out;
  };
  /** A blur in both directions; the edge repeats itself. */
  const blur = (channel: Float32Array) => {
    let now = channel;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 0], [0, 1], [2, 0], [0, 2]] as const) {
      const next = new Float32Array(n * n), at = (x: number, y: number) => now[clamp(0, y, n - 1) * n + clamp(0, x, n - 1)]!;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) next[y * n + x] = (at(x - dx, y - dy) + 2 * at(x, y) + at(x + dx, y + dy)) / 4;
      now = next;
    }
    return now;
  };
  const l = blur(shrink(full.l)), a = blur(shrink(full.a)), b = blur(shrink(full.b));
  const least = Math.min(...l), span = Math.max(.12, Math.max(...l) - least), out = new Uint8ClampedArray(new ArrayBuffer(n * n * 4));
  let ground = scheme === "dark" ? 2 : -1, colour: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < n * n; i++) {
    const share = .3 * l[i]! + .7 * Math.min(1, (l[i]! - least) / span) ** .62, light = from + (to - from) * clamp(0, share, 1);
    const c = Math.hypot(a[i]!, b[i]!), hue = (Math.atan2(b[i]!, a[i]!) * 180 / Math.PI + 360) % 360, rgb = rgbOfOklch(light, Math.min(most, c * more), scheme === "dark" ? warmed(hue) : hue);
    out.set([...rgb, 255], i * 4);
    if (scheme === "dark" ? light < ground : light > ground) { ground = light; colour = rgb; }
  }
  return { side: n, pixels: out, ground: "#" + colour.map((v) => v.toString(16).padStart(2, "0")).join("") };
}

/** Side of the picture that lies behind the page. */
const LARGE = 160;
/** The soft picture as an address, large enough to be stretched over the whole screen without a filter. */
function softPicture({ side, pixels }: { side: number; pixels: Uint8ClampedArray<ArrayBuffer> }): string | null {
  try {
    const canvas = (size: number) => { const made = document.createElement("canvas"); made.width = made.height = size; return made; };
    const small = canvas(side), large = canvas(LARGE), from = small.getContext("2d"), to = large.getContext("2d");
    if (!from || !to) return null;
    from.putImageData(new ImageData(pixels, side, side), 0, 0);
    to.imageSmoothingQuality = "high";
    // (A little beyond its edges, where the smoothing has no neighbours.)
    to.drawImage(small, 1, 1, side - 2, side - 2, 0, 0, LARGE, LARGE);
    return large.toDataURL("image/png");
  } catch { return null; }
}

/** Made once per cover and scheme. */
const made = new WeakMap<CoverSample, Partial<Record<Scheme, CoverTones & { picture: string | null }>>>();
function tonesOf(cover: CoverSample, scheme: Scheme) {
  const before = made.get(cover) ?? {}, room = before[scheme] ? null : softRoom(cover.pixels, SIDE, scheme);
  if (room) made.set(cover, Object.assign(before, { [scheme]: { ...accentOf(cover, scheme), ground: room.ground, picture: softPicture(room) } }));
  return before[scheme]!;
}
/** From here on (width by height) a picture is a video's: wider than any sleeve. */
export const WIDE = 1.2;
export type CoverLook = { state: Cover["state"]; /** Width by height; 1 while nobody knows. */ ratio: number } & Partial<CoverTones> & { picture?: string | null };
/** The scheme the page is drawn in (shell/theme.ts puts it on the root). */
export const schemeNow = (): Scheme => document.documentElement.dataset.scheme === "light" ? "light" : "dark";

/** The tones of the cover at `src`; without a cover, or one nobody may read, only its state: the theme's colours stay. */
export function useCoverLook(src: string | null | undefined): CoverLook {
  const cover = useCover(src);
  return cover.state === "read" ? { state: "read", ratio: cover.ratio, ...tonesOf(cover, schemeNow()) } : { state: cover.state, ratio: 1 };
}
/** Only the accent, for a place that is black in every theme (the islands); null: no cover, the theme's colours stay. */
export function useAccentOnBlack(src: string | null | undefined): Record<string, string> | null {
  const cover = useCover(src);
  return useMemo(() => { if (cover.state !== "read") return null; const { accent, ink } = accentOf(cover, "dark"); return { "--accent": accent, "--accent-ink": ink }; }, [cover]);
}
/** The cover's accent for everything below an element (its style), and the ground of the record's ring; nothing without a cover. */
export const accentVars = ({ accent, ink, ground }: CoverLook): Record<string, string> => accent && ink ? { "--accent": accent, "--accent-ink": ink, "--ground": ground! } : {};
