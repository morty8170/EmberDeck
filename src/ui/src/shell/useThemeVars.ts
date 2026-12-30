import { useInsertionEffect, useLayoutEffect } from "react";
import { glassOf, interfaceDesign } from "../design/interfaceDesign";
import { publishGlassLook } from "../glass";
import { readableAccent } from "../color";
import { useSnapshot } from "../DeckContext";
import type { BackgroundPreview } from "../dialogs";
import { paletteVars, resolveDecor } from "../themePacks";
import { appearanceFor } from "../themes";
import type { Mode, Profile } from "../types";
import { useImageColor } from "../Wallpaper";
import { applyRootTheme, defaultWallBase, themeVars, wallValues } from "./theme";

/** The look of the dashboard for `mode`: the view's own theme if it has one, otherwise the normal settings; slider
 * previews apply on top, the evening profile dims the wallpaper inside its hours. Puts the palette on the document
 * root before paint and returns what App needs to draw: the style (`decor`), the scheme, the wallpaper values and the
 * CSS variables for the app element. Reads only the artwork for the automatic accent from the live data. `forceDark`
 * takes the style's dark palette whatever the person chose (a Standby on black or photos: light text on a dark ground).
 * `layoutScale` is a device layout's text size against its form's default, `picture` one that lies over the wallpaper. */
export function useThemeVars(settings: Profile["settings"], mode: Mode, preview: BackgroundPreview, hour: number, textScale: number, forceDark = false, layoutScale = 1, picture = 0) {
  const look = appearanceFor(settings, mode);
  const wall = wallValues(look, preview, settings.evening, hour);
  // Automatic accent: the album cover while music plays, otherwise the running game's artwork.
  const accentArt = useSnapshot((s) => (s.media?.available && s.media.playing ? s.media.cover : null) ?? s.game?.artwork ?? null);
  const dynamicColor = useImageColor(settings.autoAccent ? accentArt : null);
  // The style: palette (light/dark), scene, mascot, particles and feedback, with the person's adjustments.
  const decor = resolveDecor(look.style, forceDark ? { ...look.decor, scheme: "dark" } : look.decor);
  const scheme = decor.scheme;
  const palette = decor.pack.palettes[scheme];
  // A light theme needs a darker accent, a dark one a brighter accent; an own choice is adjusted, not replaced.
  const accent = readableAccent(dynamicColor ?? look.accent, scheme);
  // Classic motifs mix the accent into the style's base colours.
  const wallBase = palette?.wall ?? defaultWallBase;
  const paletteKey = JSON.stringify(paletteVars(decor.pack, scheme));
  const colors = settings.colors;
  const own = colors?.enabled ? colors : undefined;
  const hue = own?.hue, chroma = own?.chroma;
  // On the root element, so every layer (dialogs, banners, the boot screen) follows the theme. As insertion effects: they
  // run before the layout effects of every part drawn in the same step, so the first measurements (the menu bar's names,
  // the cards' fit) and the first picture already have the chosen design and palette.
  useInsertionEffect(() => {
    applyRootTheme(document.documentElement, JSON.parse(paletteKey) as Record<string, string>, scheme, hue, chroma);
  }, [paletteKey, scheme, hue, chroma]);
  const design = interfaceDesign(settings.interfaceDesign);
  useInsertionEffect(() => {
    document.documentElement.dataset.ultra = design;
  }, [design]);
  // For Safari, whose blur cannot come from a variable (remote/remote.css).
  const strength = settings.glassStrength;
  useInsertionEffect(() => {
    const root = document.documentElement;
    if (strength) root.dataset.glass = strength; else delete root.dataset.glass;
  }, [strength]);
  // Glass edges follow the shape of the view shown (a view can have its own theme, GlassSurface.tsx).
  const glassKey = `${decor.pack.id}|${look.cardStyle ?? "glass"}|${look.radius}`;
  useLayoutEffect(() => { publishGlassLook(glassKey); }, [glassKey]);
  const vars = themeVars({ accent, wall, wallBase, scheme, look, own, fontScale: settings.fontScale, textScale, layoutScale, picture, glass: glassOf(settings.glassStrength) });
  return { look, wall, decor, scheme, own, vars };
}
