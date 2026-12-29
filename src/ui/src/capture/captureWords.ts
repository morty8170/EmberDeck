// The words of the capture card, each with shorter wordings, the longest first: a tile shows the longest that fits, and the
// last one fits a line of 32 px ("" says nothing where that is no loss). `tIn("capture", …)`: words that mean something else in
// the rest of the app.
import { t, tIn } from "../i18n";
import "../locales/en-capture";
import type { CaptureError } from "./captureTypes";

/** "30 s", "1 Min": the length of a clip as it stands on keys and pictures. */
export const lengthText = (seconds: number) => seconds >= 60 && seconds % 60 === 0 ? t("{n} Min", { n: seconds / 60 }) : `${Math.round(seconds)} s`;

export const captureWords = {
  // ---- what a key is ----
  shot: () => [t("Screenshot"), tIn("capture", "Bild")],
  whole: () => [t("Ganzer Bildschirm"), tIn("capture", "Vollbild"), ""],
  clip: (seconds: number) => seconds === 60 ? [t("Letzte Minute"), lengthText(60)] : [t("Letzte {length}", { length: lengthText(seconds) }), lengthText(seconds)],
  area: () => [t("Bereich")],
  orWindow: () => [t("oder ein Fenster"), t("oder Fenster"), ""],
  // ---- how it stands ----
  game: () => [t("Im Spiel: ganzer Bildschirm"), t("Ganzer Bildschirm"), tIn("capture", "Vollbild"), ""],
  choosing: () => [t("Tippen bricht ab"), t("Abbrechen"), t("Stopp"), t("Ende")],
  saving: () => [t("Speichert …"), "…"],
  savedCopied: () => [t("Gespeichert · Kopiert"), t("Gespeichert"), t("Fertig"), ""],
  savedNotCopied: () => [t("Gespeichert, nicht kopiert"), t("Nicht kopiert"), t("Fertig"), ""],
  saved: () => [t("Gespeichert"), t("Fertig"), ""],
  savedClip: (length: string) => [t("{length} gespeichert", { length }), t("Gespeichert"), t("Fertig"), ""],
  black: () => [t("Bild ist schwarz"), t("Nur Schwarz"), t("Fehler"), "!"],
  noScreen: () => [t("Bildschirm fehlt"), t("Fehlt"), t("Weg")],
  unknownScreen: () => [t("Bildschirm neu wählen"), t("Neu wählen"), t("Fehlt"), t("Weg")],
  unsaved: () => [t("Nicht gespeichert"), t("Fehler"), "!"],
  failed: () => [t("Hat nicht geklappt"), t("Fehler"), "!"],
  impossible: () => [t("Geht hier nicht"), t("Nicht hier"), t("Nein")],
  // ---- the last seconds ----
  ready: () => [t("Bereit"), t("An")],
  readyAt: (place: string) => [t("Bereit · {place}", { place }), t("Bereit"), t("An")],
  off: () => [t("Aus · Einschalten"), t("Einschalten"), t("Aus")],
  crashed: () => [t("Aus nach Absturz"), t("Aus")],
  starting: () => [t("Startet …"), "…"],
  filling: (seconds: number) => [t("Erst {n} s", { n: seconds }), `${seconds} s`],
  waiting: () => [t("Wartet auf ein Spiel"), t("Wartet auf Spiel"), t("Kein Spiel"), t("Ruht")],
  battery: () => [t("Pause im Akkubetrieb"), t("Akkubetrieb"), t("Pause"), "…"],
  pause: () => [t("Pause"), "…"],
  noPicture: () => [t("Kein Bild vom Spiel"), t("Kein Bild"), t("Fehler"), "!"],
  busy: () => [t("Videochip belegt"), tIn("capture", "Belegt"), t("Pause"), "…"],
  wait: () => [t("Einen Moment …"), "…"],
  // ---- the place of the last picture ----
  older: () => [t("Letzte Aufnahmen"), t("Aufnahmen")],
  nothing: () => [t("Noch nichts aufgenommen"), t("Noch nichts")],
} satisfies Record<string, (...known: never[]) => string[]>;

const causes: Partial<Record<CaptureError, () => string>> = {
  full: () => t("Das Laufwerk ist voll."), gone: () => t("Der Ordner ist nicht erreichbar."), refused: () => t("Windows lässt EmberDeck in diesen Ordner nicht speichern."),
};
/** Why a picture could not be saved. */
export const unsavedCause = (error: CaptureError) => (causes[error] ?? (() => t("Das Speichern hat nicht geklappt.")))();
