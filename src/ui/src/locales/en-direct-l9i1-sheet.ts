// English texts of the read-only cards' sheets on phones and tablets (lane L9i1, widgets/ReadOnlyDirect.tsx and
// widgets/WeatherSheet.tsx): the large history, the facts of a value, the weather's hours and days. Loaded with them, not
// with the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one
// there); every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enDirectL9i1Sheet: Record<string, string> = {
  // A cell's state word (short: it stands in the line below a bar).
  "Getrennt": "Offline",
  "Lädt": "Charging",
  "Kein Wert": "No value",
  "Fast voll": "Almost full",
  "Wird voll": "Filling up",
  "Fast leer": "Low",
  // The line below a drive's bar, and the short words for what could not be read.
  "{used} % belegt": "{used}% used",
  "Angaben unvollständig": "Some details missing",
  "Ohne Details": "No details",
  "Lesefehler": "Read error",
  "{n} nicht lesbar": "{n} not readable",
  // The large history of a value.
  "Der Verlauf füllt sich, solange die Karte zu sehen ist.": "The history fills up while the card is shown.",
  "Verlauf: Tiefstwert {min}, Höchstwert {max}": "History: lowest {min}, highest {max}",
  "Verlauf der letzten {n} Messungen": "History of the last {n} readings",
  // Network: the ping's details.
  "Verbindung": "Connection",
  "Ping (Internet)": "Ping (internet)",
  "Ping (Router)": "Ping (router)",
  "Verlust": "Loss",
  "Verbindungsgeschwindigkeit": "Link speed",
  // Drives: a drive's details.
  "Frei": "Free",
  "Lesen / Schreiben": "Read / write",
  "Zustand": "Health",
  // Weather: now, the hours and the next days. The short words stand below the sun's symbol and its time.
  "Gefühlt {temp}": "Feels like {temp}",
  "Höchstwert {high}, Tiefstwert {low}": "High {high}, low {low}",
  "Regenwahrscheinlichkeit {n} %": "{n}% chance of rain",
  "Nächste Stunden": "Next hours",
  "Nächste Tage": "Next days",
  "Frühere Stunden": "Earlier hours",
  "Spätere Stunden": "Later hours",
  "Sonnenaufgang": "Sunrise",
  "Sonnenuntergang": "Sunset",
  "Aufgang": "Sunrise",
  "Untergang": "Sunset",
};

for (const [german, english] of Object.entries(enDirectL9i1Sheet)) if (!(german in en)) en[german] = english;
