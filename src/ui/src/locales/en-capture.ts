// English texts of the capture card's keys (capture/), on the PC and on a phone or tablet; what only the PC shows is in
// en-capture-pc.ts. Loaded with the card, not with the start (bundleBudget.ts): importing this module
// adds its texts to the catalog in en.ts (never replacing one there), so t() finds them from the card's first render.
import { en } from "./en";

export const enCapture: Record<string, string> = {
  // ---- the keys and their second line, the longest wording first (captureWords.ts) ----
  "Bild@capture": "Shot",
  "Ganzer Bildschirm": "Whole screen", "Vollbild@capture": "Full",
  "Gespeichert · Kopiert": "Saved · Copied",
  "Gespeichert, nicht kopiert": "Saved, not copied", "Nicht kopiert": "Not copied",
  "Bildschirm fehlt": "Screen missing", "Weg": "Gone",
  "Bildschirm neu wählen": "Choose the screen again", "Neu wählen": "Choose again",
  "Hat nicht geklappt": "That did not work",
  "Bild ist schwarz": "Picture is black", "Nur Schwarz": "All black",
  "Geht hier nicht": "Not possible here", "Nicht hier": "Not here", "Nein": "No",
  "Bereich": "Area", "oder ein Fenster": "or a window", "oder Fenster": "or window", "Im Spiel: ganzer Bildschirm": "In a game: whole screen",
  "Tippen bricht ab": "Tap to cancel", "Ende": "End", "Bereich oder Fenster am PC auswählen": "Choose an area or a window on the PC",
  "Letzte Minute": "Last minute", "Letzte {length}": "Last {length}", "{length} gespeichert": "{length} saved",
  "Hebt {length} auf": "Keeping {length}", "Hebt {length} auf · {place}": "Keeping {length} · {place}", "Aus · Einschalten": "Off · Switch on", "Aus nach Absturz": "Off after a crash", "Erst {n} s": "Only {n} s yet",
  "Wartet auf ein Spiel": "Waiting for a game", "Wartet auf Spiel": "Waiting for game", "Kein Spiel": "No game", "Ruht": "Waits",
  "Pause im Akkubetrieb": "Paused on battery", "Akkubetrieb": "On battery", "Kein Bild vom Spiel": "No picture from the game",
  "Grafikkarte belegt": "Graphics card busy", "Belegt@capture": "Busy",
  "Letzte Aufnahmen": "Recent captures", "Aufnahmen": "Captures",
  "Noch nichts aufgenommen": "Nothing captured yet", "Noch nichts": "Nothing yet",
  // ---- on a phone or tablet (deviceKeys.ts, DeviceCapture.tsx) ----
  "Am PC einschalten": "Switch on at the PC", "PC ist gesperrt": "PC is locked", "Gesperrt": "Locked", "Am PC gespeichert": "Saved on the PC", "Später wieder": "Again later", "Später": "Later",
  "Clips schaltest du am PC ein.": "Clips are switched on at the PC.", "Dieser Bildschirm ist am PC nicht angeschlossen.": "This screen is not connected to the PC.",
  "Die letzten Sekunden werden gerade nicht bereitgehalten.": "The last seconds are not being kept right now.", "Nicht gespeichert. Am PC wartet noch eine Aufnahme.": "Not saved. A capture is still waiting at the PC.",
  "Der PC speichert noch.": "The PC is still saving.", "Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.": "This device has just captured a lot. It can go on later.",
  "Am PC läuft gerade kein Spiel.": "No game is running on the PC.", "Das geht am PC gerade nicht. Warum, steht dort auf der Karte.": "The PC cannot do that right now. The card there says why.",
  "Einen Bereich oder ein Fenster wählst du mit der Maus am PC.": "You choose an area or a window with the mouse on the PC.",
  // ---- what a screen reader hears (captureSpoken.ts) ----
  "Screenshot aufnehmen": "Take a screenshot",
  "Screenshot vom linken Bildschirm": "Screenshot of the left screen", "Screenshot vom mittleren Bildschirm": "Screenshot of the middle screen",
  "Screenshot vom rechten Bildschirm": "Screenshot of the right screen", "Screenshot vom oberen Bildschirm": "Screenshot of the top screen",
  "Screenshot vom unteren Bildschirm": "Screenshot of the bottom screen", "Screenshot von Bildschirm {n}": "Screenshot of screen {n}",
  "Screenshot von EmberDeck": "Screenshot of EmberDeck",
  "Letzte Minute speichern": "Save the last minute", "Letzte {n} Minuten speichern": "Save the last {n} minutes", "Letzte {n} Sekunden speichern": "Save the last {n} seconds",
};

for (const [german, english] of Object.entries(enCapture)) if (!(german in en)) en[german] = english;
