// English for what the layout editor says when it opens (EditHint.tsx) and while a card is in the hand (DropMark.tsx).
// Loaded with them, not with the start (like en-studio-rail.ts): importing this module adds its texts to the catalog in
// en.ts, and every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enGridDrop: Record<string, string> = {
  "Ziehen: verschieben oder tauschen": "Drag: move or swap",
  "Ecke: Größe ändern": "Corner: resize",
  "Antippen: einstellen oder entfernen": "Tap: settings or remove",
  "Tauschen": "Swap",
  "Kein Tausch: „{name}“ passt nicht auf den anderen Platz.": "No swap: “{name}” does not fit in the other place.",
};

for (const [german, english] of Object.entries(enGridDrop)) if (!(german in en)) en[german] = english;
