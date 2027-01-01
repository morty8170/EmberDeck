// English texts of the media parts that load when they are first needed: jumping (useSeek.ts, widgets/SkipButton.tsx), the player
// as a page, window and sheet (media/), the PC's idle card (widgets/PanelMedia.tsx), a device's card (widgets/MediaDirect.tsx,
// DeviceMusic.tsx).
import { en } from "./en";

export const enMedia: Record<string, string> = {
  "5 Sekunden zurück": "Back 5 seconds",
  "5 Sekunden vor": "Forward 5 seconds",
  "Der Player hat den Sprung nicht angenommen.": "The player did not accept the jump.",
  "Alle Musik-Apps": "All music apps",
  "Nichts läuft gerade": "Nothing is playing",
  "Zuletzt gehört, {artist}": "Last played, {artist}",
  "von {time}": "of {time}",
  "noch {time}": "{time} left",
  "Andere App öffnen": "Open another app",
  "Andere App am PC öffnen": "Open another app on the PC",
  "Player und Apps": "Players and apps",
  "Diesen Player zeigen": "Show this player",
  "Laufende Musik zuerst": "Playing music first",
  "Welche Apps hier stehen, wählst du am PC.": "Choose on the PC which apps are listed here.",
  "Als Nächstes: {title}. {library}": "Up next: {title}. {library}",
  "Playlists und Lieblingssongs": "Playlists and liked songs",
  "Für Lieblingssongs, Warteschlange und Playlists": "For liked songs, queue and playlists",
  "Ausgabegerät: {name}, ändern": "Output device: {name}, change",
  "Lautstärke der Ausgabe": "Output volume",
  "Tippe auf ⋯ für andere Player und Musik-Apps, aufs Cover zum Abspielen.": "Tap ⋯ for other players and music apps, the cover to play.",
};

for (const [german, english] of Object.entries(enMedia)) if (!(german in en)) en[german] = english;
