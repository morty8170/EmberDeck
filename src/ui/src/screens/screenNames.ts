// What a screen of the PC is called on a card: by where it stands, instead of a number nobody knows. The host decides the
// place (CaptureScreens.Places); every card that names a screen (HDR, capture) takes its words from here.
import { t, tIn } from "../i18n";
import "../locales/en-screens";

/** "only": the one screen besides EmberDeck's own. "number": four or more, or none beside another. "deck": EmberDeck is on it. */
export type ScreenPlace = "only" | "left" | "middle" | "right" | "top" | "bottom" | "number" | "deck";
/** `number`: as Windows counts. */
export interface ScreenAt { place: ScreenPlace; number: number }

/** The name and shorter wordings of it, the longest first. */
export function screenNames({ place, number }: ScreenAt): string[] {
  switch (place) {
    case "only": return [tIn("screen", "Hauptbildschirm"), tIn("screen", "Bildschirm")];
    case "left": return [t("Links")];
    case "middle": return [t("Mitte")];
    case "right": return [t("Rechts")];
    case "top": return [t("Oben")];
    case "bottom": return [t("Unten")];
    case "deck": return ["EmberDeck", "Deck"];
    default: return [t("Bildschirm {n}", { n: number }), t("Nr. {n}", { n: number })];
  }
}
export const screenName = (screen: ScreenAt) => screenNames(screen)[0];
/** The same in a sentence or a list, where "EmberDeck" alone would read as the program. */
export const screenInText = (screen: ScreenAt) => screen.place === "deck" ? t("EmberDeck-Bildschirm") : screenName(screen);
