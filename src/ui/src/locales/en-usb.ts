// English texts of the address box in "Es klappt nicht?" (dialogs/RemoteTroubleshoot.tsx). Loaded with the dialog, not with
// the start
// (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there); every
// module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enUsb: Record<string, string> = {
  "Adresse zum Abtippen anzeigen": "Show the address to type",
  "Am Handy in die Adresszeile des Browsers eintippen:": "Type into the browser's address bar on the phone:",
  "Dann auf der Seite mit diesem kurzen Code koppeln, nicht per QR:": "Then pair on the page with this short code, not with the QR code:",
};

for (const [german, english] of Object.entries(enUsb)) if (!(german in en)) en[german] = english;
