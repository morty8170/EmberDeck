// English for the pages at the right of the "Phone & tablet" studio (devices/studio/PagesRail.tsx). Loaded with them, not
// with the start (like en-studio.ts): importing this module adds its texts to the catalog in en.ts, and every module that
// shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enStudioRail: Record<string, string> = {
  // ---- What a page is called for a screen reader: "Start, Seite 1 von 3, 6 Widgets" ----
  "Seite {n} von {all}": "Page {n} of {all}",
  "{n} Widgets": "{n} widgets",
  "1 Widget": "1 widget",
  "leer": "empty",
  "„{name}“ ist jetzt Seite {n} von {all}.": "“{name}” is now page {n} of {all}.",
  // ---- Below the pages ----
  "Neue Seite@studio": "Add page",
  "Mehr als zwölf Seiten gehen nicht.": "Twelve pages is the maximum.",
  // ---- The menu of a page ----
  "Umbenennen": "Rename",
  "Lücken schließen": "Close gaps",
  "Hier sind keine Lücken.": "There are no gaps here.",
  "Eine Seite bleibt immer.": "One page always stays.",
};

for (const [german, english] of Object.entries(enStudioRail)) if (!(german in en)) en[german] = english;
