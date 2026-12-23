// English texts of the news and the prices on a phone's or tablet's card (widgets/NewsDirect.tsx, MarketsDirect.tsx). Loaded
// with those parts, not with the start (like en-settings35.ts, bundleBudget.ts): importing this module adds them to the
// catalog in en.ts, and every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enCardsInfo: Record<string, string> = {
  "1 Schlagzeile": "1 headline",
  "{n} Schlagzeilen": "{n} headlines",
  "1 Feed fehlt": "1 feed missing",
  "{n} Feeds fehlen": "{n} feeds missing",
  "1 fehlt": "1 missing",
  "1 Kurs": "1 price",
  "{n} Kurse": "{n} prices",
  "Kurse unvollständig": "Prices incomplete",
  "Börse zu": "Closed",
};
for (const [german, english] of Object.entries(enCardsInfo)) if (!(german in en)) en[german] = english;
