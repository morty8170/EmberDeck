// English texts of Discord's direct controls on phones and tablets (lane L9d, widgets/DiscordCallDirect.tsx): another
// person muted for you, the "+N" sheet, the small red leave button with its way back, the sound switch, favourites as
// chips. Loaded with that lazy part, not with the start (bundleBudget.ts): importing this module adds its texts to the
// catalog in en.ts (never replacing one there); every module that shows one of them imports it (src/i18n.test.ts).
import { en } from "./en";

export const enDirectL9d: Record<string, string> = {
  // A tap on another person: Discord's local mute on the PC (only for the PC's Discord user).
  "{name} für dich stummschalten": "Mute {name} for you",
  ", für dich stumm": ", muted for you",
  "Tippe auf eine andere Person, um sie für dich stummzuschalten.": "Tap another person to mute them for you.",
  // The small red leave button and its way back (the toast's action).
  "Gespräch „{name}“ verlassen.": "Left the call “{name}”.",
  "Wieder beitreten": "Rejoin",
  // The same way back as a chip on the idle card for the rest of the minute the PC allows.
  "{name} wieder beitreten": "Rejoin {name}",
  // Outside a call: the PC's favourites as chips, all of them in the sheet.
  "Discord-Favoriten": "Discord favourites",
  "Favoriten merkst du am PC.": "Save favourites on the PC.",
  // The PC did not answer the favourites (also remote/DiscordControls.tsx): a tap reads them again.
  "Favoriten nicht geladen – erneut versuchen": "Favourites not loaded – try again",
};

for (const [german, english] of Object.entries(enDirectL9d)) if (!(german in en)) en[german] = english;
