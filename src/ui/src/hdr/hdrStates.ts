// HDR of the PC's screens as the host tells it (HdrService, HdrScreens): the state key "hdr" on the PC, "display.list" with
// { hdr: true } on a phone or tablet, and the words the card says for each state.
import { t, tIn } from "../i18n";
import "../locales/en-hdr";
import type { ScreenAt } from "../screens/screenNames";

const words = ["on", "off", "unsupported", "blocked", "mirrored", "unknown"] as const;
export type HdrWord = (typeof words)[number];
/** `id`: as in `monitors` on the PC, a handle on a device. `reason`: only with "blocked"; "windows" is switched on, but held
 * back for now. `busy`: a switch runs, `state` is still the one before. `main`: Windows' main screen. `deck`: EmberDeck fills it. */
export interface HdrScreenState extends ScreenAt { id: string; state: HdrWord; reason?: "policy" | "windows"; busy?: boolean; main?: boolean; deck?: boolean }

/** A screen of the host's answer, or null. A word only a newer host knows is "unknown", never "off". */
export function hdrScreen(id: unknown, state: unknown, value: object): HdrScreenState | null {
  // (A device is told "panel": as in every other list of monitors it gets.)
  const { place, number, reason, busy, main, deck, panel } = value as Partial<Record<keyof HdrScreenState | "panel", unknown>>;
  if (typeof id !== "string" || typeof state !== "string") return null;
  return { id, state: (words as readonly string[]).includes(state) ? state as HdrWord : "unknown", place: (typeof place === "string" ? place : "number") as HdrScreenState["place"],
    number: typeof number === "number" ? number : 0, ...(reason === "policy" || reason === "windows" ? { reason } : {}), ...(busy === true ? { busy } : {}), ...(main === true ? { main } : {}), ...(deck === true || panel === true ? { deck: true } : {}) };
}

/** Switched on, but Windows does not show it for now. */
const held = ({ state, reason }: HdrScreenState) => state === "blocked" && reason === "windows";
/** A tap switches it. The others wait (blocked, mirrored, not readable) or cannot do HDR at all. */
export const switches = (screen: HdrScreenState) => screen.state === "on" || screen.state === "off" || held(screen);
export const isOn = (screen: HdrScreenState) => screen.state === "on" || held(screen);

/** The word below the name, the longest wording first. */
export function hdrWords(screen: HdrScreenState): string[] {
  if (screen.busy) return [t("Schaltet um …"), t("Moment …"), t("Moment")];
  switch (screen.state) {
    case "on": return [t("HDR an")];
    case "off": return [t("HDR aus")];
    case "unsupported": return [t("Kann kein HDR"), t("Kein HDR")];
    case "blocked": return held(screen) ? [t("Pausiert von Windows"), t("Pausiert")] : [t("Vom Administrator gesperrt"), tIn("hdr", "Gesperrt")];
    case "mirrored": return [t("Nicht bei doppeltem Bild"), t("Gespiegelt"), t("Doppelt")];
    default: return [t("Gerade nicht erkennbar"), t("Unklar")];
  }
}
/** What can stand below a name at the shortest: the card leaves room for all of it on every switch, so no state changes a size
 * and none is cut off. */
export const shortWords = () => [t("HDR aus"), t("HDR an"), t("Pausiert"), tIn("hdr", "Gesperrt"), t("Doppelt"), t("Unklar"), t("Moment")];

/** What is true of all of them, for the card that is one button: that one is being switched, how many are on where every one
 * says so, the word they share; otherwise null. Never "0 on" about screens nobody can read. */
export function wordsOfAll(screens: readonly HdrScreenState[]): string[] | null {
  const busy = screens.find((s) => s.busy);
  if (busy) return hdrWords(busy);
  if (screens.every(({ state }) => state === "on" || state === "off")) return [t("{n} von {count} an", { n: screens.filter(isOn).length, count: screens.length })];
  const words = hdrWords(screens[0]);
  return screens.every((s) => hdrWords(s)[0] === words[0]) ? words : null;
}

/** Why a screen that waits cannot be switched: the sentences of the host (HdrService.cs). */
export function whyNot({ state }: HdrScreenState): string {
  if (state === "blocked") return t("HDR ist auf diesem PC gesperrt.");
  if (state === "mirrored") return t("HDR geht nicht, solange zwei Bildschirme dasselbe Bild zeigen.");
  return t("Windows sagt gerade nicht, ob HDR an ist. Versuch es gleich noch einmal.");
}
