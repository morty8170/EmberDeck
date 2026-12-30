// English texts of the 0.37 what's-new tour (onboarding/newsTour.ts, tours["0.37.0"]) and its short name in the list of earlier
// tours. Loaded like en-whatsnew36.ts. The release notes themselves (onboarding/whatsNew.ts) carry their English inline.
import { en } from "./en";

export const enWhatsNew37: Record<string, string> = {
  "Glas, wie du es magst": "Glass the way you like it",
  "Von „Klar“ bis „Dicht“: Hier stellst du ein, wie viel vom Hintergrund durch die Karten scheint. Es gilt auch für Handy und Tablet.":
    "From “Clear” to “Dense”: here you set how much of the background shows through the cards. It applies to phones and tablets, too.",
  "Mit dem Design „Glass“ wählst du hier jetzt auch die Glasstärke: wie viel vom Hintergrund durch die Karten scheint, von klar bis dicht.":
    "With the design “Glass” you now also choose the glass strength here: how much of the background shows through the cards, from clear to dense.",
  "Nur deine Musik-Apps": "Only your music apps",
  "Tippe am Gerät auf die Medienkarte. In ihren Optionen nimmst du die Musik-Apps weg, die du nicht brauchst.":
    "Tap the media card on the device. In its options you take off the music apps you do not need.",
  "Glasstärke und Musik-Apps": "Glass strength and music apps",
};

for (const [german, english] of Object.entries(enWhatsNew37)) if (!(german in en)) en[german] = english;
