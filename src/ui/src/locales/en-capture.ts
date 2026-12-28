// English texts of the capture card (capture/). Loaded with it, not with the start (bundleBudget.ts): importing this module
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
  "Hat nicht geklappt": "That didn't work",
  "Bild ist schwarz": "Picture is black", "Nur Schwarz": "All black",
  "Geht hier nicht": "Not possible here", "Nicht hier": "Not here", "Nein": "No",
  "Letzte Aufnahmen": "Recent captures", "Aufnahmen": "Captures",
  "Noch nichts aufgenommen": "Nothing captured yet", "Noch nichts": "Nothing yet",
  "Alle zeigen: {count} Tasten, {more} weitere": "Show all: {count} keys, {more} more",
  // ---- what a screen reader hears (captureSpoken.ts) ----
  "Screenshot aufnehmen": "Take a screenshot",
  "Screenshot vom linken Bildschirm": "Screenshot of the left screen", "Screenshot vom mittleren Bildschirm": "Screenshot of the middle screen",
  "Screenshot vom rechten Bildschirm": "Screenshot of the right screen", "Screenshot vom oberen Bildschirm": "Screenshot of the top screen",
  "Screenshot vom unteren Bildschirm": "Screenshot of the bottom screen", "Screenshot von Bildschirm {n}": "Screenshot of screen {n}",
  "Screenshot von EmberDeck": "Screenshot of EmberDeck",
  "Screenshot gespeichert und kopiert": "Screenshot saved and copied", "Screenshot gespeichert, nicht kopiert": "Screenshot saved, not copied",
  "Screenshot gespeichert": "Screenshot saved", "Screenshot gespeichert, das Bild ist schwarz": "Screenshot saved, the picture is black",
  "Der Screenshot hat nicht geklappt": "The screenshot didn't work", "Der Screenshot ist noch nicht gespeichert": "The screenshot is not saved yet",
  "Letzte Aufnahme ansehen: {what}": "Look at the last capture: {what}", "Aufnahme ansehen: {what}": "Look at the capture: {what}", "Aufnahme zeigen: {what}": "Show the capture: {what}",
  // ---- what one does with a capture (CaptureParts.tsx, CaptureView.tsx) ----
  "Kopieren": "Copy", "Kopiert": "Copied", "Im Ordner zeigen": "Show in folder", "Im Ordner": "In folder",
  "verlässt das Spiel": "leaves the game",
  "Aufnahme gelöscht.": "Capture deleted.", "Für diese Aufnahme gibt es keinen Papierkorb. Sie ist noch da.": "There is no recycle bin for this capture. It is still there.",
  "Hier gibt es keinen Papierkorb. Endgültig löschen?": "There is no recycle bin here. Delete for good?", "Behalten": "Keep",
  "Ordner nicht erreichbar": "Folder not available",
  "Das Bild ist schwarz. Geschützte Inhalte lassen sich nicht aufnehmen.": "The picture is black. Protected content cannot be captured.",
  "Neuere Aufnahme": "Newer capture", "Ältere Aufnahme": "Older capture",
  // ---- the quiet layers (CaptureLayers.tsx) ----
  "Nicht über Remotedesktop.": "Not over Remote Desktop.", "Direkt am PC geht es wieder.": "It works again at the PC itself.",
  "Testkopie.": "Test copy.", "Diese Kopie nimmt nichts auf.": "This copy captures nothing.",
  "Noch nicht gespeichert": "Not saved yet", "Dein Bild ist noch da, {n} Minuten lang.": "Your picture is still here for {n} minutes.", "Dein Bild ist noch da, eine Minute lang.": "Your picture is still here for one minute.",
  "Das Laufwerk ist voll.": "The drive is full.", "Der Ordner ist nicht erreichbar.": "The folder is not available.",
  "Windows lässt EmberDeck in diesen Ordner nicht speichern.": "Windows does not let EmberDeck save in this folder.", "Das Speichern hat nicht geklappt.": "Saving did not work.",
  "Es hat wieder nicht geklappt.": "It did not work again.", "Nochmal": "Try again", "Anderer Ordner": "Another folder",
  "Welcher Bildschirm?": "Which screen?", "Der gewählte Bildschirm ist nicht angeschlossen.": "The chosen screen is not connected.", "Diese Karte kommt von einem anderen PC.": "This card comes from another PC.",
  // ---- the card's own settings (CaptureCardSettings.tsx) ----
  "Screenshot von": "Screenshot of", "Jede Auswahl wird eine eigene Taste, höchstens sechs.": "Every choice becomes a key of its own, six at most.",
  "Höchstens sechs Tasten. Nimm erst eine weg.": "Six keys at most. Remove one first.", "Eine Taste braucht die Karte.": "The card needs one key.",
  "Ein Bildschirm, der nicht angeschlossen ist": "A screen that is not connected", "Ordner und Tasten einstellen": "Set folder and keys",
  // ---- the section "Aufnahme" of the settings (CaptureSettings.tsx, CaptureHotkey.tsx) ----
  "Danach mit Strg + V einfügen.": "Then paste with Ctrl + V.", "Screenshots": "Screenshots",
  "Dieser Ordner ist gerade nicht erreichbar.": "This folder is not available right now.", "Dieser Ordner wird mit OneDrive abgeglichen.": "This folder syncs with OneDrive.",
  "Screenshots sind PNG-Dateien in voller Größe. Ein anderer Ordner verschiebt keine vorhandenen.": "Screenshots are PNG files in full size. Another folder moves no existing ones.",
  "Nimmt den Bildschirm auf, an dem du gerade arbeitest, auch im Spiel.": "Captures the screen you are working on, in a game too.",
  "Vorschlag: {combo}": "Suggestion: {combo}", "{combo} nutzt EmberDeck schon für „{name}“.": "EmberDeck already uses {combo} for “{name}”.",
};

for (const [german, english] of Object.entries(enCapture)) if (!(german in en)) en[german] = english;
