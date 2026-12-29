// English texts of the capture card that only the PC shows (capture/): its last pictures, layers, view and settings. A phone or tablet
// loads en-capture.ts alone. Loaded with them, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog
// in en.ts (never replacing one there).
import { en } from "./en";

export const enCapturePc: Record<string, string> = {
  // ---- the keys and the place of the last picture (KeyTile.tsx, captureWords.ts, CaptureParts.tsx) ----
  "Alle zeigen: {count} Tasten, {more} weitere": "Show all: {count} keys, {more} more",
  "Letzte Aufnahme ansehen: {what}": "Look at the last capture: {what}", "Aufnahme ansehen: {what}": "Look at the capture: {what}", "Aufnahme zeigen: {what}": "Show the capture: {what}",
  "Die letzten Sekunden werden bereitgehalten. Zu den Einstellungen „Aufnahme“": "The last seconds are being kept ready. To the settings “Capture”",
  "„{device}“ hat danach gefragt.": "“{device}” asked for this.",
  "Letzte Sekunden bereithalten: ein- oder ausschalten": "Keep the last seconds ready: switch on or off", "Gedrückt halten: ein- oder ausschalten": "Hold: switch on or off",
  // ---- how a capture ended, for a screen reader (captureSaid.ts) ----
  "Screenshot gespeichert und kopiert": "Screenshot saved and copied",
  "Screenshot gespeichert, nicht kopiert": "Screenshot saved, not copied",
  "Screenshot gespeichert": "Screenshot saved",
  "Screenshot gespeichert, das Bild ist schwarz": "Screenshot saved, the picture is black",
  "Der Screenshot hat nicht geklappt": "The screenshot did not work",
  "Der Screenshot ist noch nicht gespeichert": "The screenshot is not saved yet",
  "eine Minute": "one minute",
  "{n} Sekunden": "{n} seconds",
  "Clip gespeichert, {length}": "Clip saved, {length}",
  "Clip gespeichert, das Bild ist schwarz": "Clip saved, the picture is black",
  "Der Clip hat nicht geklappt": "The clip did not work",
  "Der Clip ist noch nicht gespeichert": "The clip is not saved yet",
  // ---- what one does with a capture (CaptureParts.tsx, CaptureView.tsx) ----
  "Im Ordner zeigen": "Show in folder", "Im Ordner": "In folder",
  "verlässt das Spiel": "leaves the game", "Öffnen und Ordner verlassen das Spiel": "Opening it or its folder leaves the game", "Öffnen verlässt das Spiel": "Opening it leaves the game",
  "Abspielen und Ordner verlassen das Spiel": "Opening it or its folder leaves the game", "Abspielen verlässt das Spiel": "Playing it leaves the game",
  "Aufnahme gelöscht.": "Capture deleted.", "Für diese Aufnahme gibt es keinen Papierkorb. Sie ist noch da.": "There is no recycle bin for this capture. It is still there.",
  "Hier gibt es keinen Papierkorb. Endgültig löschen?": "There is no recycle bin here. Delete for good?", "Behalten": "Keep",
  "Ordner nicht erreichbar": "Folder not available",
  "Das Bild ist schwarz. Geschützte Inhalte lassen sich nicht aufnehmen.": "The picture is black. Protected content cannot be captured.",
  "Neuere Aufnahme": "Newer capture", "Ältere Aufnahme": "Older capture",
  // ---- why a key does nothing right now (captureWhy.ts, captureSaid.ts) ----
  "Gerade läuft kein Spiel.": "No game is running.", "Sobald eins startet, geht es von selbst los.": "As soon as one starts, this begins by itself.",
  "Immer bereithalten": "Always keep ready", "Pause im Akkubetrieb.": "Paused on battery.",
  "Am Netzteil geht es von selbst weiter.": "It continues by itself on mains power.", "Der Bildschirm für Clips fehlt.": "The screen for clips is missing.",
  "Schließ ihn an, oder nimm in den Einstellungen einen anderen.": "Connect it, or choose another one in the settings.", "Das Spiel gibt kein Bild her.": "This game cannot be captured.",
  "Stell es auf „Randloses Fenster“, dann klappt es meistens.": "Set it to “Borderless window”, that usually helps.", "Die Grafikkarte ist belegt.": "The graphics card is busy.",
  "Ein anderes Programm nutzt sie gerade. EmberDeck versucht es weiter.": "Another program is using it. EmberDeck keeps trying.",
  "Beim letzten Einschalten ist EmberDeck abgestürzt.": "EmberDeck crashed the last time it switched them on.", "Nochmal versuchen": "Try again",
  "Clips laufen gerade nicht.": "Clips are not running.", "Es ist mehrmals abgebrochen.": "It stopped several times.",
  "Clips brauchen Windows 11.": "Clips need Windows 11.", "Screenshots gehen auch hier.": "Screenshots work here too.",
  "Keine passende Grafikkarte.": "No suitable graphics card.", "Clips würden diesen PC bremsen. Screenshots gehen.": "Clips would slow this PC down. Screenshots work.",
  "Windows fehlt ein Baustein.": "Windows is missing a part.", "Installier das „Media Feature Pack“ unter „Optionale Features“.": "Install the “Media Feature Pack” under “Optional features”.",
  "Nicht über Remotedesktop.": "Not over Remote Desktop.", "Direkt am PC geht es wieder.": "It works again at the PC itself.",
  "Testkopie.": "Test copy.", "Diese Kopie nimmt nichts auf.": "This copy captures nothing.",
  "Clips sind aus": "Clips are off", "Clips warten auf ein Spiel": "Clips are waiting for a game",
  // ---- the one question about the last seconds (CaptureLayers.tsx) ----
  "Die letzten Sekunden bereithalten?": "Keep the last seconds ready?", "Dann speichert ein Tipp, was gerade passiert ist.": "Then one tap saves what just happened.",
  "Im Clip ist der ganze Bildschirm, auch private Fenster und Nachrichten. „Nur in Spielen“ gilt, solange das Spiel läuft, auch wenn es minimiert ist.": "The clip shows the whole screen, private windows and messages too. “Only in games” holds for as long as the game runs, also while it is minimised.",
  "Mit Ton vom PC und Stimmen aus Gesprächen, ohne dein Mikrofon. Sag den anderen Bescheid.": "With PC sound and voices from calls, without your microphone. Let the others know.",
  "Ein Zeichen in der Leiste unten zeigt, wann Sekunden bereitliegen. Tipp darauf, um es auszuschalten.": "A sign in the bar below shows when seconds are being kept. Tap it to switch this off.",
  "Nicht jetzt": "Not now", "Nur in Spielen": "Only in games",
  // ---- the other quiet layers (CaptureLayers.tsx) ----
  "Noch nicht gespeichert": "Not saved yet",
  "Dein Clip bleibt noch {n} Minuten da.": "Your clip stays for {n} more minutes.", "Dein Clip bleibt noch eine Minute da.": "Your clip stays for one more minute.",
  "Dein Bild bleibt noch {n} Minuten da.": "Your picture stays for {n} more minutes.", "Dein Bild bleibt noch eine Minute da.": "Your picture stays for one more minute.",
  "{count} Aufnahmen bleiben noch {n} Minuten da.": "{count} captures stay for {n} more minutes.", "{count} Aufnahmen bleiben noch eine Minute da.": "{count} captures stay for one more minute.",
  "Das Laufwerk ist voll.": "The drive is full.", "Der Ordner ist nicht erreichbar.": "The folder is not available.",
  "Windows lässt EmberDeck in diesen Ordner nicht speichern.": "Windows does not let EmberDeck save in this folder.", "Das Speichern hat nicht geklappt.": "Saving did not work.",
  "Es hat wieder nicht geklappt.": "It did not work again.", "Nochmal": "Try again", "Anderer Ordner": "Another folder",
  "Welcher Bildschirm?": "Which screen?", "Der gewählte Bildschirm ist nicht angeschlossen.": "The chosen screen is not connected.", "Diese Karte kommt von einem anderen PC.": "This card comes from another PC.",
  // ---- the card's own settings (CaptureCardSettings.tsx) ----
  "Screenshot von": "Screenshot of", "Jede Auswahl wird eine eigene Taste, höchstens sechs.": "Every choice becomes a key of its own, six at most.",
  "Höchstens sechs Tasten. Nimm erst eine weg.": "Six keys at most. Remove one first.", "Die Karte braucht mindestens eine Taste.": "The card needs at least one key.",
  "Ein Bildschirm, der nicht angeschlossen ist": "A screen that is not connected", "Ordner, Ton und Qualität einstellen": "Set folder, sound and quality",
  // ---- how long a clip is (ClipLengths.tsx) ----
  "Alles": "Everything", "Eigene …": "Own …", "Eigene Länge": "Own length", "Von 5 Sekunden bis 5 Minuten.": "From 5 seconds to 5 minutes.", "Mindestens 5 Sekunden.": "At least 5 seconds.", "Höchstens 5 Minuten.": "At most 5 minutes.",
  "So viel speichert das Kürzel": "How much the shortcut saves", "„Alles“ nimmt, was gerade bereitliegt.": "“Everything” takes what is being kept right now.",
  "Clip der letzten Sekunden": "Clip of the last seconds", "Bereich oder Fenster": "Area or window", "Du wählst mit der Maus am PC.": "You choose with the mouse on the PC.",
  // ---- the section "Aufnahme" of the settings (CaptureSettings.tsx, CaptureHotkey.tsx) ----
  "Danach mit Strg + V einfügen.": "Then paste with Ctrl + V.", "Screenshots": "Screenshots",
  "Dieser Ordner ist gerade nicht erreichbar.": "This folder is not available right now.", "Ein Ordner wird mit OneDrive abgeglichen.": "One folder syncs with OneDrive.",
  "Screenshots sind PNG-Dateien in voller Größe, Clips MP4. Ein anderer Ordner verschiebt keine vorhandenen.": "Screenshots are PNG files in full size, clips MP4. Another folder moves no existing ones.",
  "Der Screenshot nimmt den Bildschirm, an dem du gerade arbeitest. Beide gehen auch im Spiel.": "The screenshot takes the screen you are working on. Both work in a game too.",
  // ---- the part about clips (ClipSettings.tsx) ----
  "Clips": "Clips", "Clip": "Clip", "Noch braucht sie niemand: Leg eine Taste dafür auf die Karte „Aufnahme“ oder nimm unten ein Tastenkürzel.": "Nothing needs them yet: put a key for them on the “Capture” card or choose a shortcut below.",
  "Läuft gerade.": "Running.", "Bis du tippst, bleibt alles im Arbeitsspeicher, etwa {n} MB. EmberDeck lädt nichts hoch.": "Until you tap, everything stays in memory, about {n} MB. EmberDeck uploads nothing.",
  "Bildschirm für Clips": "Screen for clips", "Automatisch: der Bildschirm mit dem Spiel, sonst {name}.": "Automatic: the screen with the game, otherwise {name}.",
  "Auch Stimmen aus Gesprächen: Sag den anderen Bescheid. Dein Mikrofon wird nicht aufgenommen.": "Voices from calls too: let the others know. Your microphone is not recorded.",
  "30 s sind etwa {a} MB, mit „Klein“ etwa {b} MB.": "30 s are about {a} MB, with “Small” about {b} MB.", "Volle Größe": "Full size",
  "Für {length} nimmt EmberDeck „{quality}“, sonst reicht der Speicher nicht.": "For {length} EmberDeck uses “{quality}”, otherwise memory runs short.",
  "Vorschlag: {combo}": "Suggestion: {combo}", "{combo} nutzt EmberDeck schon für „{name}“.": "EmberDeck already uses {combo} for “{name}”.",
};

for (const [german, english] of Object.entries(enCapturePc)) if (!(german in en)) en[german] = english;
