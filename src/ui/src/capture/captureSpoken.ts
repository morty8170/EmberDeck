// What a screen reader hears of the capture card: whole names, whatever wording fits the tile.
import { t } from "../i18n";
import "../locales/en-capture";
import { AREA } from "./captureGrammar";
import type { CaptureKey } from "./captureKeys";
import type { CaptureScreen, CaptureState } from "./captureTypes";

/** "30 Sekunden", "eine Minute", "2 Minuten". */
export const spokenLength = (seconds: number) => seconds === 60 ? t("eine Minute") : seconds > 60 && seconds % 60 === 0 ? t("{n} Minuten", { n: seconds / 60 }) : t("{n} Sekunden", { n: Math.round(seconds) });

function whole({ key, screen, seconds }: CaptureKey, all: readonly CaptureKey[], screens: readonly CaptureScreen[]): string {
  if (seconds) return seconds === 60 ? t("Letzte Minute speichern") : seconds > 60 ? t("Letzte {n} Minuten speichern", { n: seconds / 60 }) : t("Letzte {n} Sekunden speichern", { n: seconds });
  if (key === AREA) return t("Bereich oder Fenster am PC auswählen");
  const several = all.filter((one) => !one.seconds && one.key !== AREA).length > 1 || screens.filter(({ place }) => place !== "deck").length > 1;
  switch (screen?.place) {
    case "deck": return t("Screenshot von EmberDeck");
    case "left": return t("Screenshot vom linken Bildschirm");
    case "middle": return t("Screenshot vom mittleren Bildschirm");
    case "right": return t("Screenshot vom rechten Bildschirm");
    case "top": return t("Screenshot vom oberen Bildschirm");
    case "bottom": return t("Screenshot vom unteren Bildschirm");
    case "number": if (several) return t("Screenshot von Bildschirm {n}", { n: screen.number });
  }
  return t("Screenshot aufnehmen");
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Whether a text says these words already, as whole words ("Bild" is no part of "Bildschirm"). A sign alone says nothing. */
const says = (text: string, words: string) => !plain(words).trim() || plain(text).includes(plain(words));

/** The name of a key: what it does, then its state in the longest wording. What stands on the tile (`name`, `line`) is always a
 * part of it, so voice control finds the key by the words on it (WCAG 2.5.3). */
export function spokenKey(key: CaptureKey, all: readonly CaptureKey[], screens: readonly CaptureScreen[], name: string, line: string, state?: string | null): string {
  const full = [whole(key, all, screens), state].filter(Boolean).join(", ");
  return [says(full, name) ? "" : name, full, says(full, line) ? "" : line].filter(Boolean).join(", ");
}

/** How the last capture ended, said once ("" while there is nothing to say). */
export function said({ result, last, waiting }: CaptureState): string {
  if (result?.key.startsWith("clip:")) {
    if (result.error === "notReady") return t("Einen Moment …");
    if (result.error) return waiting ? t("Der Clip ist noch nicht gespeichert") : t("Der Clip hat nicht geklappt");
    return last?.id === result.id && last?.black ? t("Clip gespeichert, das Bild ist schwarz") : t("Clip gespeichert, {length}", { length: spokenLength(result.seconds ?? 0) });
  }
  if (result?.id) return last?.id === result.id && last.black ? t("Screenshot gespeichert, das Bild ist schwarz") : result.copied ? t("Screenshot gespeichert und kopiert")
    : result.copied === false ? t("Screenshot gespeichert, nicht kopiert") : t("Screenshot gespeichert");
  return !result?.error ? "" : waiting ? t("Der Screenshot ist noch nicht gespeichert") : t("Der Screenshot hat nicht geklappt");
}
