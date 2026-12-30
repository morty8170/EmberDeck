// English texts of the glass strength (GlassStrength.tsx) and of the music apps a phone's media card offers
// (dialogs/MusicAppsChoice.tsx). Only the PC's settings show them, so like en-remote-pc.ts this catalog loads with those parts.
import { en } from "./en";

export const enGlass: Record<string, string> = {
  "Glasstärke": "Glass strength",
  "Milchig": "Frosted",
  "Dicht": "Dense",
  "Wie viel vom Hintergrund durch Karten und Menüleiste scheint. Gilt überall, wo „Glass“ gewählt ist.":
    "How much of the background shows through the cards and the menu bar. Applies wherever “Glass” is chosen.",
  "Diese Apps stehen auf der Karte, solange nichts läuft. Antippen nimmt eine weg oder holt sie zurück.":
    "These apps are on the card while nothing plays. Tap one to take it off or bring it back.",
};

for (const [key, text] of Object.entries(enGlass)) en[key] ??= text;
