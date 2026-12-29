// English texts of sending photos and files from a phone or tablet to the PC (remote/send). Loaded with that part: importing this
// module adds its texts to the catalog in en.ts (never replacing one there). The whole sentences stand in contract-upload too and
// are the same in the Android app.
import { en } from "./en";

export const enSend: Record<string, string> = {
  "„{name}“ ist am PC im Ordner „{folder}“.": "“{name}” is on the PC in the folder “{folder}”.",
  "{n} Dateien sind am PC im Ordner „{folder}“.": "{n} files are on the PC in the folder “{folder}”.",
  "Alles ist am PC angekommen.": "Everything has arrived on the PC.",
  "Verbindung unterbrochen. Geht von selbst weiter.": "Connection interrupted. It continues by itself.",
  "Geht zu Hause im WLAN von selbst weiter.": "It continues by itself on your Wi-Fi at home.",
  "Dieses Gerät darf keine Dateien senden. Am PC unter „Handy & Tablet“ einschalten.": "This device may not send files. Turn it on at the PC under “Phone & tablet”.",
  "„{name}“ ist größer als 4 GB.": "“{name}” is larger than 4 GB.",
  "Am PC ist nicht genug Platz frei.": "There is not enough free space on the PC.",
  "Am PC unter Einstellungen → Handy & Tablet einen anderen Ordner wählen.": "On the PC, choose another folder under Settings → Phone & tablet.",
  "„{name}“ lässt sich auf dem Handy nicht lesen.": "“{name}” cannot be read on the phone.",
  "„{name}“ wurde nicht gesendet.": "“{name}” was not sent.",
  "{saved} von {total} sind angekommen. Wähle die übrigen noch einmal aus.": "{saved} of {total} have arrived. Choose the rest again.",
  "Die {total} Dateien sind nicht angekommen. Wähle sie noch einmal aus.": "The {total} files have not arrived. Choose them again.",
  "Die Datei ist nicht angekommen. Wähle sie noch einmal aus.": "The file has not arrived. Choose it again.",
  // ---- The sheet's own words ----
  "{n} Dateien wurden nicht gesendet.": "{n} files were not sent.",
  "Lass EmberDeck offen und den Bildschirm an, bis alles da ist.": "Keep EmberDeck open and the screen on until everything has arrived.",
  "Schon am PC": "Already on the PC",
  "Der PC ist gerade beschäftigt. Geht gleich weiter.": "The PC is busy right now. It continues in a moment.",
  "Wird gesendet": "Sending",
  "{done} von {n} gesendet": "{done} of {n} sent",
  "Angekommen": "Arrived",
  "Nicht gesendet": "Not sent",
  "Nicht alles gesendet": "Not everything was sent",
  "Unterbrochen": "Interrupted",
  "Geht zu Hause weiter": "Continues at home",
  "Wird gespeichert": "Saving",
  "Größer als 4 GB": "Larger than 4 GB",
  "Nicht lesbar": "Not readable",
  "{sent} von {total}": "{sent} of {total}",
  "Dateien": "Files",
  "Alles landet am PC in einem eigenen Ordner.": "Everything goes into a folder of its own on the PC.",
  "Im WLAN gehen Dateien unverschlüsselt zum PC.": "On Wi-Fi, files go to the PC unencrypted.",
  "Noch mal": "Again",
  "Alle noch mal": "Send all again",
  "Alle abbrechen": "Cancel all",
  "„{name}“ abbrechen": "Cancel “{name}”",
  "„{name}“ noch mal senden": "Send “{name}” again",
  "An den PC senden: {state}": "Send to the PC: {state}",
  "Auswählen": "Choose",
};

for (const [german, english] of Object.entries(enSend)) if (!(german in en)) en[german] = english;
