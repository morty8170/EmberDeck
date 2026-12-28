// English texts of the mixer's list of programs (widgets/MixerApps.tsx). Loaded with it, not with the start (like
// en-studio-shelf.ts): importing this module adds them to the catalog in en.ts.
import { en } from "./en";

export const enMixerApps: Record<string, string> = {
  "Zeigt dein Spiel, was du gerade hörst und was du hier anheftest.": "Shows your game, what you are hearing and what you pin here.",
  "Zeigt jede App, die Ton machen kann.": "Shows every app that can make sound.",
  "Gerade kann keine App Ton machen.": "No app can make sound right now.",
  "Angeheftet": "Pinned",
  "Bleibt weg": "Stays hidden",
  "Stummgeschaltet": "Muted",
  "Dein Spiel": "Your game",
  "Nutzt Mikro": "Uses the mic",
  "Spielt gerade": "Playing now",
  "Eben gehört": "Heard just now",
  "Kein Ton": "No sound",
  "Nicht geöffnet": "Not open",
  "{name}, {why}, im Mixer": "{name}, {why}, in the mixer",
  "{name}, {why}, nicht im Mixer": "{name}, {why}, not in the mixer",
  "Alles wieder automatisch": "Back to automatic",
  "Auswahl zurückgesetzt.": "Choices cleared.",
};
for (const [german, english] of Object.entries(enMixerApps)) if (!(german in en)) en[german] = english;
