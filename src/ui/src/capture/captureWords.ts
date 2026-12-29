// The words of the capture card, each with shorter wordings, the longest first: a tile shows the longest that fits, and the
// last one fits a line of 32 px ("" says nothing where that is no loss). `tIn("capture", …)`: words that mean something else in
// the rest of the app.
import { t, tIn } from "../i18n";
import "../locales/en-capture";

/** "1:30". */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
/** "30 s", "1 Min", "1:30 Min": the length of a clip as it stands on keys and pictures. */
export function lengthText(seconds: number): string {
  const n = Math.round(seconds);
  return n < 60 ? `${n} s` : t("{n} Min", { n: n % 60 ? clock(n) : n / 60 });
}

export const captureWords = {
  // ---- what a key is ----
  shot: () => [t("Screenshot"), tIn("capture", "Bild")],
  whole: () => [t("Ganzer Bildschirm"), tIn("capture", "Vollbild"), ""],
  clip: (seconds: number) => [seconds === 60 ? t("Letzte Minute") : t("Letzte {length}", { length: lengthText(seconds) }), lengthText(seconds), ...(seconds > 60 && seconds % 60 ? [clock(seconds)] : [])],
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
  // That something is being kept, not only that a tap would work.
  ready: (length: string, place?: string | null) => [...(place ? [t("Hebt {length} auf · {place}", { length, place })] : []), t("Hebt {length} auf", { length }), t("Bereit"), t("An")],
  off: () => [t("Aus · Einschalten"), t("Einschalten"), t("Aus")],
  crashed: () => [t("Aus nach Absturz"), t("Aus")],
  starting: () => [t("Startet …"), "…"],
  filling: (seconds: number) => [t("Erst {n} s", { n: seconds }), `${seconds} s`],
  waiting: () => [t("Wartet auf ein Spiel"), t("Wartet auf Spiel"), t("Kein Spiel"), t("Ruht")],
  battery: () => [t("Pause im Akkubetrieb"), t("Akkubetrieb"), t("Pause"), "…"],
  pause: () => [t("Pause"), "…"],
  noPicture: () => [t("Kein Bild vom Spiel"), t("Kein Bild"), t("Fehler"), "!"],
  busy: () => [t("Grafikkarte belegt"), tIn("capture", "Belegt"), t("Pause"), "…"],
  wait: () => [t("Einen Moment …"), "…"],
  // ---- on a phone or tablet ----
  onPc: (monitor?: string[]) => monitor ? [t("{name} am PC", { name: monitor[0] }), ...monitor] : [t("Am PC"), "PC"],
  deviceOff: () => [t("Am PC einschalten"), t("Aus")],
  deviceLocked: () => [t("PC ist gesperrt"), t("Gesperrt"), t("Pause"), "…"],
  savedPc: () => [t("Am PC gespeichert"), t("Gespeichert"), t("Fertig"), ""],
  later: () => [t("Später wieder"), t("Später"), t("Pause"), "…"],
  // ---- the place of the last picture ----
  older: () => [t("Letzte Aufnahmen"), t("Aufnahmen")],
  nothing: () => [t("Noch nichts aufgenommen"), t("Noch nichts")],
} satisfies Record<string, (...known: never[]) => string[]>;
