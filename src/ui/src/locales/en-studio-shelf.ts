// English texts of the shelf in the "Phone & tablet" studio: its widgets, the card settings beside them and the small
// controls. Loaded with those parts, not with the start (like en-remote-pc.ts, bundleBudget.ts): importing this module adds
// them to the catalog in en.ts, and every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enStudioShelf: Record<string, string> = {
  "Suche leeren": "Clear search",
  "Steuern": "Control",
  "Widget suchen": "Search widgets",
  "Größe der Widgets": "Widget size",
  "{n} gefunden": "{n} found",
  "Nichts gefunden": "Nothing found",
  "Auf deinem PC": "On your PC",
  "Alle gesehen": "Mark as seen",
  "Versuch es mit „Musik“ oder „Licht“.": "Try “music” or “lights”.",
  "Auf den Start-Seiten deines PCs liegt noch kein Widget.": "There are no widgets on your PC's Start pages yet.",
  "{name} hinzufügen": "Add {name}",
  "Schon auf dieser Seite": "Already on this page",
  "Schon auf einer anderen Seite": "Already on another page",
  "Kommt auf eine andere Seite": "Goes to another page",
  "nächste Seite": "next page",
  "Weitere Aktionen für „{name}“": "More actions for “{name}”",
  "Karten, die du schon hast, bleiben.": "Cards you already have stay.",
  "Notizen bearbeiten": "Edit notes",
  "Favoriten wählen": "Choose favourites",
  // ---- what only the PC's cards have (OnlyOnPc.tsx) ----
  "Nur bei Karten am PC: {what}.": "Only for cards on the PC: {what}.",
  "Kurswarnungen": "Price alerts",
  "Eine Schrift zeigt das Gerät nur, wenn es sie selbst hat.": "The device shows a font only if it has that font itself.",
  "Karten oder Ticker statt der Liste": "Cards or a ticker instead of the list",
};
for (const [german, english] of Object.entries(enStudioShelf)) if (!(german in en)) en[german] = english;
