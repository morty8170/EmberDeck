// The words of the capture card, each with shorter wordings, the longest first: a tile shows the longest that fits, and the
// last one fits a line of 32 px ("" says nothing where that is no loss). `tIn("capture", …)`: words that mean something else in
// the rest of the app.
import { t, tIn } from "../i18n";
import "../locales/en-capture";
import type { CaptureError } from "./captureTypes";

export const captureWords = {
  // ---- what a key is ----
  shot: () => [t("Screenshot"), tIn("capture", "Bild")],
  whole: () => [t("Ganzer Bildschirm"), tIn("capture", "Vollbild"), ""],
  // ---- how it stands ----
  saving: () => [t("Speichert …"), "…"],
  savedCopied: () => [t("Gespeichert · Kopiert"), t("Gespeichert"), t("Fertig"), ""],
  savedNotCopied: () => [t("Gespeichert, nicht kopiert"), t("Nicht kopiert"), t("Fertig"), ""],
  saved: () => [t("Gespeichert"), t("Fertig"), ""],
  black: () => [t("Bild ist schwarz"), t("Nur Schwarz"), t("Fehler"), "!"],
  noScreen: () => [t("Bildschirm fehlt"), t("Fehlt"), t("Weg")],
  unknownScreen: () => [t("Bildschirm neu wählen"), t("Neu wählen"), t("Fehlt"), t("Weg")],
  unsaved: () => [t("Nicht gespeichert"), t("Fehler"), "!"],
  failed: () => [t("Hat nicht geklappt"), t("Fehler"), "!"],
  impossible: () => [t("Geht hier nicht"), t("Nicht hier"), t("Nein")],
  // ---- the place of the last picture ----
  older: () => [t("Letzte Aufnahmen"), t("Aufnahmen")],
  nothing: () => [t("Noch nichts aufgenommen"), t("Noch nichts")],
} satisfies Record<string, () => string[]>;

const causes: Partial<Record<CaptureError, () => string>> = {
  full: () => t("Das Laufwerk ist voll."), gone: () => t("Der Ordner ist nicht erreichbar."), refused: () => t("Windows lässt EmberDeck in diesen Ordner nicht speichern."),
};
/** Why a picture could not be saved. */
export const unsavedCause = (error: CaptureError) => (causes[error] ?? (() => t("Das Speichern hat nicht geklappt.")))();
