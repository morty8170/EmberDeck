// English names of the PC's screens (screens/screenNames.ts). Loaded with the first card that names one, not with the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enScreens: Record<string, string> = {
  "Hauptbildschirm@screen": "Main screen", "Bildschirm@screen": "Screen",
  "Links": "Left", "Mitte": "Middle", "Rechts": "Right", "Oben": "Top", "Unten": "Bottom",
  "Bildschirm {n}": "Screen {n}", "Nr. {n}": "No. {n}", "EmberDeck-Bildschirm": "EmberDeck screen",
};

for (const [german, english] of Object.entries(enScreens)) if (!(german in en)) en[german] = english;
