// English texts of the setup's phone and tablet steps ("Welches Gerät?", "Danach ohne Kabel" and "Wach halten":
// onboarding/DeviceStep.tsx, NetworkStep.tsx, PairPage.tsx, KeepAwakeStep.tsx, Setup.tsx). Loaded with the setup, not with
// the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there). The
// step titles that show outside the setup too stay in en-remote.ts, the pairing's own texts stand in en-pair35.ts.
import { en } from "./en";

export const enSetupDevice: Record<string, string> = {
  "Wähle das Gerät, das du verbinden möchtest. Danach zeigt EmberDeck den passenden Weg.": "Choose the device you want to connect. EmberDeck then shows you how.",
  "USB-Kabel": "USB cable",
  "USB-Kabel und WLAN": "USB cable and Wi-Fi",
  "Gerätetyp": "Device type",
  "Nicht gewählt": "Not chosen",
  "App später einrichten": "Set up the app later",
  "Danach ohne Kabel": "Then without the cable",
  "Die App verbindet sich über dein WLAN mit diesem PC. Hier siehst du, ob das Netzwerk dafür bereit ist.":
    "The app connects to this PC over your Wi-Fi. Here you see whether the network is ready for it.",
  "Ich nutze nur das Kabel": "I only use the cable",
  "„{name}“ ist bereit. Du kannst das Kabel abziehen.": "“{name}” is ready. You can unplug the cable.",
  "„{name}“ kennt die WLAN-Adresse noch nicht: Steck das Gerät noch einmal an und öffne die App.": "“{name}” does not know the Wi-Fi address yet: plug the device in once more and open the app.",
  "Die EmberDeck-App hält den Bildschirm selbst an. Hier stehen Tipps für den Dauerbetrieb.": "The EmberDeck app keeps the screen on by itself. Here are tips for running all day.",
  "Die App hält den Bildschirm an": "The app keeps the screen on",
  "Solange die App mit dem PC verbunden ist, bleibt der Bildschirm an, am Kabel und im WLAN.": "While the app is connected to the PC, the screen stays on, both on the cable and over Wi-Fi.",
  "Ist der PC länger als drei Minuten weg, darf sich das Gerät sperren. So läuft sein Akku nicht leer.": "Once the PC has been gone for more than three minutes, the device may lock. That way its battery does not run empty.",
  "Am Gerät musst du dafür nichts einstellen.": "You do not need to change anything on the device.",
  "So kommt niemand aus Versehen aus der App.": "This way nobody leaves the app by accident.",
};

for (const [german, english] of Object.entries(enSetupDevice)) if (!(german in en)) en[german] = english;
