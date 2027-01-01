// The app's look as values: what the wallpaper shows, the CSS variables on the app element and the palette on the
// document root. Pure functions; useThemeVars.ts puts them together for App.
import type { CSSProperties } from "react";
import { inkOnAccent } from "../color";
import { normalGlass, type Glass } from "../design/interfaceDesign";
import type { BackgroundId } from "../Backgrounds";
import type { BackgroundPreview } from "../dialogs";
import type { CustomColors, Profile, Scheme, ThemeValues } from "../types";

type Evening = Profile["settings"]["evening"];

/** Base colours of the classic motifs when a style brings none (Ember dark: the original values). */
export const defaultWallBase = ["#b1b8c5", "#293345", "#17202e", "#0b111c"];

/** Whether `hour` (0-23) lies inside the evening profile's hours; `from` after `to` wraps past midnight. */
export function inEvening(evening: Evening, hour: number): boolean {
  return !!evening?.enabled && (evening.from <= evening.to ? hour >= evening.from && hour < evening.to : hour >= evening.from || hour < evening.to);
}

/** The wallpaper's values: the look with a slider preview on top. The evening profile dims the wallpaper inside its
 * hours, but not while a slider is previewed. */
export function wallValues(look: ThemeValues, preview: BackgroundPreview, evening: Evening, hour: number): ThemeValues {
  const wall = { ...look, ...preview?.values };
  if (!preview && inEvening(evening, hour)) wall.backgroundBrightness = wall.backgroundBrightness * evening!.brightness;
  return wall;
}

/** The brightest larger part of every drawn background in the dark palette and the darkest one in the light palette, as greys
 * (0 to 255) at full brightness and without dimming; measured in the app on wide and tall windows. */
const extremes: Record<BackgroundId, [brightest: number, darkest: number]> = {
  dusk: [178, 53], peaks: [185, 160], dunes: [185, 160], mist: [153, 171], silk: [116, 183], arcs: [185, 160], facets: [148, 172], graphite: [69, 211], black: [0, 0],
  xmas: [210, 82], bearwood: [219, 80], cabin: [142, 142], grid: [165, 190], catnap: [241, 78], winter: [226, 107], sakura: [209, 135], ocean: [152, 131], space: [150, 125],
};
/** What a pane of the Glass design needs so the texts on it keep their contrast, whatever brightness, dimming and opacity the
 * person sets. In a dark theme `light`: how much of the light behind it a pane lets through, all of it where the background
 * is calm, less where it is bright or a picture nobody knows. The picture stays clear that way instead of milky. `dense` is
 * the fill for the same where nothing can dim, `solid` the one of a light theme, which cannot brighten dark parts. The fill
 * itself: design/material.css; surfaceContrast.test.ts checks that all fit together. `picture`: the brightest grey of a
 * picture shown over the wallpaper (overWallpaper); `extra`: the fill the person's glass strength adds or takes. */
export function paneNeeds(wall: ThemeValues, opacity: number, scheme: Scheme, picture = 0, extra = 0): { light: number; dense: number; solid: number } {
  const [brightest, darkest] = wall.backgroundMedia ? [255, 0] : extremes[wall.background] ?? [255, 0];
  const shown = (part: number) => Math.min(255, part * wall.backgroundBrightness) * (1 - wall.backgroundDim);
  // How much more fill it takes until the surface over what lies behind it is no worse a ground than `limit`.
  const more = (behind: number, limit: number, surface: number, fill: number) => Math.max(0, Math.ceil(((behind - limit) / (behind - surface) - fill) * 100) / 100);
  if (scheme === "light") {
    // Greys: 180 is the darkest ground for secondary text, 247 the surface; dimming goes towards the light ground (232).
    const behind = picture ? 0 : shown(darkest) + 232 * wall.backgroundDim;
    return { light: 1, dense: 0, solid: behind < 180 ? more(behind, 180, 247, .18 + .42 * opacity + extra) : 0 };
  }
  // 82 is the brightest ground for secondary text, 38 the surface of the brightest dark theme.
  const fill = .1 + .36 * opacity + extra, most = (82 - 38 * fill) / (1 - fill), behind = Math.max(picture, shown(brightest));
  return { light: behind > most ? Math.floor(most / behind * 100) / 100 : 1, dense: behind > 82 ? more(behind, 82, 38, fill) : 0, solid: 0 };
}

/** Pictures that lie over the wallpaper, as the brightest grey their styles let them have: a Standby's photos
 * (standby/standbyBackdrop.css) and the album cover there. (The media page has a ground of its own, media/MediaRoom.tsx: no part
 * of the wallpaper is seen, and it is never brighter than a calm motif.) */
export const overWallpaper = { photos: 224, cover: 153 };

const font = (name?: string) => name ? `"${name}", "Segoe UI Variable", "Segoe UI", sans-serif` : undefined;

/** CSS variables of the theme on the app element. */
export function themeVars({ accent, wall, wallBase, scheme, look, own, fontScale, textScale, layoutScale = 1, picture, glass = normalGlass }: {
  /** Accent after the readability adjustment for the scheme. */
  accent: string;
  wall: ThemeValues;
  wallBase: string[];
  scheme: Scheme;
  look: ThemeValues;
  /** The theme editor's own colours, only while switched on. */
  own: CustomColors | undefined;
  /** The person's font size. */
  fontScale: number;
  /** Growth with the window's pixel size (autoTextScale). */
  textScale: number;
  /** A device layout's text size against the default of its form (1 on the panel and for the default). */
  layoutScale?: number;
  /** A picture over the wallpaper (overWallpaper); 0 or missing: none. */
  picture?: number;
  /** The person's glass strength (design/interfaceDesign.ts). */
  glass?: Glass;
}): CSSProperties {
  const pane = paneNeeds(wall, look.transparency, scheme, picture, glass.fill);
  return {
    "--accent": accent,
    // Labels on the accent (badges) stay readable when a light theme darkens it (WCAG AA, color.ts).
    "--accent-ink": inkOnAccent(accent),
    "--wall-a": `color-mix(in srgb, ${accent} ${(wall.backgroundTint*100).toFixed(1)}%, ${wallBase[0]})`,
    "--wall-b": `color-mix(in srgb, ${accent} 28%, ${wallBase[1]})`,
    "--wall-c": `color-mix(in srgb, ${accent} 12%, ${wallBase[2]})`,
    "--wall-base": wallBase[3],
    // Dimming darkens dark themes and lightens light ones.
    "--wall-dim-color": scheme === "light" ? wallBase[3] : "#000",
    "--wall-brightness": wall.backgroundBrightness,
    "--wall-dim": wall.backgroundDim,
    "--wall-blur": `${wall.backgroundBlur ?? 0}px`,
    // Blurred pictures get soft, see-through edges; a slight zoom keeps them outside the screen.
    "--wall-zoom": (wall.backgroundBlur ?? 0) > 0 ? 1.08 : 1,
    // 1.06: all text a touch larger than before 0.19.1 (feedback from small panels); the user's size multiplies on top.
    "--font-scale": Math.round(fontScale * textScale * 1.06 * 1000) / 1000,
    // Only what the person chose. Text sized by its card grows with the window already, so it multiplies with this one
    // (design/cardText.css); never past the largest step of the setting.
    "--text-user": Math.round(Math.min(1.4, fontScale * layoutScale) * 1000) / 1000,
    "--card-radius": `${look.radius}px`,
    "--card-gap": `${look.gap}px`,
    "--glass-opacity": look.transparency,
    // The panes of the Glass design (design/material.css): what they dim, the fill in its place where they cannot, and what
    // a light theme adds to the fill.
    ...(pane.light < 1 ? { "--pane-light": `brightness(${pane.light})`, "--pane-dense": pane.dense } : {}),
    "--pane-solid": pane.solid,
    ...(glass === normalGlass ? {} : { "--pane-frost": glass.fill, "--glass-blur": `${glass.blur}px` }),
    "--font-family": font(look.fontFamily),
    "--clock-font": font(look.clockFont),
    ...(own?.card ? { "--user-card": own.card } : {}),
    ...(own?.window ? { "--user-window": own.window } : {}),
    ...(own?.particles ? { "--user-particles": own.particles } : {}),
  } as CSSProperties;
}

/** Puts the style's palette (`--tc-…`) on the document root, so every layer follows the theme (dialogs, banners, the
 * boot screen). Variables of an earlier style are removed first. The theme editor's own tint and colour strength
 * replace the theme's while they are set. */
export function applyRootTheme(root: HTMLElement, palette: Record<string, string>, scheme: Scheme, hue?: number, chroma?: number) {
  for (const name of [...root.style].filter((n) => n.startsWith("--tc-"))) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(palette)) root.style.setProperty(name, value);
  if (hue !== undefined) root.style.setProperty("--tc-nh", String(hue));
  if (chroma !== undefined) root.style.setProperty("--tc-nc", String(chroma));
  root.style.colorScheme = scheme;
  root.dataset.scheme = scheme;
}
