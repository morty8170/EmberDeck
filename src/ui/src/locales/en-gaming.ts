// English texts of the Gaming page (gaming/) on the PC, phones and tablets, and of the game card that shares its words. Loaded with them, not
// with the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there); every module that
// shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enGaming: Record<string, string> = {
  // A temperature from its mark on (gaming/Temperature.tsx).
  "Ab {n} °C rot": "Red from {n} °C on",
  "hohe Temperatur": "high temperature",
  "Bildrate": "Frame rate",
  "Bildzeit": "Frame time",
  "{used} von {total}": "{used} of {total}",
  "Speicher {memory}": "Memory {memory}",
  // The line of the last ten minutes.
  "vor 10 min": "10 min ago",
  "{time} Uhr: {value} FPS": "{time}: {value} FPS",
  "{time} Uhr: {value}": "{time}: {value}",
  "Bildrate der letzten zehn Minuten": "Frame rate of the last ten minutes",
  "am niedrigsten um {time} Uhr: {value} FPS": "lowest at {time}: {value} FPS",
  "Auslastung der Grafikkarte": "Graphics card load",
  "Auslastung des Prozessors": "Processor load",
  "Windows erlaubt EmberDeck noch nicht, die Bildrate zu messen.": "Windows does not let EmberDeck measure the frame rate yet.",
  "FPS am PC freischalten": "Allow FPS on the PC",
  // The keys and the call.
  "Tasten": "Keys",
  "Mikro stumm@gaming": "Mic muted",
  "Mikro an": "Mic on",
  "Kein Mikrofon": "No microphone",
  "für alle Programme": "for all programs",
  "alle Programme": "all programs",
  "nur in Discord": "in Discord only",
  "in Discord und Windows": "in Discord and Windows",
  "weil der Ton aus ist": "because sound is off",
  "vom Server": "by the server",
  "Eines ist stumm": "One of them is muted",
  "Das kann nur jemand mit den Rechten dafür auf dem Server aufheben.": "Only someone with the rights for it on the server can undo this.",
  "Sprachkanal": "Voice channel",
  "Verbindet …": "Connecting …",
  "Gespräch öffnen": "Open the call",
  "Nur du": "Only you",
  "{n} im Gespräch": "{n} in the call",
  "Details zeigen": "Show details",
  // Without a game.
  "Noch nicht gespielt": "Not played yet",
  "{played}, insgesamt {n} Stunden": "{played}, {n} hours in total",
  "Weiterspielen": "Keep playing",
  "Alle Spiele": "All games",
  "{name} spielt": "{name} is playing",
  "{n} Freunde spielen": "{n} friends are playing",
  "Spiele von Steam, Epic und anderen erkennt EmberDeck von selbst.": "EmberDeck finds games from Steam, Epic and others by itself.",
  "Spiel hinzufügen": "Add a game",
  // What a device may not see.
  "{part}: nicht freigegeben": "{part}: not allowed",
};

for (const [de, text] of Object.entries(enGaming)) en[de] ??= text;
