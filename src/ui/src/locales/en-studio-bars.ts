// English for the bars of the "Phone & tablet" studio: the devices and the halves on top, the sides and the chosen card's
// tools below (devices/studio/TopBar.tsx, BottomBar.tsx). Loaded with them, not with the start (bundleBudget.ts):
// importing this module adds its texts to the catalog in en.ts, and every module that shows one of them imports it
// (src/i18n.test.ts checks that).
import { en } from "./en";

export const enStudioBars: Record<string, string> = {
  // ---- Top bar ----
  "Alle Geräte zeigen": "Show all devices",
  "Weitere Aktionen": "More actions",
  "Bildschirmgröße der Vorschau": "Screen size of the preview",
  "Änderungen verwerfen": "Discard changes",
  "Alles wieder wie beim Öffnen": "Everything as it was when you opened this",
  "Noch nichts geändert": "Nothing changed yet",
  "Wieder wie am PC": "Same as the PC again",
  "Zeigt dann die Seiten deines PCs": "Then shows the pages of your PC",
  "EmberDeck-Einstellungen": "EmberDeck settings",
  // ---- Who arranges a side ----
  "Von dir": "Arranged by you",
  "Von selbst": "Arranges itself",
  "Wer ordnet die Karten an?": "Who arranges the cards?",
  "Richtet sich nach dem Hochformat. Verschiebst du hier eine Karte, ordnest du das Querformat ab dann selbst an.":
    "Follows portrait. Once you move a card here, you arrange landscape yourself.",
  "Richtet sich nach dem Querformat. Verschiebst du hier eine Karte, ordnest du das Hochformat ab dann selbst an.":
    "Follows landscape. Once you move a card here, you arrange portrait yourself.",
  "Du ordnest das Querformat selbst an. Eingeschaltet ordnen sich die Karten nach dem Hochformat neu.":
    "You arrange landscape yourself. Turn this on and the cards rearrange to follow portrait.",
  "Du ordnest das Hochformat selbst an. Eingeschaltet ordnen sich die Karten nach dem Querformat neu.":
    "You arrange portrait yourself. Turn this on and the cards rearrange to follow landscape.",
  // ---- The chosen card ----
  "Tippe auf eine Karte, um sie zu ändern.": "Tap a card to change it.",
  "Einstellen@card": "Configure",
  "Auf andere Seite": "To another page",
};

for (const [german, english] of Object.entries(enStudioBars)) if (!(german in en)) en[german] = english;
