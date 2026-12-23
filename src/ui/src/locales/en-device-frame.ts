// English for what a paired phone or tablet is (devices/deviceKind.ts) and for the line in its settings that says so.
// Loaded with them, not with the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts, and
// every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enDeviceFrame: Record<string, string> = {
  "Android-Handy": "Android phone",
  "Erkannt als": "Detected as",
};

for (const [german, english] of Object.entries(enDeviceFrame)) if (!(german in en)) en[german] = english;
