// English texts of the card "Vom Handy" (phone/). Loaded with it, not with the start (bundleBudget.ts): importing this module
// adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enPhone: Record<string, string> = {
  "Noch nichts vom Handy": "Nothing from your phone yet",
  "Noch kein Handy eingerichtet": "No phone set up yet",
};

for (const [german, english] of Object.entries(enPhone)) if (!(german in en)) en[german] = english;
