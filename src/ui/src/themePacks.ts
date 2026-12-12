// Theme styles: a complete look per theme — palette (light and dark), scene, logo, mascot,
// particles, touch feedback and card decoration. Data only (no React), shared by the app, the
// profile validation and the tests. The drawings live in Scenes.tsx and ThemeArt.tsx.
import type { BackgroundId } from "./Backgrounds";
import type { Decor, LogoId, ParticleId, Scheme, StyleId, ThemeValues } from "./types";
import { localize, msg } from "./i18n";

/** How the stylesheet's colours are remapped (see themableColors.ts). Lightness targets are OKLCH L. */
export interface Palette {
  /** Lightness of the deepest background, of raised surfaces (light only) and of text. */
  paper: number; peak?: number; ink: number;
  /** Lightness of the secondary text (--muted). Missing: MUTED_STEP from the ink. */
  muted?: number;
  /** Tint of every grey: hue in degrees and chroma. */
  hue: number; chroma: number;
  /** Shadows and scrims: lightness, chroma, hue, strength (alpha factor). */
  shade: [number, number, number, number];
  /** Chroma factor for status colours. */
  saturation?: number;
  /** Base colours the classic background motifs mix the accent into: light, mid, deep, ground. */
  wall: [string, string, string, string];
}

export type Glyph = "spark" | "honey" | "heart" | "pixel" | "paw" | "flake" | "petal" | "bubble" | "star";

export interface ThemePack {
  id: StyleId;
  name: string;
  tagline: string;
  scheme: Scheme;
  /** Missing dark palette = the stylesheet as written (Ember). */
  palettes: { dark?: Palette; light: Palette };
  accent: Record<Scheme, string>;
  /** Accent suggestions that suit the style. */
  accents: string[];
  scene: BackgroundId;
  particles: ParticleId;
  logo: LogoId;
  glyph: Glyph;
  /** Has a mascot in the corners beside the dock. */
  mascot: boolean;
  values: Partial<ThemeValues>;
}

// Reference lightness of the Ember stylesheet: background #100e11, surfaces #2a252b, text #fff5ee.
const REF_PAPER = .168, REF_PEAK = .272, REF_INK = .976;
/** Secondary text (--muted) this far from the ink. The remap alone put it about .17 away, which gave 2.4-4.4:1 on the
 * see-through cards over the themes' scenes (widget contrast measurement); these steps keep 4.5:1 there. Ember dark
 * (no palette) keeps the stylesheet's grey. */
const MUTED_STEP = { light: .08, dark: .11 };

const dark = (paper: number, ink: number, hue: number, chroma: number, wall: Palette["wall"], extra: Partial<Palette> = {}): Palette =>
  ({ paper, ink, hue, chroma, shade: [0, 0, hue, 1], wall, ...extra });
const light = (paper: number, peak: number, ink: number, hue: number, chroma: number, wall: Palette["wall"], extra: Partial<Palette> = {}): Palette =>
  ({ paper, peak, ink, hue, chroma, shade: [.28, .035, hue, .55], wall, ...extra });

export const themePacks: ThemePack[] = [
  {
    id: "ember", name: msg("Ember"), tagline: msg("Das EmberDeck-Hauptdesign: warmes Anthrazit, Amber und ruhiges Glas."),
    scheme: "dark",
    palettes: { light: light(.945, .99, .27, 55, .018, ["#fff7ef", "#efdccb", "#e2c9b3", "#f5ebe2"]) },
    accent: { dark: "#ffb47a", light: "#c4672c" }, accents: ["#ffb47a", "#ff8f6b", "#f6c177", "#e7a6ff", "#7fbcff"],
    scene: "dusk", particles: "embers", logo: "deck", glyph: "spark", mascot: false,
    values: {},
  },
  {
    id: "bear", name: msg("Honigbär"), tagline: msg("Cremeweiß, Beige und Braun. Ein Bär im Bärenwald, Pollen und Bienen."),
    scheme: "light",
    palettes: {
      light: light(.925, .985, .3, 62, .032, ["#fff6e6", "#ecd6b6", "#d9b98f", "#f4e8d6"]),
      dark: dark(.2, .95, 58, .028, ["#d2a875", "#6b4a33", "#3d2a1e", "#21160f"]),
    },
    accent: { light: "#9a5f32", dark: "#e7b072" }, accents: ["#9a5f32", "#b9782f", "#7b5a3c", "#c98d3b", "#8a6f4e"],
    scene: "bearwood", particles: "pollen", logo: "bear", glyph: "honey", mascot: true,
    values: { radius: 26, gap: 14, transparency: .82, backgroundBrightness: 1, backgroundTint: .6, backgroundDim: .05, clockFont: "Candara" },
  },
  {
    id: "cozy", name: msg("Kaminabend"), tagline: msg("Kaminfeuer, Regen am Fenster, Lichterkette und warme Tassen."),
    scheme: "dark",
    palettes: {
      dark: dark(.19, .955, 50, .03, ["#f0b37a", "#5a3a28", "#32221a", "#1a120d"]),
      light: light(.92, .975, .28, 52, .035, ["#fff1df", "#e8cfb1", "#d3b08a", "#f1e3d0"]),
    },
    accent: { dark: "#f2a65a", light: "#b5652e" }, accents: ["#f2a65a", "#e07a5f", "#d4a373", "#f6bd60", "#c08497"],
    scene: "cabin", particles: "motes", logo: "mug", glyph: "heart", mascot: true,
    values: { radius: 24, gap: 14, transparency: .8, backgroundBrightness: 1, backgroundTint: .7, backgroundDim: .12, clockFont: "Cambria" },
  },
  {
    id: "cyber", name: msg("Neon-Horizont"), tagline: msg("Futuristisch: Neonraster, Datenströme, HUD-Ecken und Bahnschrift."),
    scheme: "dark",
    palettes: {
      dark: dark(.14, .965, 262, .04, ["#38e8ff", "#24305a", "#141a33", "#070a16"], { saturation: 1.15 }),
      light: light(.95, .992, .25, 245, .02, ["#e9fbff", "#c8dcef", "#a9c4e0", "#eef4fa"]),
    },
    accent: { dark: "#22e4ff", light: "#0a86b0" }, accents: ["#22e4ff", "#ff3df2", "#7cff6b", "#ffd23f", "#8f7bff"],
    scene: "grid", particles: "data", logo: "core", glyph: "pixel", mascot: true,
    values: { radius: 10, gap: 10, transparency: .78, backgroundBrightness: 1, backgroundTint: .9, backgroundDim: .18, fontFamily: "Bahnschrift", clockFont: "Bahnschrift" },
  },
  {
    id: "cats", name: msg("Katzencafé"), tagline: msg("Pastell-Lavendel, Katzen am Fenster, Pfotenabdrücke und Wollknäuel."),
    scheme: "light",
    palettes: {
      light: light(.935, .99, .31, 310, .03, ["#fbf3ff", "#e5d5f0", "#cdb6e0", "#f3ebf8"]),
      dark: dark(.2, .955, 305, .035, ["#c9a8ff", "#4a3360", "#2a1e38", "#160f1f"]),
    },
    accent: { light: "#8c55c9", dark: "#c9a8ff" }, accents: ["#8c55c9", "#d0588a", "#5f7fd6", "#c27a4a", "#4e9a8a"],
    scene: "catnap", particles: "paws", logo: "cat", glyph: "paw", mascot: true,
    values: { radius: 30, gap: 14, transparency: .84, backgroundBrightness: 1, backgroundTint: .6, backgroundDim: .04, clockFont: "Candara" },
  },
  {
    id: "winter", name: msg("Winterzauber"), tagline: msg("Verschneiter Wald, Polarlicht, Schneefall und Frost auf den Karten."),
    scheme: "dark",
    palettes: {
      // Muted brighter than the usual step: the snow scene and the frost on the cards lighten the glass (4.1:1 with .86).
      dark: dark(.19, .97, 245, .045, ["#9fe3ff", "#29415f", "#172840", "#0b1424"], { muted: .9 }),
      light: light(.95, .995, .28, 240, .025, ["#f6fbff", "#d9e8f5", "#bcd3e8", "#eef5fb"]),
    },
    accent: { dark: "#8fd8ff", light: "#2f7fb8" }, accents: ["#8fd8ff", "#b4f0e0", "#c9b8ff", "#ff9fb2", "#ffffff"],
    scene: "winter", particles: "snow", logo: "flake", glyph: "flake", mascot: true,
    values: { radius: 22, gap: 12, transparency: .76, backgroundBrightness: 1, backgroundTint: .7, backgroundDim: .12 },
  },
  {
    id: "sakura", name: msg("Kirschblüte"), tagline: msg("Zartrosa Blüten, ferner Berg, sanfter Blütenregen."),
    scheme: "light",
    palettes: {
      light: light(.945, .993, .3, 0, .028, ["#fff4f7", "#f3d6df", "#e6b8c6", "#f8edf1"]),
      dark: dark(.19, .96, 340, .035, ["#ff9fbf", "#4d2a3d", "#2c1924", "#170d13"]),
    },
    accent: { light: "#c94a75", dark: "#ff9fbf" }, accents: ["#c94a75", "#e0699a", "#a8577e", "#d4795b", "#7d8fc4"],
    scene: "sakura", particles: "petals", logo: "blossom", glyph: "petal", mascot: true,
    values: { radius: 24, gap: 12, transparency: .84, backgroundBrightness: 1, backgroundTint: .6, backgroundDim: .03 },
  },
  {
    id: "ocean", name: msg("Tiefsee"), tagline: msg("Lichtstrahlen im Wasser, Quallen, Seegras und aufsteigende Blasen."),
    scheme: "dark",
    palettes: {
      dark: dark(.18, .96, 212, .04, ["#5ff2df", "#174a5c", "#0d2c3c", "#061722"]),
      light: light(.945, .99, .28, 200, .03, ["#effdfc", "#c9ece9", "#a3d8d6", "#e6f6f5"]),
    },
    accent: { dark: "#3fe0c5", light: "#0e8a86" }, accents: ["#3fe0c5", "#62b6ff", "#ff8fa3", "#ffd166", "#9d8cff"],
    scene: "ocean", particles: "bubbles", logo: "jelly", glyph: "bubble", mascot: true,
    values: { radius: 28, gap: 12, transparency: .76, backgroundBrightness: 1, backgroundTint: .75, backgroundDim: .12 },
  },
  {
    id: "space", name: msg("Sternennacht"), tagline: msg("Nebel, Planeten mit Ring, funkelnde Sterne und Sternschnuppen."),
    scheme: "dark",
    palettes: {
      dark: dark(.13, .965, 292, .045, ["#c3a6ff", "#33275e", "#1b1538", "#09071a"]),
      light: light(.95, .992, .27, 290, .022, ["#f8f5ff", "#ddd5f3", "#c2b6e8", "#f1edfb"]),
    },
    accent: { dark: "#b18cff", light: "#6b4fd1" }, accents: ["#b18cff", "#ff8ad8", "#6fd3ff", "#ffd36e", "#7cf2c2"],
    scene: "space", particles: "stars", logo: "planet", glyph: "star", mascot: true,
    values: { radius: 20, gap: 12, transparency: .76, backgroundBrightness: 1, backgroundTint: .8, backgroundDim: .1 },
  },
  {
    // Wished for in the community: near-black cards with thin light borders, one orange accent, no glass, glow or
    // particles. The cards stay calm surfaces; the flat look comes from themefx.css ([data-style=flat]).
    id: "flat", name: msg("Schlicht"), tagline: msg("Flach und dunkel: fast schwarze Karten mit feinem Rand, ein oranger Akzent, kein Glas und keine Effekte."),
    scheme: "dark",
    palettes: {
      dark: dark(.115, .985, 45, .004, ["#3a3634", "#1c1a19", "#0e0d0d", "#050505"]),
      light: light(.965, .995, .22, 45, .004, ["#ffffff", "#ebe9e7", "#d9d6d3", "#f5f4f3"]),
    },
    accent: { dark: "#ff8a1f", light: "#bf5408" }, accents: ["#ff8a1f", "#ffb020", "#ff5a36", "#4aa8ff", "#4ade80"],
    scene: "black", particles: "none", logo: "deck", glyph: "spark", mascot: false,
    values: { radius: 16, gap: 10, transparency: 1, backgroundBrightness: 1, backgroundTint: 0, backgroundDim: 0, cardStyle: "outline" },
  },
];
for (const pack of themePacks) localize(pack, ["name", "tagline"]);

export const packById = (id: StyleId | undefined): ThemePack => themePacks.find((p) => p.id === id) ?? themePacks[0];

/** Old colour presets (before 0.9) and the style that replaced each. */
export const legacyPresets: Record<string, string> = {
  "preset:night": "preset:space", "preset:neon": "preset:cyber", "preset:forest": "preset:cozy", "preset:sunset": "preset:sakura",
  "preset:ice": "preset:winter", "preset:graphite": "preset:ember", "preset:oled": "preset:ember",
};

/** The resolved look of a theme: style, scheme and every adjustable detail with its default. */
export function resolveDecor(style: StyleId | undefined, decor: Decor | undefined) {
  const pack = packById(style);
  return {
    pack,
    scheme: decor?.scheme ?? pack.scheme,
    particles: decor?.particles ?? pack.particles,
    amount: decor?.amount ?? 2,
    mascot: pack.mascot && (decor?.mascot ?? true),
    cardDecor: decor?.cardDecor ?? true,
    feedback: decor?.feedback ?? "theme",
    motion: decor?.motion ?? 2,
    logo: decor?.logo ?? pack.logo,
  };
}

const n = (x: number) => String(Math.round(x * 10000) / 10000);
/**
 * CSS variables that remap the stylesheet's colours (see themableColors.ts). Empty for Ember dark:
 * the stylesheet as written.
 */
export function paletteVars(pack: ThemePack, scheme: Scheme): Record<string, string> {
  const p = pack.palettes[scheme];
  if (!p) return {};
  const vars: Record<string, string> = { "--tc-nc": n(p.chroma), "--tc-nh": n(p.hue), "--tc-sc": n(p.saturation ?? 1) };
  if (p.peak !== undefined) {
    // Light: a tent — dark surfaces rise to the peak, everything brighter falls towards the ink.
    const up = (p.peak - p.paper) / (REF_PEAK - REF_PAPER), down = (p.ink - p.peak) / (REF_INK - REF_PEAK);
    Object.assign(vars, { "--tc-la": n(up), "--tc-lb": n(p.paper - REF_PAPER * up), "--tc-lc": n(down), "--tc-ld": n(p.peak - REF_PEAK * down) });
    vars["--tc-ml"] = n(p.muted ?? p.ink + MUTED_STEP.light);
  } else {
    const slope = (p.ink - p.paper) / (REF_INK - REF_PAPER);
    Object.assign(vars, { "--tc-la": n(slope), "--tc-lb": n(p.paper - REF_PAPER * slope), "--tc-lc": "0", "--tc-ld": "9" });
    vars["--tc-ml"] = n(p.muted ?? p.ink - MUTED_STEP.dark);
  }
  const [l, c, h, a] = p.shade;
  Object.assign(vars, { "--tc-hl": n(l), "--tc-hc": n(c), "--tc-hh": n(h), "--tc-ha": n(a) });
  return vars;
}
