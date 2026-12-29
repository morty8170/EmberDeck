// The screens of the PC on a card (HDR, capture): each is called by Windows' number (monitorName.ts). That one is Windows' main screen, or that
// EmberDeck fills it, is said beside the name where there is room, never instead of it; where it stands is only for the drawings.
import { t } from "../i18n";
import "../locales/en-screens";
import { monitorName } from "./monitorName";

/** Where it stands, seen from the others. "only": there is no other one. "number": four or more, or none beside another. */
export type ScreenPlace = "only" | "left" | "middle" | "right" | "top" | "bottom" | "number";
export interface ScreenAt { place: ScreenPlace; number: number }

/** The name and a shorter wording of it, the longest first. A screen without another one needs no number. */
export const screenNames = ({ place, number }: ScreenAt): string[] => place === "only" || !number ? [monitorName()] : [monitorName(number), t("Nr. {n}", { n: number })];
export const screenName = (screen: ScreenAt) => screenNames(screen)[0];
/** What else is true of it: `main`, Windows' main screen; `deck`, EmberDeck fills it. Of a screen without another one nothing has to be said. */
export const screenMarks = ({ place }: ScreenAt, main?: boolean, deck?: boolean): string[] => place === "only" ? [] : [main ? t("Hauptmonitor") : "", deck ? "EmberDeck" : ""].filter(Boolean);
