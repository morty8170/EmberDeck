// English texts of the names of the PC's screens (screens/screenNames.ts; "Monitor 1" is the same in both languages). Loaded with the first card that names one, not with the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enScreens: Record<string, string> = {
  "Nr. {n}": "No. {n}",
};

for (const [german, english] of Object.entries(enScreens)) if (!(german in en)) en[german] = english;
