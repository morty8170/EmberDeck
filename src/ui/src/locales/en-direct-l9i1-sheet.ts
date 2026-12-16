// English texts of the read-only cards' sheets on phones and tablets (lane L9i1, widgets/ReadOnlyDirect.tsx): the large
// history, the facts of a value, the weather's hours and days. Loaded with ReadOnlyDirect.tsx, not with the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there); every
// module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enDirectL9i1Sheet: Record<string, string> = {
  // A tile's state word (short: it shares a narrow tile with its symbol).
  "Getrennt": "Disconnected",
  "Kein Wert": "No value",
  "Fast voll": "Almost full",
  "Wird voll": "Filling up",
  "Fast leer": "Almost empty",
  // The large history of a value.
  "Der Verlauf füllt sich, solange die Karte zu sehen ist.": "The history fills up while the card is shown.",
  "Verlauf: Tiefstwert {min}, Höchstwert {max}": "History: lowest {min}, highest {max}",
  "Verlauf der letzten {n} Messungen": "History of the last {n} readings",
  "Seit dem Start": "Since the start",
  "Temperatur seit dem Start": "Temperature since the start",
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
  // Weather: the hours and the next days.
  "Nächste Stunden": "Next hours",
  "Nächste Tage": "Next days",
};

for (const [german, english] of Object.entries(enDirectL9i1Sheet)) if (!(german in en)) en[german] = english;
