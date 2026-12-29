// English texts of the card "Vom Handy" (phone/). Loaded with it, not with the start (bundleBudget.ts): importing this module
// adds its texts to the catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enPhone: Record<string, string> = {
  // Nothing there yet, and the way there.
  "Noch nichts vom Handy": "Nothing from your phone yet",
  "Fotos und Dateien schickst du am Handy mit „An den PC senden“.": "Send photos and files from your phone with “Send to the PC”.",
  "Neue Mitteilungen erscheinen hier von selbst.": "New notifications appear here on their own.",
  "Noch kein Handy eingerichtet": "No phone set up yet",
  "Kopple dein Handy, dann kommen Fotos und Mitteilungen hierher.": "Pair your phone and its photos and notifications come here.",
  "„Handy & Tablet“ ist ausgeschaltet": "“Phone & tablet” is switched off",
  "Schalte es ein, dann kommen Fotos und Mitteilungen hierher.": "Switch it on and photos and notifications come here.",
  "Dein Handy darf noch nichts schicken": "Your phone may not send anything yet",
  "Erlaube es beim Gerät unter „Rechte“.": "Allow it for the device under “Rights”.",
  "Noch keine Mitteilungen": "No notifications yet",
  "Mitteilungen gibt es nur mit der EmberDeck-App für Android.": "Notifications need the EmberDeck app for Android.",
  "Mitteilungen sind noch aus. Erlaube sie beim Gerät unter „Rechte“.": "Notifications are still off. Allow them for the device under “Rights”.",
  "Fotos und Dateien sind noch aus. Erlaube sie beim Gerät unter „Rechte“.": "Photos and files are still off. Allow them for the device under “Rights”.",
  // Notifications.
  "Mitteilungen": "Notifications",
  "1 Mitteilung": "1 notification",
  "{n} Mitteilungen": "{n} notifications",
  "{n} weitere": "{n} more",
  "Auf dem Handy bleiben sie.": "They stay on the phone.",
  // Files.
  "1 Foto auf dem PC": "1 photo on the PC",
  "{n} Fotos auf dem PC": "{n} photos on the PC",
  "1 Video auf dem PC": "1 video on the PC",
  "{n} Videos auf dem PC": "{n} videos on the PC",
  "1 Datei auf dem PC": "1 file on the PC",
  "{n} Dateien auf dem PC": "{n} files on the PC",
  "1 Foto": "1 photo",
  "{n} Fotos": "{n} photos",
  "1 Video": "1 video",
  "{n} Videos": "{n} videos",
  "1 Datei": "1 file",
  "{n} Dateien": "{n} files",
  "Kommt an … {percent}": "Arriving … {percent}",
  "Ordner zeigen": "Show folder",
  "Der Ordner nimmt nichts an": "The folder takes nothing",
  "Ordner prüfen": "Check folder",
  // Why a folder does not work.
  "Dieser Ordner geht nicht, weil von dort Programme starten können. Bitte einen eigenen Ordner für Dateien vom Handy wählen.":
    "This folder does not work because programs can start from it. Please choose a folder of its own for files from the phone.",
  "Netzwerkordner und Verknüpfungen gehen hier nicht. Bitte einen Ordner auf diesem PC wählen.": "Network folders and links do not work here. Please choose a folder on this PC.",
  "Dieses Laufwerk kann nicht festhalten, dass Dateien von außen kommen. Bitte einen Ordner auf einem anderen Laufwerk wählen.":
    "This drive cannot note that files come from outside. Please choose a folder on another drive.",
  "Dieser Ordner ist gerade nicht erreichbar.": "This folder cannot be reached right now.",
  "EmberDeck kann gerade nicht prüfen, ob von dort Programme starten. Bitte gleich noch einmal versuchen.":
    "EmberDeck cannot check right now whether programs start from there. Please try again in a moment.",
  // The card's settings.
  "Fotos und Dateien": "Photos and files",
  "Alles vom Handy kommt in diesen Ordner. EmberDeck öffnet nichts davon.": "Everything from your phone goes into this folder. EmberDeck opens none of it.",
  "Mitteilungen erlaubst du beim Gerät unter „Rechte“ mit „Mitteilungen dieses Handys zeigen“.": "Allow notifications for the device under “Rights” with “Show this phone's notifications”.",
  "Dateien erlaubst du beim Gerät unter „Rechte“ mit „Dateien an den PC senden“.": "Allow files for the device under “Rights” with “Send files to the PC”.",
};

for (const [german, english] of Object.entries(enPhone)) if (!(german in en)) en[german] = english;
