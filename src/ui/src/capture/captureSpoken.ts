// What a screen reader hears of the capture card: whole names, whatever wording fits the tile.
import { t } from "../i18n";
import "../locales/en-capture";
import { monitorName } from "../screens/monitorName";
import { AREA } from "./captureGrammar";
import type { CaptureKey } from "./captureKeys";

function whole({ key, screen, seconds }: CaptureKey): string {
  if (seconds) return seconds === 60 ? t("Letzte Minute speichern") : seconds > 60 && seconds % 60 === 0 ? t("Letzte {n} Minuten speichern", { n: seconds / 60 }) : t("Letzte {n} Sekunden speichern", { n: seconds });
  if (key === AREA) return t("Bereich oder Fenster am PC auswählen");
  return screen && screen.place !== "only" ? t("Screenshot von {name}", { name: monitorName(screen.number) }) : t("Screenshot aufnehmen");
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Whether a text says these words already, as whole words ("Bild" is no part of "Bildschirm"). A sign alone says nothing. */
const says = (text: string, words: string) => !plain(words).trim() || plain(text).includes(plain(words));

/** The name of a key: what it does, then its state in the longest wording. What stands on the tile (`name`, `line`) is always a
 * part of it, so voice control finds the key by the words on it (WCAG 2.5.3). */
export function spokenKey(key: CaptureKey, name: string, line: string, state?: string | null): string {
  const full = [whole(key), state].filter(Boolean).join(", ");
  return [says(full, name) ? "" : name, full, says(full, line) ? "" : line].filter(Boolean).join(", ");
}
