// A spoken name for a colour swatch ("Orange", "Türkis"), so screen readers do not read hex codes like "#ffb47a".
// The name is German (translated with t() where it is shown). The quick accent colours of a widget have their own
// names; any other colour is named by its hue, very pale or dark colours are grey.
import { parseHex } from "./color";
import { msg, t } from "./i18n";

const hues: [number, string][] = [
  [15, msg("Rot")], [45, msg("Orange")], [70, msg("Gelb")], [160, msg("Grün")], [195, msg("Türkis")],
  [250, msg("Blau")], [290, msg("Violett")], [330, msg("Magenta")], [350, msg("Rosa")], [360, msg("Rot")],
];

/** Quick accent colours of a single widget, each with its own name (a hex code is no name). */
const named: Record<string, string> = {
  "#ffb47a": msg("Orange"), "#76d1ca": msg("Türkis"), "#7fbcff": msg("Hellblau"), "#c5a5ff": msg("Lavendel"),
  "#f2a3c2": msg("Rosa"), "#b5d77b": msg("Hellgrün"), "#ff9c87": msg("Koralle"), "#ff5fd2": msg("Magenta"),
};
export const widgetAccents = Object.keys(named);

/** Name of a colour in the interface language; "Farbe" when it cannot be read. */
export function colorName(hex: string): string {
  const own = named[hex.toLowerCase()];
  if (own) return t(own);
  const c = parseHex(hex);
  if (!c) return t("Farbe");
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (d < .08) return t(l > .85 ? msg("Weiß") : l < .15 ? msg("Schwarz") : msg("Grau"));
  const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return t(hues.find(([end]) => h < end)?.[1] ?? "Rot");
}
