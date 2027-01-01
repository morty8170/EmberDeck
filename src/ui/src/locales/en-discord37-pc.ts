// English texts of what only the PC's Discord page and window have (discord/PanelParts.tsx, DiscordWindow.tsx, DiscordText.tsx): the
// text messages and Discord's own volumes. Apart from en-discord37.ts, so no phone or tablet loads them. Importing
// this module adds its texts to the catalog in en.ts (never replacing one there); every module that shows one of them imports it
// (src/i18n.test.ts).
import { en } from "./en";

export const enDiscord37Pc: Record<string, string> = {
  "Chat einschalten": "Turn on chat",
  "Dein Mikro": "Your mic",
  "Ton von Discord": "Discord's sound",
  "Anderen Textkanal wählen, offen: #{name}": "Choose another text channel, open: #{name}",
};

for (const [german, english] of Object.entries(enDiscord37Pc)) if (!(german in en)) en[german] = english;
