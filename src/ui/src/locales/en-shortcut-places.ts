// English texts of "Shortcuts" in the settings (dialogs/ShortcutPlaces.tsx). Loaded with it, not with the start (src/i18n.test.ts).
import { en } from "./en";

export const enShortcutPlaces: Record<string, string> = {
  "{n} Shortcuts": "{n} shortcuts",
  "„{name}“ auf eine Karte legen": "Put “{name}” on a card",
  "„{name}“ gelöscht.": "“{name}” deleted.",
  "„{name}“ löschen": "Delete “{name}”",
  "1 Shortcut": "1 shortcut",
  "Auf eine Karte legen": "Put on a card",
  "Auf keiner Karte": "On no card",
  "Diese Shortcuts gibt es noch, aber gerade zeigt sie keine Karte.": "These shortcuts still exist, but no card shows them right now.",
  "Noch keine Karte mit Shortcuts. Leg eine auf dein Dashboard: „Layout anpassen“, dann „Widget“.": "No card with shortcuts yet. Put one on your dashboard: “Customise layout”, then “Widget”.",
  "Seite „{page}“": "Page “{page}”",
  "Startet aus einem eigenen Widget oder beim langen Drücken.": "Starts from a widget of your own or on a long press.",
  "Tippe eine Karte an, um ihre Knöpfe zu ändern. Auf dem Dashboard geht es auch: lange auf die Karte drücken.": "Tap a card to change its buttons. It works on the dashboard, too: press the card and hold.",
};
for (const [german, english] of Object.entries(enShortcutPlaces)) if (!(german in en)) en[german] = english;
