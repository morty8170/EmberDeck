// English texts of what the phone page shows in a browser on Android only (remote/AndroidApp.tsx): the way to the EmberDeck
// app. Loaded with that part, never on an iPhone or iPad or in the app: importing this module adds its texts to the
// catalog in en.ts (never replacing one there).
import { en } from "./en";

export const enAppBrowser: Record<string, string> = {
  "Auf Android läuft EmberDeck als App. Der PC installiert sie einmal per USB-Kabel, danach läuft sie kabellos im WLAN.":
    "On Android, EmberDeck runs as an app. The PC installs it once over the USB cable; after that it works over Wi-Fi.",
  "Am PC: Einstellungen → Handy & Tablet → „Gerät koppeln“ → „Android“.": "On the PC: Settings → Phone & tablet → “Pair a device” → “Android”.",
  "Das Handy mit einem USB-Datenkabel anstecken. Der PC führt dich durch den Rest.": "Plug the phone in with a USB data cable. The PC guides you through the rest.",
  "Die App öffnet sich und koppelt sich mit dem PC.": "The app opens and pairs with the PC.",
  "Diese Seite kannst du schließen.": "You can close this page.",
  "Kein Android-Gerät? Mit Code koppeln": "Not an Android device? Pair with a code",
  "Dieses Gerät ist nicht mehr mit dem PC gekoppelt.": "This device is no longer paired with the PC.",
  "Der Link für unterwegs war abgelaufen oder schon benutzt. Öffne die Seite im WLAN und tippe noch einmal auf „Auch unterwegs nutzen“.":
    "The link for the road had expired or was used already. Open the page on Wi-Fi and tap “Use on the road too” once more.",
  "Für Android gibt es die EmberDeck-App: Vollbild, und der Bildschirm bleibt an. Einrichten am PC: „Gerät koppeln“ → „Android“.":
    "There is an EmberDeck app for Android: full screen, and the screen stays on. Set it up on the PC: “Pair a device” → “Android”.",
};

for (const [german, english] of Object.entries(enAppBrowser)) if (!(german in en)) en[german] = english;
