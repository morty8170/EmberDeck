// English texts of the glass strength (GlassStrength.tsx) and of a media card's own options
// (dialogs/MusicAppsChoice.tsx). Only the PC's settings show them, so like en-remote-pc.ts this catalog loads with those parts.
import { en } from "./en";

export const enGlass: Record<string, string> = {
  "Glasstärke": "Glass strength",
  "Milchig": "Frosted",
  "Dicht": "Dense",
  "Wie viel vom Hintergrund durch Karten und Menüleiste scheint. Gilt überall, wo „Glass“ gewählt ist.":
    "How much of the background shows through the cards and the menu bar. Applies wherever “Glass” is chosen.",
  "Diese Apps bietet die Karte zum Öffnen an, solange nichts läuft und hinter „⋯“. Antippen nimmt eine weg oder holt sie zurück.":
    "The card offers to open these apps while nothing plays and behind “⋯”. Tap one to take it off or bring it back.",
  "Diese Apps stehen auf der Medien-Seite und in der Mediensteuerung. Antippen nimmt eine weg oder holt sie zurück. Jede Medienkarte hat in ihren Einstellungen ihre eigene Auswahl.":
    "These apps are on the media page and in the media controls. Tap one to take it off or bring it back. Every media card has its own choice in its settings.",
  "Tasten für 5 Sekunden zurück und vor": "Buttons for 5 seconds back and forward",
  "Neben Wiedergabe und Pause, wenn der Player das Springen erlaubt und die Karte Platz hat. Hinter „⋯“ gibt es sie immer.":
    "Beside play and pause, when the player allows skipping and the card has room. They are always there behind “⋯”.",
};

for (const [key, text] of Object.entries(enGlass)) en[key] ??= text;
