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
  "Tippen bricht ab": "Tap to cancel", "Stopp": "Stop", "Ende": "End", "Bereich oder Fenster am PC auswählen": "Choose an area or a window on the PC",
  "Letzte Minute": "Last minute", "Letzte {length}": "Last {length}", "{length} gespeichert": "{length} saved",
  "Bereit · {place}": "Ready · {place}", "Aus · Einschalten": "Off · Switch on", "Aus nach Absturz": "Off after a crash", "Erst {n} s": "Only {n} s yet",
  "Wartet auf ein Spiel": "Waiting for a game", "Wartet auf Spiel": "Waiting for game", "Kein Spiel": "No game", "Ruht": "Waits",
  "Pause im Akkubetrieb": "Paused on battery", "Akkubetrieb": "On battery", "Kein Bild vom Spiel": "No picture from the game",
  "Videochip belegt": "Video chip busy", "Belegt@capture": "Busy",
  "Letzte Aufnahmen": "Recent captures", "Aufnahmen": "Captures",
  "Noch nichts aufgenommen": "Nothing captured yet", "Noch nichts": "Nothing yet",
  // ---- on a phone or tablet (deviceKeys.ts, DeviceCapture.tsx) ----
  "Am PC einschalten": "Switch on at the PC", "PC ist gesperrt": "PC is locked", "Gesperrt": "Locked", "Am PC gespeichert": "Saved on the PC", "Später wieder": "Again later", "Später": "Later",
  "Clips schaltest du am PC ein.": "Clips are switched on at the PC.", "Dieser Bildschirm ist am PC nicht angeschlossen.": "This screen is not connected to the PC.",
  "Die letzten Sekunden werden gerade nicht bereitgehalten.": "The last seconds are not being kept right now.", "Nicht gespeichert. Am PC wartet noch eine Aufnahme.": "Not saved. A capture is still waiting at the PC.",
  "Der PC speichert noch.": "The PC is still saving.", "Dieses Gerät hat gerade sehr viel aufgenommen. Später geht es weiter.": "This device has just captured a lot. It can go on later.",
  "Einen Bereich oder ein Fenster wählst du mit der Maus am PC.": "You choose an area or a window with the mouse on the PC.",
  // ---- what a screen reader hears (captureSpoken.ts) ----
  "Screenshot aufnehmen": "Take a screenshot",
  "Screenshot vom linken Bildschirm": "Screenshot of the left screen", "Screenshot vom mittleren Bildschirm": "Screenshot of the middle screen",
  "Screenshot vom rechten Bildschirm": "Screenshot of the right screen", "Screenshot vom oberen Bildschirm": "Screenshot of the top screen",
  "Screenshot vom unteren Bildschirm": "Screenshot of the bottom screen", "Screenshot von Bildschirm {n}": "Screenshot of screen {n}",
  "Screenshot von EmberDeck": "Screenshot of EmberDeck",
  "Letzte Minute speichern": "Save the last minute", "Letzte {n} Minuten speichern": "Save the last {n} minutes", "Letzte {n} Sekunden speichern": "Save the last {n} seconds",
  // ---- why a key does nothing right now (captureWhy.ts) ----
  "Gerade läuft kein Spiel.": "No game is running.", "Sobald eins startet, geht es von selbst los.": "As soon as one starts, this begins by itself.", "Immer bereithalten": "Always keep ready",
  "Pause im Akkubetrieb.": "Paused on battery.", "Am Netzteil geht es von selbst weiter.": "It continues by itself on mains power.",
  "Der Bildschirm für Clips fehlt.": "The screen for clips is missing.", "Schließ ihn an, oder nimm in den Einstellungen einen anderen.": "Connect it, or choose another one in the settings.",
  "Das Spiel gibt kein Bild her.": "The game shares no picture.", "Stell es auf „Randloses Fenster“, dann klappt es meistens.": "Set it to “Borderless window”, that usually helps.",
  "Der Videochip ist belegt.": "The video chip is busy.", "Ein anderes Programm nutzt ihn gerade. EmberDeck versucht es weiter.": "Another program is using it. EmberDeck keeps trying.",
  "Clips sind aus.": "Clips are off.", "Beim letzten Einschalten ist EmberDeck abgestürzt.": "EmberDeck crashed the last time it switched them on.", "Nochmal versuchen": "Try again",
  "Clips laufen gerade nicht.": "Clips are not running.", "Es ist mehrmals abgebrochen.": "It stopped several times.",
  "Clips brauchen Windows 11.": "Clips need Windows 11.", "Screenshots gehen auch hier.": "Screenshots work here too.",
  "Kein passender Videochip.": "No suitable video chip.", "Clips würden diesen PC bremsen. Screenshots gehen.": "Clips would slow this PC down. Screenshots work.",
  "Windows fehlt ein Baustein.": "Windows is missing a part.", "Installier das „Media Feature Pack“ unter „Optionale Features“.": "Install the “Media Feature Pack” under “Optional features”.",
  "Nicht über Remotedesktop.": "Not over Remote Desktop.", "Direkt am PC geht es wieder.": "It works again at the PC itself.",
  "Testkopie.": "Test copy.", "Diese Kopie nimmt nichts auf.": "This copy captures nothing.",
};

for (const [german, english] of Object.entries(enCapture)) if (!(german in en)) en[german] = english;
