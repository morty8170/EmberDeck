// English texts of the setup's steps "Welches Gerät?", "Wie verbinden?" and "Per USB-Kabel verbinden"
// (onboarding/DeviceStep.tsx, onboarding/Setup.tsx). Loaded with the setup, not with the start (bundleBudget.ts):
// importing this module adds its texts to the catalog in en.ts (never replacing one there). The device kinds and the
// step titles show outside the setup too; they stay in en-remote.ts.
import { en } from "./en";

export const enSetupDevice: Record<string, string> = {
  "Wähle das Gerät, das du verbinden möchtest. Danach zeigt EmberDeck den passenden Weg.": "Choose the device you want to connect. EmberDeck then shows the way that fits.",
  "Ein Android-Gerät verbindet sich über das WLAN, das USB-Kabel oder beides.": "An Android device connects over the Wi-Fi, the USB cable or both.",
  "Per USB-Kabel verbinden": "Connect by USB cable",
  "Schalte die USB-Verbindung ein und schließe das Android-Gerät mit einem Datenkabel an. Den Rest erledigt EmberDeck.": "Switch on the USB connection and plug in the Android device with a data cable. EmberDeck does the rest.",
  "Android-Handy oder -Tablet": "Android phone or tablet",
  "Zum Beispiel Samsung Galaxy, Google Pixel oder Xiaomi. Per WLAN oder USB-Kabel.": "For example Samsung Galaxy, Google Pixel or Xiaomi. Over Wi-Fi or USB cable.",
  "Verbindet sich über das WLAN.": "Connects over the Wi-Fi.",
  "Mit iPadOS. Verbindet sich über das WLAN.": "With iPadOS. Connects over the Wi-Fi.",
  "iPhone und iPad verbinden sich nur über das WLAN: Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel (es gibt dort kein adb).": "iPhone and iPad connect over the Wi-Fi only: Apple gives web pages like this one no connection over the USB cable (there is no adb on them).",
  "Ohne Auswahl geht es mit dem WLAN weiter.": "Without a choice, the setup goes on with the Wi-Fi.",
  "Kabellos. Handy und PC müssen im selben WLAN sein.": "Wireless. Phone and PC must be on the same Wi-Fi.",
  "USB-Kabel": "USB cable",
  "Geht auch ohne gemeinsames WLAN, etwa im Gäste-Netz. Braucht USB-Debugging am Handy.": "Works without a shared Wi-Fi too, for example on a guest network. Needs USB debugging on the phone.",
  "Erst per WLAN koppeln, dann zusätzlich das Kabel einrichten.": "Pair over the Wi-Fi first, then set up the cable as well.",
  "WLAN und USB-Kabel": "Wi-Fi and USB cable",
  "Empfohlen ist das WLAN: Es braucht kein Kabel und keine Entwickleroptionen. Das Kabel hilft, wenn Handy und PC nicht im selben WLAN sind.": "The Wi-Fi is recommended: it needs no cable and no developer options. The cable helps when phone and PC are not on the same Wi-Fi.",
  "Gerätetyp": "Device type",
  "Nicht gewählt": "Not chosen",
};

for (const [german, english] of Object.entries(enSetupDevice)) if (!(german in en)) en[german] = english;
