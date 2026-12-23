// English texts of the skipped what's-new tours (0.34, lane tours): the line on the news card, the list "Frühere
// Neuheiten-Touren" in Hilfe & Info and the short names of the tours in it. Loaded with those two parts like
// en-whatsnew34.ts. A new tour's short name (`tourTitles` in onboarding/newsTour.ts) comes with that tour's own texts.
import { en } from "./en";

export const enTours34: Record<string, string> = {
  "Touren zu früheren Versionen findest du unter Hilfe & Info.": "Tours of earlier versions are under Help & info.",
  "Frühere Neuheiten-Touren": "Earlier what's-new tours",
  "Frühere Neuheiten-Touren, die du noch nicht gesehen hast:": "Earlier what's-new tours you have not seen yet:",
  "Liste ausblenden": "Hide list",
  "Modellnamen und Theme Schlicht": "Model names and the Flat dark theme",
  "Einstellungen neu geordnet": "Settings reorganised",
  "Handy und Tablet": "Phone and tablet",
  "Hilfe bei der Handy-Verbindung": "Help with the phone connection",
  "Raster, Min/Max und Visualizer": "Grid, min/max and visualizer",
  "Android-App": "Android app",
};

for (const [german, english] of Object.entries(enTours34)) if (!(german in en)) en[german] = english;
