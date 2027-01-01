// English texts of the web app on iPhone and iPad (0.36): the way to the Home Screen (remote/homeSteps.tsx, also in the PC's
// pairing dialog), the photo of the PC's code and what the page says while the PC is away. Loaded with those parts: importing
// this module adds its texts to the catalog in en.ts (never replacing one there); every module that shows one of them imports
// it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enWebapp: Record<string, string> = {
  // ---- The last line of the device's menu (remote/DeviceSheet.tsx) ----
  "Karten änderst du am PC unter Handy & Tablet → {device}: Tippe auf eine Karte und dann auf „Einstellen“.": "You change cards on the PC under Phone & tablet → {device}: tap a card, then “Configure”.",
  // ---- The switch for "it worked" after a tap (remote/WorkedRow.tsx) ----
  "Bestätigung nach dem Tippen": "Confirmation after a tap",
  "Sagt kurz, dass es geklappt hat, zum Beispiel „… wird gestartet“. Fehler siehst du immer.": "Briefly says that it worked, for example “Starting …”. You always see errors.",
  // ---- The way to the Home Screen: Apple's own names, looked up in one place (remote/homeSteps.tsx) ----
  "So startet EmberDeck wie eine App.": "EmberDeck then opens like an app.",
  "Tippe unten auf **…** und dann auf **Teilen**.": "Tap **…** at the bottom, then **Share**.",
  "Tippe auf **…** und dann auf **Teilen**.": "Tap **…**, then **Share**.",
  "Kein **…** da? Dann tippe gleich auf **Teilen**.": "No **…** there? Then tap **Share** right away.",
  "Tippe unten auf **Teilen**.": "Tap **Share** at the bottom.",
  "Tippe oben auf **Teilen**.": "Tap **Share** at the top.",
  "Tippe auf **Teilen**, meist neben der Adresse.": "Tap **Share**, usually beside the address.",
  "Scrolle nach unten und wähle **Zum Home-Bildschirm**.": "Scroll down and choose **Add to Home Screen**.",
  "Tippe auf **Mehr anzeigen**, dann auf **Zum Home-Bildschirm**.": "Tap **View More**, then **Add to Home Screen**.",
  "Kein **Mehr anzeigen** da? Dann scrolle nach unten.": "No **View More** there? Then scroll down.",
  "Fehlt der Eintrag? Tippe ganz unten auf **Aktionen bearbeiten**.": "Is it missing? Tap **Edit Actions** at the very bottom.",
  "Lass **Als Web-App öffnen** an und tippe auf **Hinzufügen**.": "Leave **Open as Web App** on and tap **Add**.",
  "Tippe auf **Hinzufügen**.": "Tap **Add**.",
  "Steht dort **Als Web-App öffnen**, lass es an.": "If it says **Open as Web App**, leave it on.",
  "Öffne **EmberDeck** auf dem Home-Bildschirm.": "Open **EmberDeck** from the Home Screen.",
  "Am einfachsten geht es in **Safari**.": "It is easiest in **Safari**.",
  "Schon hinzugefügt? Dann öffne **EmberDeck** auf dem Home-Bildschirm.": "Added already? Then open **EmberDeck** from the Home Screen.",
  "EmberDeck ging im Browser auf. Lösche das Symbol und füge es noch einmal hinzu. Lass dabei **Als Web-App öffnen** an.": "EmberDeck opened in the browser. Delete the icon and add it once more. Leave **Open as Web App** on this time.",
  // ---- While the PC is away (remote/ConnectionState.tsx) ----
  "Ist der PC an und wach?": "Is the PC on and awake?",
  "Ist dieses Gerät im selben WLAN wie der PC?": "Is this device on the same Wi-Fi as the PC?",
  "Hat der PC eine neue Adresse? Dann lösche dieses EmberDeck-Symbol und kopple am PC neu (Einstellungen → Handy & Tablet → Gerät koppeln).": "Does the PC have a new address? Then delete this EmberDeck icon and pair again on the PC (Settings → Phone & tablet → Pair a device).",
  // ---- The photo of the PC's code ----
  "QR-Code fotografieren": "Photograph the QR code",
  "oder eintippen": "or type it",
  "Fotografiere am PC das Quadrat im Rahmen.": "Photograph the framed square on the PC.",
  "Auf dem Foto ist kein QR-Code. Er ist das Quadrat neben dem Code.": "There is no QR code on the photo. It is the square beside the code.",
  "Immer noch kein QR-Code. Geh näher heran.": "Still no QR code. Move closer.",
  "Das ist nicht der Code von EmberDeck. Fotografiere den, den der PC gerade zeigt.": "This is not EmberDeck's code. Photograph the one the PC is showing right now.",
  "Dieser Code gehört zu einer anderen Adresse. Lösche dieses EmberDeck-Symbol und scanne den Code mit der Kamera-App.": "This code belongs to another address. Delete this EmberDeck icon and scan the code with the Camera app.",
  "Dieser Code gehört zu einer anderen Adresse. Scanne ihn mit der Kamera-App.": "This code belongs to another address. Scan it with the Camera app.",
  "Das Bild ließ sich nicht öffnen.": "The picture could not be opened.",
};

for (const [german, english] of Object.entries(enWebapp)) if (!(german in en)) en[german] = english;
