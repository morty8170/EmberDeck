// The app's look as values: what the wallpaper shows, the CSS variables on the app element and the palette on the
// document root. Pure functions; useThemeVars.ts puts them together for App.
import type { CSSProperties } from "react";
import { inkOnAccent } from "../color";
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

const font = (name?: string) => name ? `"${name}", "Segoe UI Variable", "Segoe UI", sans-serif` : undefined;

/** CSS variables of the theme on the app element. */
export function themeVars({ accent, wall, wallBase, scheme, look, own, fontScale, textScale }: {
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
}): CSSProperties {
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
    "--card-radius": `${look.radius}px`,
    "--card-gap": `${look.gap}px`,
    "--glass-opacity": look.transparency,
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
