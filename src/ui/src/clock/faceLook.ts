// A face's colour, font and glow as attributes and CSS variables on its root (clock.css and designs.css read them):
// data-color "accent" | "own" (missing = the theme's ink), --cf-own, --clock-font (an own font over the theme's clock
// font), data-glow.
import type { CSSProperties } from "react";
import type { ClockOptions } from "./clockConfig";

export function faceLook(o: Pick<ClockOptions, "color" | "ownColor" | "font" | "glow">): { attrs: Record<string, string | undefined>; style?: CSSProperties } {
  const vars: Record<string, string> = {};
  if (o.color === "own" && o.ownColor) vars["--cf-own"] = o.ownColor;
  if (o.font) vars["--clock-font"] = `"${o.font}"`;
  // "own" without a colour yet draws like the theme.
  const color = o.color === "accent" || (o.color === "own" && o.ownColor) ? o.color : undefined;
  return { attrs: { "data-color": color, "data-glow": o.glow ? "" : undefined }, style: Object.keys(vars).length ? vars as CSSProperties : undefined };
}
