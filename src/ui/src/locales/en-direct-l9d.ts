// English texts of the Discord card on phones and tablets (remote/DiscordCard.tsx, widgets/DiscordCallDirect.tsx) and of its
// menu (remote/DiscordSheet.tsx): the head line, the three buttons, another person muted for you, leaving with its way back,
// the PC's favourites, the servers and their voice channels. Loaded with that card, not with the start (bundleBudget.ts):
// importing this module adds its texts to the catalog in en.ts (never replacing one there); every module that shows one of
// them imports it (src/i18n.test.ts).
import { en } from "./en";

export const enDirectL9d: Record<string, string> = {
  // The head line, where the long wording has no room.
  "Kein Gespräch": "No call",
  "{n} im Gespräch": "{n} in the call",
  // The buttons: a word below the symbol where all three fit ("Sound off" says that word too, "Deafen" would not).
  "Ton": "Sound",
  "Ton aus@discord": "Sound off",
  "Einem Sprachkanal beitreten": "Join a voice channel",
  // A tap on another person: Discord's local mute on the PC (only for the PC's Discord user).
  "{name} für dich stummschalten": "Mute {name} for you",
  ", für dich stumm": ", muted for you",
  "Tippe auf eine andere Person, um sie für dich stummzuschalten.": "Tap another person to mute them for you.",
  "Person antippen: für dich stumm": "Tap a person: muted for you",
  "Tippen: für dich stumm": "Tap: muted for you",
  // Leaving and its way back (the notice's action).
  "Gespräch „{name}“ verlassen.": "Left the call “{name}”.",
  "Gespräch verlassen.": "Left the call.",
  "Wieder beitreten": "Rejoin",
  // The same way back as the first favourite for the rest of the minute the PC allows.
  "{name} wieder beitreten": "Rejoin {name}",
  // The tile beside the favourites that opens the menu, and the menu: its favourites and servers.
  "Alle Server": "All servers",
  "Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.": "No favourites yet. Open a server and tap the star next to a voice channel.",
  "Server suchen": "Search servers",
  "Suchtext löschen": "Clear the search text",
  "Kein Server mit „{text}“.": "No server with “{text}”.",
  "Discord hat die Server gerade nicht geliefert.": "Discord did not deliver the servers just now.",
  "Auf dem Gerät stehen hier deine Discord-Server.": "On the device, your Discord servers are listed here.",
  // The PC did not answer the favourites: a tap reads them again.
  "Favoriten nicht geladen": "Favourites not loaded",
  "Favoriten nicht geladen – erneut versuchen": "Favourites not loaded – try again",
};

for (const [german, english] of Object.entries(enDirectL9d)) if (!(german in en)) en[german] = english;
