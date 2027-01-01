// English texts of Discord as it looks since 0.37, the same on the page, in the window, on the cards and on a phone or tablet
// (discord/): the people, the channels and what the large microphone key says and why. Loaded with those parts, not with the start (bundleBudget.ts):
// importing this module adds its texts to the catalog in en.ts (never replacing one there); every module that shows one of
// them imports it (src/i18n.test.ts).
import { en } from "./en";

export const enDiscord37: Record<string, string> = {
  // The large key (discord/micTruth.ts).
  "Mikrofon an": "Microphone on",
  "Mikrofon stumm": "Microphone muted",
  "In Discord an": "On in Discord",
  "Windows findet keines": "Windows finds none",
  "Zustand nicht bekannt": "State not known",
  "in Windows, für alle Programme": "in Windows, for all apps",
  "Ein Mikrofon ist in Windows stumm": "One microphone is muted in Windows",
  "vom Server stummgeschaltet": "muted by the server",
  "weil der Ton aus ist · Tippen: beides an": "because the sound is off · Tap: both on",
  "in Discord und Windows · Tippen: wieder sprechen": "in Discord and Windows · Tap: speak again",
  "in Windows stumm · Tippen: einschalten": "muted in Windows · Tap: switch on",
  "Tippen: wieder sprechen": "Tap: speak again",
  "Push-to-Talk: zum Sprechen Taste halten": "Push to talk: hold the key to speak",
  "Tippen schaltet stumm": "Tap to mute",
  "gilt auch vor dem Beitreten": "also counts before you join",
  // The people of a call (discord/Stage.tsx).
  "Du": "You",
  "für dich stumm": "muted for you",
  // The page and the window (discord/DiscordPage.tsx, DiscordWindow.tsx).
  "{n} im Kanal": "{n} in the channel",
  "Dauer des Gesprächs": "Length of the call",
  "Kanäle": "Channels",
  "und {n} weitere": "and {n} more",
  "Chat": "Chat",
  "Du bist in keinem Gespräch": "You are not in a call",
  "Tippe auf einen Kanal, um beizutreten.": "Tap a channel to join it.",
  "Stream": "Stream",
  "Gerade niemand da": "Nobody there right now",
  "{n} mehr": "{n} more",
  "leer@discord": "empty",
  "Discord nicht verbunden": "Discord not connected",
  "Einmal einrichten, dann siehst du hier, wer spricht, und schaltest Mikro und Ton mit einem Tipp.": "Set it up once, then you see who is speaking here and switch your mic and sound with a tap.",
};

for (const [german, english] of Object.entries(enDiscord37)) if (!(german in en)) en[german] = english;
