// English text of the usage limits' card on phones and tablets (widgets/LimitsDevice.tsx). Loaded with it, not with the
// start (bundleBudget.ts): importing this module adds its text to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enLimitsDevice: Record<string, string> = {
  "Keine Limitdaten": "No limit data",
};

for (const [german, english] of Object.entries(enLimitsDevice)) if (!(german in en)) en[german] = english;
