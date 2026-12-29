// Why a capture could not be saved, in a sentence. Only the PC says it: a phone or tablet just learns that one waits there.
import { t } from "../i18n";
import "../locales/en-capture-pc";
import type { CaptureError } from "./captureTypes";

const causes: Partial<Record<CaptureError, () => string>> = {
  full: () => t("Das Laufwerk ist voll."), gone: () => t("Der Ordner ist nicht erreichbar."), refused: () => t("Windows lässt EmberDeck in diesen Ordner nicht speichern."),
};
/** Why a picture could not be saved. */
export const unsavedCause = (error: CaptureError) => (causes[error] ?? (() => t("Das Speichern hat nicht geklappt.")))();
