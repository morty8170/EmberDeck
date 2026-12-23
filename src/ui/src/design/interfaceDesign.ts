import type { InterfaceDesign } from "../types";

export const particlePreviewEvent = "emberdeck:particle-preview";

// An unset preference renders Classic until the person explicitly picks a design.
export const interfaceDesign = (saved?: InterfaceDesign) => saved === "glass" ? "glass" : "classic";
