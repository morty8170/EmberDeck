// Themes: a named set of appearance values. Every built-in theme is a complete style (palette,
// scene, logo, mascot, particles, card decoration; see themePacks.ts); the person can save their
// own adjusted versions, and each view can use its own theme.
import { backgroundCatalog } from "./Backgrounds";
import { packById, resolveDecor, themePacks, type ThemePack } from "./themePacks";
import { logoIds, particleIds, styleIds, type BackgroundMedia, type CardStyle, type Decor, type Mode, type Profile, type Scheme, type StyleId, type Theme, type ThemeValues } from "./types";
import { labels, localize, msg } from "./i18n";

export const cardStyles: readonly CardStyle[] = ["glass", "solid", "clear", "outline"];
export const cardStyleLabels: Record<CardStyle, string> = labels({ glass: msg("Glas"), solid: msg("Deckend"), clear: msg("Ohne Fläche"), outline: msg("Nur Rand") });

/** The full values of a style in one scheme (its own accent for that scheme). */
export function packValues(pack: ThemePack, scheme: Scheme = pack.scheme): ThemeValues {
  return {
    accent: pack.accent[scheme], background: pack.scene, backgroundBrightness: .9, backgroundTint: .72, backgroundDim: .25, radius: 22, gap: 12,
    transparency: .78, cardStyle: "glass", backgroundMedia: null, backgroundBlur: 0, fontFamily: undefined, clockFont: undefined,
    ...pack.values, style: pack.id, decor: scheme === pack.scheme ? {} : { scheme },
  };
}
/** Built-in themes, one per style. Ids start with "preset:" so they never clash with saved ones. */
export const presetThemes: Theme[] = themePacks.map((pack) => localize({ id: `preset:${pack.id}`, name: pack.name, values: packValues(pack) }, ["name"]));

/** The drawn background is the person's own: another motif than the theme's, or its brightness, tint or dimming changed. */
export function ownBackground(v: ThemeValues): boolean {
  const pack = packById(v.style), theme = packValues(pack, resolveDecor(v.style, v.decor).scheme);
  return (["background", "backgroundBrightness", "backgroundTint", "backgroundDim"] as const).some((key) => v[key] !== theme[key]);
}

/** The appearance values currently in the settings, as a theme body. */
export function currentValues(s: Profile["settings"]): ThemeValues {
  return {
    accent: s.accent, background: s.background, backgroundMedia: s.backgroundMedia ?? null, backgroundBrightness: s.backgroundBrightness,
    backgroundTint: s.backgroundTint, backgroundDim: s.backgroundDim, backgroundBlur: s.backgroundBlur ?? 0, radius: s.radius, gap: s.gap,
    transparency: s.transparency, fontFamily: s.fontFamily, clockFont: s.clockFont, cardStyle: s.cardStyle ?? "glass",
    style: s.style ?? "ember", decor: { ...s.decor },
    ...(s.colors ? { colors: { ...s.colors } } : {}),
  };
}
/** The id of a built-in theme in a brightness: "preset:cats" in the style's own one, else "preset:cats:dark". */
export const presetId = (style: StyleId, scheme: Scheme) => `preset:${style}${scheme === packById(style).scheme ? "" : `:${scheme}`}`;
/** The built-in theme of such an id, or undefined. */
export function presetTheme(id: string): Theme | undefined {
  const own = presetThemes.find((t) => t.id === id);
  if (own) return own;
  const pack = themePacks.find((p) => id === presetId(p.id, p.scheme === "dark" ? "light" : "dark"));
  return pack && { id, name: pack.name, values: packValues(pack, pack.scheme === "dark" ? "light" : "dark") };
}
export const findTheme = (s: Profile["settings"], id: string | undefined) => id ? presetTheme(id) ?? (s.themes ?? []).find((t) => t.id === id) : undefined;
/** Appearance for a view: its own theme if one is set, otherwise the normal settings. */
export function appearanceFor(s: Profile["settings"], mode: Mode): ThemeValues {
  const theme = findTheme(s, s.modeThemes?.[mode]);
  const base = currentValues(s);
  if (!theme) return base;
  // Themes saved before styles existed have no style and no fonts: they keep Ember and the person's fonts.
  return theme.values.style ? { ...base, ...theme.values, decor: { ...theme.values.decor } }
    : { ...base, ...theme.values, style: "ember", decor: {}, fontFamily: theme.values.fontFamily ?? base.fontFamily, clockFont: theme.values.clockFont ?? base.clockFont };
}
/** Copies a theme into the normal settings. */
export function applyTheme(s: Profile["settings"], values: ThemeValues) {
  s.accent = values.accent; s.background = values.background; s.backgroundMedia = values.backgroundMedia ?? null;
  s.backgroundBrightness = values.backgroundBrightness; s.backgroundTint = values.backgroundTint; s.backgroundDim = values.backgroundDim;
  s.backgroundBlur = values.backgroundBlur ?? 0; s.radius = values.radius; s.gap = values.gap; s.transparency = values.transparency;
  s.cardStyle = values.cardStyle ?? "glass";
  if (values.colors) s.colors = { ...values.colors }; else delete s.colors;
  if (values.style) {
    // A complete style brings its fonts (or the default ones) and its own decoration settings.
    s.style = values.style; s.decor = { ...values.decor };
    if (values.fontFamily) s.fontFamily = values.fontFamily; else delete s.fontFamily;
    if (values.clockFont) s.clockFont = values.clockFont; else delete s.clockFont;
  } else {
    if (values.fontFamily !== undefined) s.fontFamily = values.fontFamily;
    if (values.clockFont !== undefined) s.clockFont = values.clockFont;
  }
}
/** The personal preferences that are not part of a style: amount of particles, animation strength, touch feedback, mascot and
 * card decoration on/off. */
const personal = (d: Decor = {}): Decor => ({ amount: d.amount, motion: d.motion, feedback: d.feedback, mascot: d.mascot, cardDecor: d.cardDecor });
/**
 * Switches to a style. The brightness the person chose stays (light stays light, dark stays dark) unless `scheme` says
 * otherwise, and so do the personal preferences.
 */
export function applyStyle(s: Profile["settings"], id: StyleId, scheme: Scheme = resolveDecor(s.style, s.decor).scheme) {
  const pack = packById(id);
  const keep = personal(s.decor);
  applyTheme(s, packValues(pack, scheme));
  s.decor = { ...clean(keep), ...s.decor };
}
/** Puts a whole look from before back (season.ts), in the brightness of now. Personal preferences set now win over its own. */
export function bringBack(s: Profile["settings"], look: ThemeValues) {
  const { scheme } = resolveDecor(s.style, s.decor), keep = personal(s.decor);
  applyTheme(s, look);
  applyScheme(s, scheme);
  s.decor = { ...s.decor, ...clean(keep) };
}
/** Switches between the light and dark version of the current style, with the matching accent. */
export function applyScheme(s: Profile["settings"], scheme: Scheme) {
  const pack = packById(s.style);
  const { scheme: current } = resolveDecor(s.style, s.decor);
  // Keep a personally chosen accent; only the style's own accent follows the scheme.
  if (s.accent === pack.accent[current]) s.accent = pack.accent[scheme];
  s.decor = clean({ ...s.decor, scheme: scheme === pack.scheme ? undefined : scheme });
}
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/* ---------- validation (shared by the profile and theme import) ---------- */
const finite = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
/** Font family names go into CSS: no quotes, semicolons, braces or angle brackets. */
export const validFont = (v: unknown) => v === undefined || (typeof v === "string" && /^[^"'\\;{}<>()]{1,100}$/.test(v));
export const validColor = (v: unknown) => typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
/** Media URLs may only point at EmberDeck's own local hosts (pictures/videos copied by the host, Wallpaper Engine folder). */
export const validMediaUrl = (v: unknown) => typeof v === "string" && v.length <= 600 && /^https:\/\/(media|wallpaper)\.emberdeck\.local\/[^"'\\<>\s]*$/.test(v);
/** A Wallpaper Engine item: a Workshop item (numeric id, wallpaper host) or an own project ("p-" + hash, own host). */
const validWallpaperSource = (id: string, url: unknown) => typeof url === "string" && url.length <= 600 && (
  (/^\d{1,20}$/.test(id) && /^https:\/\/(media|wallpaper)\.emberdeck\.local\/[^"'\\<>\s]*$/.test(url))
  || (/^p-[\da-f]{16}$/.test(id) && /^https:\/\/myprojects\.emberdeck\.local\/[^"'\\<>\s]*$/.test(url)));
export function validMedia(m: unknown): m is BackgroundMedia | null | undefined {
  if (m === undefined || m === null) return true;
  const x = m as Record<string, unknown>;
  if (typeof x !== "object" || !text(x.name, 200)) return false;
  if (x.type === "image" || x.type === "video") return validMediaUrl(x.url);
  if (x.type === "folder") return finite(x.seconds, 5, 3600);
  if (x.type === "wallpaper") return typeof x.id === "string" && ["video", "web", "scene"].includes(x.kind as string) && validWallpaperSource(x.id, x.url);
  return false;
}
export function validThemeValues(v: unknown): v is ThemeValues {
  const t = v as ThemeValues;
  return !!t && typeof t === "object" && validColor(t.accent) && Object.hasOwn(backgroundCatalog, t.background)
    && finite(t.backgroundBrightness, .35, 1.4) && finite(t.backgroundTint, 0, 1) && finite(t.backgroundDim, 0, .75)
    && (t.backgroundBlur === undefined || finite(t.backgroundBlur, 0, 30)) && finite(t.radius, 0, 32) && finite(t.gap, 4, 24)
    && finite(t.transparency, .4, 1) && validFont(t.fontFamily) && validFont(t.clockFont)
    && (t.cardStyle === undefined || cardStyles.includes(t.cardStyle)) && validMedia(t.backgroundMedia) && validColors(t.colors)
    && (t.style === undefined || (styleIds as readonly string[]).includes(t.style)) && validDecor(t.decor);
}
export function validDecor(v: unknown): v is Decor | undefined {
  if (v === undefined) return true;
  const d = v as Decor;
  return !!d && typeof d === "object" && !Array.isArray(d)
    && Object.keys(d).every((k) => ["scheme", "particles", "amount", "mascot", "cardDecor", "feedback", "motion", "logo"].includes(k))
    && (d.scheme === undefined || d.scheme === "dark" || d.scheme === "light")
    && (d.particles === undefined || (particleIds as readonly string[]).includes(d.particles))
    && (d.amount === undefined || [1, 2, 3].includes(d.amount)) && (d.motion === undefined || [1, 2, 3].includes(d.motion))
    && (d.mascot === undefined || typeof d.mascot === "boolean") && (d.cardDecor === undefined || typeof d.cardDecor === "boolean")
    && (d.feedback === undefined || ["theme", "ripple", "off"].includes(d.feedback))
    && (d.logo === undefined || (logoIds as readonly string[]).includes(d.logo));
}
export function validTheme(v: unknown): v is Theme {
  const t = v as Theme;
  return !!t && typeof t === "object" && typeof t.id === "string" && /^[\w:-]{1,64}$/.test(t.id) && !t.id.startsWith("preset:")
    && text(t.name, 60) && validThemeValues(t.values);
}

/* ---------- dominant colour for the automatic accent ---------- */
const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
/** Most colourful bright tone of an image: average of the most saturated pixels, lifted for dark-background contrast. */
export function dominantColor(pixels: Uint8ClampedArray): string | null {
  const buckets = new Map<number, { r: number; g: number; b: number; n: number; score: number }>();
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2], a = pixels[i + 3];
    if (a < 200) continue;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max === 0 ? 0 : (max - min) / max;
    if (max < 60 || sat < .25) continue;
    // 12 hue buckets.
    const hue = max === min ? 0 : max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    const key = Math.floor(hue * 2);
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0, score: 0 };
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n++; bucket.score += sat * (max / 255);
    buckets.set(key, bucket);
  }
  const best = [...buckets.values()].sort((a, b) => b.score - a.score)[0];
  if (!best || best.n < 8) return null;
  let r = best.r / best.n, g = best.g / best.n, b = best.b / best.n;
  // Raise the brightest channel to at least 200; light themes darken it again (readableAccent).
  const lift = 200 / Math.max(r, g, b, 1);
  if (lift > 1) { r = Math.min(255, r * lift); g = Math.min(255, g * lift); b = Math.min(255, b * lift); }
  return hex(r, g, b);
}

/** Own colours of the theme editor: every colour optional, tint 0-360°, strength 0-0.3. */
export function validColors(v: unknown): boolean {
  if (v === undefined) return true;
  const c = v as import("./types").CustomColors;
  const num = (x: unknown, min: number, max: number) => x === undefined || (typeof x === "number" && Number.isFinite(x) && x >= min && x <= max);
  return !!c && typeof c === "object" && typeof c.enabled === "boolean"
    && [c.card, c.window, c.particles].every((x) => x === undefined || validColor(x)) && num(c.hue, 0, 360) && num(c.chroma, 0, .3);
}