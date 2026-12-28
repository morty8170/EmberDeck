// English texts of the HDR card (hdr/). Loaded with it, not with the start (bundleBudget.ts): importing this module adds its
// texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enHdr: Record<string, string> = {
  "Noch nichts zu schalten": "Nothing to switch yet",
};

for (const [german, english] of Object.entries(enHdr)) if (!(german in en)) en[german] = english;
