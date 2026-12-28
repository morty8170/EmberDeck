// English texts of the capture card (capture/). Loaded with it, not with the start (bundleBudget.ts): importing this module
// adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enCapture: Record<string, string> = {
  "Noch nichts aufgenommen": "Nothing captured yet",
};

for (const [german, english] of Object.entries(enCapture)) if (!(german in en)) en[german] = english;
