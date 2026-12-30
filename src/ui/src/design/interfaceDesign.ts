import type { GlassStrength, InterfaceDesign } from "../types";

export const particlePreviewEvent = "emberdeck:particle-preview";

// An unset preference renders Classic until the person explicitly picks a design.
export const interfaceDesign = (saved?: InterfaceDesign) => saved === "glass" ? "glass" : "classic";

/** What the person's glass strength changes: the share of fill a pane gets on top (less for clear glass) and its blur in px.
 * The texts stay readable at every one: paneNeeds (shell/theme.ts) reckons with the fill, surfaceContrast.test.ts checks it. */
export interface Glass { fill: number; blur: number }
export const normalGlass: Glass = { fill: 0, blur: 3 };
export const glassStrengths: Record<GlassStrength, Glass> = { clear: { fill: -.12, blur: .75 }, frosted: { fill: .1, blur: 9 }, dense: { fill: .3, blur: 15 } };
export const glassOf = (saved?: GlassStrength): Glass => saved && Object.hasOwn(glassStrengths, saved) ? glassStrengths[saved] : normalGlass;
