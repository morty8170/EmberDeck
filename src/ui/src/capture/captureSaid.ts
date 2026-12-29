// How the last capture ended, as a screen reader hears it on the PC.
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { CaptureState } from "./captureTypes";

/** "30 Sekunden", "eine Minute", "2 Minuten". */
export const spokenLength = (seconds: number) => seconds === 60 ? t("eine Minute") : seconds > 60 && seconds % 60 === 0 ? t("{n} Minuten", { n: seconds / 60 }) : t("{n} Sekunden", { n: Math.round(seconds) });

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
