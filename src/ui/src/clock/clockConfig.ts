// Clock designs (0.34): the register of designs, the options each one uses, how a widget's saved fields become the
// options a face draws with, and their validation. Pure (no React, no DOM), so the profile validation, the editor and
// the tests share it. The faces themselves: ClockFace.tsx (and designs.tsx, loaded when first needed).
//
// Saved fields (WidgetConfig in types.ts, all optional, so every older profile stays valid and looks the same):
//   clockDesign      the design; missing = the older `clockStyle` ("analog" → analog, otherwise digital)
//   clockColor       "accent" (the widget's accent, else the theme's) or "own" with clockOwnColor; missing = theme ink
//   clockFontFamily  an installed font for this clock; missing = the theme's clock font (--clock-font)
//   clockHours       "12" or "24"; missing = like the settings (settings.clock24)
//   showDate         the date line on/off (missing = on), clockDateStyle "short" | "long" (missing = long),
//                    clockWeekday (missing = on), clockWeek (calendar week, missing = off)
//   clockGlow        glow of lit digits and words; missing = the design's own default
//   clockMotion      "on" | "off"; missing = like "Bewegung reduzieren" (Flip animates always: owner decision)
//   clockWords       word clock language "de" | "en" (missing = the interface language), clockWordDots (minute dots,
//                    missing = on), clockWordRegional (German "viertel drei / dreiviertel drei", missing = off)
//   clockZones       the world clock's further places (1-3) beside the widget's own time zone
//   clockDial        an analog dial of 0.34 ("orbit", "sector"); it wins over clockFace, which then stays one of the
//                    four dials 0.33 knows (missing = classic), so an older version keeps the clock (with a classic dial)
// The analog face keeps clockFace (the four dials of 0.23), clockNumbers and clockHands.
import { msg } from "../i18n";
import type { WidgetConfig, WidgetKind } from "../types";

/* ---------------- designs ---------------- */
export const clockDesignIds = ["digital", "flip", "words", "led", "lcd", "matrix", "minimal", "outline", "stacked", "rings", "analog", "binary", "dayarc", "world"] as const;
export type ClockDesign = (typeof clockDesignIds)[number];
/** Analog dials: the four of 0.23, saved in `clockFace` (older versions check it against exactly these), and the two of
 * 0.34, saved in `clockDial` (unknown to older versions, which ignore it and draw the classic dial instead of leaving
 * the clock out). */
export const classicClockFaces = ["classic", "minimal", "ring", "dots"] as const;
export type ClassicClockFace = (typeof classicClockFaces)[number];
export const clockDials = ["orbit", "sector"] as const;
export type ClockDial = (typeof clockDials)[number];
export const clockFaces = [...classicClockFaces, ...clockDials] as const;
export type ClockFace = (typeof clockFaces)[number];
/** The dial a clock draws: its 0.34 dial, else its older face. */
export const faceOf = (config: WidgetConfig): ClockFace => config.clockDial ?? config.clockFace ?? "classic";
/** The fields the editor writes for a dial: a dial of 0.34 in `clockDial` with `clockFace` left at classic, an older
 * one in `clockFace` as before. */
export function withFace(config: WidgetConfig, face: ClockFace): WidgetConfig {
  const next: WidgetConfig = { ...config };
  delete next.clockDial; delete next.clockFace;
  if ((clockDials as readonly string[]).includes(face)) next.clockDial = face as ClockDial;
  else if (face !== "classic") next.clockFace = face as ClassicClockFace;
  return next;
}
export const clockHandStyles = ["classic", "slim", "bold"] as const;

/** Options the editor offers for a design (only these are shown). "zone": time zone and place name. */
export type ClockOption = "seconds" | "date" | "color" | "font" | "hours" | "glow" | "motion" | "zone";

export interface ClockDesignSpec {
  id: ClockDesign;
  /** Name in the design picker (German source, translated where shown). */
  label: string;
  options: readonly ClockOption[];
  /** Glow when the widget has no own choice. */
  glow?: boolean;
  /** Animates on every change, whatever "Bewegung reduzieren" says (owner decision for Flip, like the Standby pixel
   * shift: the flip is the design). */
  alwaysAnimates?: boolean;
  /** Drawn in the start bundle (digital, analog); every other design loads with designs.tsx when first shown. */
  inStart?: boolean;
}

const text: readonly ClockOption[] = ["seconds", "date", "color", "font", "hours", "glow", "motion", "zone"];
export const clockDesigns: readonly ClockDesignSpec[] = [
  { id: "digital", label: msg("Digital"), options: ["seconds", "date", "color", "font", "hours", "glow", "zone"], inStart: true },
  { id: "flip", label: msg("Flip"), options: ["seconds", "date", "color", "font", "hours", "zone"], alwaysAnimates: true },
  { id: "words", label: msg("Wortuhr"), options: ["date", "color", "font", "glow", "motion", "zone"], glow: true },
  { id: "led", label: msg("Retro-LED"), options: ["seconds", "date", "color", "hours", "glow", "motion", "zone"], glow: true },
  { id: "lcd", label: msg("LCD"), options: ["seconds", "date", "color", "hours", "zone"] },
  { id: "matrix", label: msg("Punktmatrix"), options: ["seconds", "date", "color", "hours", "glow", "motion", "zone"], glow: true },
  { id: "minimal", label: msg("Minimal"), options: text },
  { id: "outline", label: msg("Kontur"), options: text },
  { id: "stacked", label: msg("Gestapelt"), options: text },
  { id: "rings", label: msg("Ringe"), options: text },
  { id: "analog", label: msg("Analog"), options: ["seconds", "date", "color", "font", "hours", "zone"], inStart: true },
  { id: "binary", label: msg("Binär"), options: ["seconds", "date", "color", "hours", "glow", "motion", "zone"] },
  { id: "dayarc", label: msg("Tagesbogen"), options: ["color", "font", "hours", "zone"] },
  { id: "world", label: msg("Weltuhr"), options: ["color", "font", "hours"] },
];
export const designSpec = (id: ClockDesign): ClockDesignSpec => clockDesigns.find((d) => d.id === id) ?? clockDesigns[0];
export const designHas = (id: ClockDesign, option: ClockOption) => designSpec(id).options.includes(option);

/** The design a widget shows: its own, else the older digital/analog switch (profiles before 0.34). */
export function designOf(config: WidgetConfig): ClockDesign {
  return config.clockDesign ?? (config.clockStyle === "analog" ? "analog" : "digital");
}
/** The fields the editor writes for a design: digital and analog keep the older form (clockStyle), so a profile with
 * them reads the same in older versions; every other design is `clockDesign` (an older version shows it digital). */
export function withDesign(config: WidgetConfig, design: ClockDesign): WidgetConfig {
  const next: WidgetConfig = { ...config, clockDesign: design === "digital" || design === "analog" ? undefined : design, clockStyle: design === "analog" ? "analog" : undefined };
  // The world clock lists places of its own; the other designs never keep them.
  if (design !== "world") delete next.clockZones;
  return next;
}

/* ---------------- resolved options ---------------- */
export type ClockDateStyle = "off" | "short" | "long";
export type ClockColor = "theme" | "accent" | "own";
export interface ClockPlace { zone?: string; label?: string }
export interface ClockOptions {
  design: ClockDesign;
  hour12: boolean;
  seconds: boolean;
  date: ClockDateStyle;
  weekday: boolean;
  week: boolean;
  glow: boolean;
  motion: boolean;
  color: ClockColor;
  ownColor?: string;
  font?: string;
  zone?: string;
  zoneLabel?: string;
  face: ClockFace;
  numbers: "all" | "quarters" | "none";
  hands: (typeof clockHandStyles)[number];
  words: "de" | "en";
  wordDots: boolean;
  wordRegional: boolean;
  /** The world clock's places: the widget's own zone first (missing = this PC), then its further places. */
  places: ClockPlace[];
}
export interface ClockContext {
  /** settings.clock24 (missing = 24 h). */
  clock24?: boolean;
  /** "Bewegung reduzieren" or the system's reduced motion. */
  reducedMotion: boolean;
  /** Interface language: the word clock's default. */
  language: "de" | "en";
}

/** The options a face draws with: the widget's fields, the design's defaults and the settings. A design never shows
 * what it does not offer (a word clock has no seconds, a day arc no date line). */
export function clockOptions(config: WidgetConfig, ctx: ClockContext): ClockOptions {
  const design = designOf(config);
  const spec = designSpec(design);
  const has = (option: ClockOption) => spec.options.includes(option);
  const face = faceOf(config);
  const motion = spec.alwaysAnimates ? true : !has("motion") ? false
    : config.clockMotion === "on" ? true : config.clockMotion === "off" ? false : !ctx.reducedMotion;
  return {
    design,
    hour12: config.clockHours ? config.clockHours === "12" : ctx.clock24 === false,
    seconds: has("seconds") && (config.showSeconds ?? false),
    date: !has("date") || config.showDate === false ? "off" : config.clockDateStyle ?? "long",
    weekday: config.clockWeekday ?? true,
    week: config.clockWeek ?? false,
    glow: has("glow") && (config.clockGlow ?? spec.glow ?? false),
    motion,
    color: config.clockColor ?? "theme",
    ownColor: config.clockColor === "own" ? config.clockOwnColor : undefined,
    font: has("font") ? config.clockFontFamily : undefined,
    zone: config.timeZone,
    zoneLabel: config.zoneLabel,
    face,
    numbers: config.clockNumbers ?? (face === "classic" ? "quarters" : "none"),
    hands: config.clockHands ?? "classic",
    words: config.clockWords ?? ctx.language,
    wordDots: config.clockWordDots ?? true,
    wordRegional: config.clockWordRegional ?? false,
    places: [{ zone: config.timeZone, label: config.zoneLabel }, ...(design === "world" ? (config.clockZones ?? []).map((p) => ({ zone: p.zone, label: p.label })) : [])],
  };
}
/** Whether the face has to wake every second: seconds are shown and the design shows them. */
export const needsSeconds = (o: ClockOptions) => o.seconds;

/* ---------------- validation ---------------- */
/** IANA time zone name the browser knows ("Europe/Berlin", "UTC"). */
export function validTimeZone(zone: unknown): boolean {
  if (typeof zone !== "string" || zone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(zone)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: zone }); return true; } catch { return false; }
}
/** Further places of the world clock (beside the widget's own time zone; 2-4 places in all). */
export const maxClockZones = 3;
/** The same rule as themes.ts validFont (an installed font family name, no CSS syntax in it). */
const validFont = (v: unknown) => typeof v === "string" && /^[^"'\\;{}<>()]{1,100}$/.test(v);
const oneOf = (v: unknown, allowed: readonly string[]) => v === undefined || (typeof v === "string" && allowed.includes(v));
const bool = (v: unknown) => v === undefined || typeof v === "boolean";
const label = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= 40);
const validPlace = (p: unknown) => !!p && typeof p === "object" && !Array.isArray(p) && validTimeZone((p as ClockPlace).zone) && label((p as ClockPlace).label)
  && Object.keys(p).every((key) => key === "zone" || key === "label");
/** The clock fields added in 0.34 (the older ones: featureConfig.ts). A widget of another kind never carries them. */
export const clockFields = ["clockDesign", "clockColor", "clockOwnColor", "clockFontFamily", "clockHours", "clockDateStyle", "clockWeekday", "clockWeek",
  "clockGlow", "clockMotion", "clockWords", "clockWordDots", "clockWordRegional", "clockZones", "clockDial"] as const satisfies readonly (keyof WidgetConfig)[];
export function validClockFields(kind: WidgetKind, c: WidgetConfig): boolean {
  if (kind !== "clock") return clockFields.every((field) => c[field] === undefined);
  const zones = c.clockZones;
  return oneOf(c.clockDesign, clockDesignIds) && oneOf(c.clockColor, ["accent", "own"])
    && (c.clockOwnColor === undefined || (typeof c.clockOwnColor === "string" && /^#[\da-f]{6}$/i.test(c.clockOwnColor)))
    && (c.clockFontFamily === undefined || validFont(c.clockFontFamily)) && oneOf(c.clockHours, ["12", "24"]) && oneOf(c.clockDateStyle, ["short", "long"])
    && bool(c.clockWeekday) && bool(c.clockWeek) && bool(c.clockGlow) && oneOf(c.clockMotion, ["on", "off"]) && oneOf(c.clockWords, ["de", "en"])
    && bool(c.clockWordDots) && bool(c.clockWordRegional) && oneOf(c.clockDial, clockDials)
    && (zones === undefined || (Array.isArray(zones) && zones.length <= maxClockZones && zones.every(validPlace) && new Set(zones.map((p) => p.zone)).size === zones.length));
}
/** Loading a profile: a dial of 0.34 found in `clockFace` (written by a build before the dials moved to `clockDial`)
 * moves to `clockDial`; a design, dial, face or hand style this version does not know (a newer version's) falls back to
 * the default (digital, classic) instead of the widget being left out. True when something changed. */
export function repairClockConfig(c: WidgetConfig): boolean {
  let changed = false;
  const face = c.clockFace as string | undefined;
  if (face !== undefined && (clockDials as readonly string[]).includes(face)) {
    if (c.clockDial === undefined) c.clockDial = face as ClockDial;
    delete c.clockFace;
    changed = true;
  }
  const drop = (field: "clockDesign" | "clockFace" | "clockDial" | "clockHands", allowed: readonly string[]) => {
    if (typeof c[field] === "string" && !allowed.includes(c[field] as string)) { delete c[field]; changed = true; }
  };
  drop("clockDesign", clockDesignIds);
  drop("clockFace", classicClockFaces);
  drop("clockDial", clockDials);
  drop("clockHands", clockHandStyles);
  return changed;
}
