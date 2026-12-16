// English texts of the Android app in the PC's interface (Android app plan, lane L3): the USB assistant's step
// "EmberDeck-App", the app's marks in the device centre and its codes in "Es klappt nicht?". Loaded with those parts, not with
// the start (bundleBudget.ts): importing this module adds its texts to the catalog in en.ts (never replacing one there);
// every module that shows one of them imports it (src/i18n.test.ts checks that).
import { en } from "./en";

export const enAppPc: Record<string, string> = {
  // ---- The USB assistant's step "EmberDeck-App" (dialogs/RemoteUsb.tsx, RemoteUsbApp.tsx) ----
  "EmberDeck-App": "EmberDeck app",
  "Stattdessen im Browser öffnen": "Open in the browser instead",
  "Stattdessen die EmberDeck-App verwenden": "Use the EmberDeck app instead",
  "App installieren": "Install app",
  "App aktualisieren": "Update app",
  "Öffnen und koppeln": "Open and pair",
  "Wird installiert …": "Installing …",
  "Wird aktualisiert …": "Updating …",
  "Installiert (Version {version}).": "Installed (version {version}).",
  "Eine neuere Version ({shipped}) liegt bereit.": "A newer version ({shipped}) is ready.",
  "Sie ist neuer als die mitgelieferte.": "It is newer than the one that comes with EmberDeck.",
  "Die EmberDeck-App ist noch nicht auf dem Handy.": "The EmberDeck app is not on the phone yet.",
  "Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich nach dem Vergleichscode: erst bestätigen, wenn er auf beiden Bildschirmen gleich ist.":
    "The app is open on the phone. When it pairs, the PC asks for the comparison code in a moment: confirm only when it is the same on both screens.",
  "Andere EmberDeck-App vom Handy entfernen?": "Remove the other EmberDeck app from the phone?",
  "Die Kopplung auf dem Handy geht dabei verloren.": "The pairing on the phone is lost with it.",
  "Entfernen und neu installieren": "Remove and install again",
  "Andere App entfernen und neu installieren": "Remove the other app and install again",
  "„{name}“ ist per USB verbunden.": "“{name}” is connected over USB.",
  "App automatisch aktualisieren": "Update the app automatically",
  "Hängt das Handy am Kabel und ist die App älter als die mitgelieferte, spielt EmberDeck die neue Version auf. Ohne Kabel ändert sich nichts.":
    "When the phone is on the cable and the app is older than the one that comes with EmberDeck, EmberDeck installs the new version. Without the cable nothing changes.",

  "Die App ist installiert.": "The app is installed.",
  "Eine neuere Version liegt bereit.": "A newer version is ready.",
  "Die App ließ sich nicht öffnen. Am Handy die App von Hand starten oder es erneut versuchen.": "The app could not be opened. Start the app by hand on the phone, or try again.",
  "Handy {n}": "Phone {n}",
  "Handy für die App wählen": "Choose the phone for the app",
  "Mehrere Handys hängen am Kabel. Welches Handy ist gemeint?": "Several phones are on the cable. Which phone is meant?",
  "Andere EmberDeck-App von „{name}“ entfernen?": "Remove the other EmberDeck app from “{name}”?",
  "Die App ließ sich nicht entfernen.": "The app could not be removed.",
  // ---- Device bar and device line (devices/DeviceBar.tsx, UsbSection.tsx) ----
  "per USB (App)": "over USB (app)",
  "WLAN (App, unverschlüsselt)": "Wi-Fi (app, unencrypted)",

  // ---- "Es klappt nicht?" (dialogs/RemoteTroubleshoot.tsx, troubleshootRules.ts) ----
  // The host's three app checks (RemoteChecks, lane L2) in the cable's list.
  "EmberDeck-App auf dem Handy": "EmberDeck app on the phone",
  "Letzte App-Installation": "Last app installation",
  "Start der App": "App start",
  "Die EmberDeck-App (Android)": "The EmberDeck app (Android)",
  "Installation, Start oder Anzeige der App am Handy; die App nennt Codes wie E-APP-UNREACHABLE.": "Installing, starting or showing the app on the phone; the app names codes like E-APP-UNREACHABLE.",
  "Die EmberDeck-App": "The EmberDeck app",
  "Code in der App (falls sie einen zeigt)": "Code in the app (if it shows one)",
  "Kein Code": "No code",
  "Kein Handy am Kabel. Erst das Handy per Kabel verbinden und zulassen.": "No phone on the cable. Connect the phone with the cable and allow it first.",
  "App installiert.": "App installed.",
  "Die App ließ sich nicht installieren.": "The app could not be installed.",
  "Die EmberDeck-App ist noch nicht auf dem Handy": "The EmberDeck app is not on the phone yet",
  "Am Kabel hängt ein Handy ohne die App. EmberDeck kann sie selbst installieren; am Handy kann dabei eine Abfrage erscheinen.":
    "A phone without the app is on the cable. EmberDeck can install it itself; the phone may ask for confirmation.",
  "Code der App nachsehen": "Look up the app's code",
  "Zeigt die App einen Code wie E-APP-UNREACHABLE, ihn unter „Fehlermeldung mit Code“ wählen. Sonst helfen die Prüfungen am PC weiter unten, oder das Handy im Browser verbinden.":
    "If the app shows a code like E-APP-UNREACHABLE, choose it under “Fehlermeldung mit Code” (error message with code). Otherwise the checks on the PC below help, or connect the phone in the browser.",

  // ---- The app's codes (devices/appCodes.ts) ----
  "Die App-Datei fehlt": "The app file is missing",
  "Diese EmberDeck-Installation enthält die Android-App nicht oder die Datei ist beschädigt. EmberDeck neu installieren, oder das Handy vorerst im Browser verbinden.":
    "This EmberDeck installation does not contain the Android app, or the file is damaged. Install EmberDeck again, or connect the phone in the browser for now.",
  "Das Handy erlaubt keine Installation per USB": "The phone does not allow installing over USB",
  "Xiaomi, Redmi und Poco: Entwickleroptionen → „Über USB installieren“ einschalten. Samsung: Einstellungen → Sicherheit und Datenschutz → „Auto Blocker“ ausschalten. Dann erneut installieren.":
    "Xiaomi, Redmi and Poco: turn on Developer options → “Install via USB”. Samsung: turn off Settings → Security and privacy → “Auto Blocker”. Then install again.",
  "Google Play Protect hat die Installation abgelehnt": "Google Play Protect refused the installation",
  "Am Handy bei der Abfrage „Trotzdem installieren“ wählen, oder in den Entwickleroptionen „Über USB installierte Apps überprüfen“ ausschalten. Dann erneut installieren.":
    "On the phone choose “Install anyway” when asked, or turn off “Verify apps over USB” in the developer options. Then install again.",
  "Eine andere EmberDeck-App ist installiert": "A different EmberDeck app is installed",
  "Auf dem Handy ist schon eine EmberDeck-App mit anderer Signatur. Sie lässt sich nicht überschreiben; sie muss erst entfernt werden. Die Kopplung auf dem Handy geht dabei verloren.":
    "The phone already has an EmberDeck app with another signature. It cannot be overwritten; it has to be removed first. The pairing on the phone is lost with it.",
  "Das Handy hat ein zu altes Android": "The phone's Android is too old",
  "Die App braucht Android 10 oder neuer. Dieses Handy lässt sich im Browser verbinden.": "The app needs Android 10 or newer. This phone can be connected in the browser.",
  "Auf dem Handy ist zu wenig Speicher frei": "The phone is low on storage",
  "Am Handy etwas Speicher freigeben (die App braucht wenig, die Installation aber Platz). Dann erneut installieren.":
    "Free some storage on the phone (the app is small, but installing needs room). Then install again.",
  "Am Handy kam keine Bestätigung": "The phone gave no confirmation",
  "Manche Handys fragen vor der Installation nach. Das Display einschalten, die Abfrage bestätigen und erneut installieren.":
    "Some phones ask before installing. Turn the screen on, confirm the question and install again.",
  "Die Installation ist fehlgeschlagen": "The installation failed",
  "Android hat die App nicht installiert und keinen genaueren Grund genannt. Kabel prüfen und erneut versuchen, sonst im Browser verbinden.":
    "Android did not install the app and gave no closer reason. Check the cable and try again, otherwise connect in the browser.",
  "Die App erreicht den PC nicht": "The app cannot reach the PC",
  "Weder über das Kabel noch über das WLAN kam eine Antwort. Kabel und USB-Weiterleitung prüfen, und ob Handy und PC im selben WLAN sind.":
    "There was no answer over the cable or over Wi-Fi. Check the cable and the USB forwarding, and whether phone and PC are on the same Wi-Fi.",
  "Am Kabel antwortet nicht dieser PC": "Not this PC on the cable",
  "Am Kabel hat etwas geantwortet, das sich nicht als dieser PC ausweisen konnte – etwa weil das Gerät am PC entfernt wurde oder eine andere App den Port belegt. Die App im USB-Assistenten mit „Öffnen und koppeln“ neu koppeln; hilft das nicht, andere Apps mit eigenem Server am Handy schließen.":
    "Something answered on the cable that could not prove to be this PC – for example because the device was removed on the PC, or another app holds the port. Pair the app again with “Open and pair” in the USB assistant; if that does not help, close other apps with a server of their own on the phone.",
  "EmberDeck hat die Seite abgelehnt": "EmberDeck refused the page",
  "EmberDeck am PC hat die Seite der App mit einem Fehler beantwortet, etwa weil die gespeicherte Adresse nicht mehr passt. Die App im USB-Assistenten mit „Öffnen und koppeln“ neu öffnen; die Prüfungen nennen den Grund am PC.":
    "EmberDeck on the PC answered the app's page with an error, for example because the stored address no longer fits. Open the app again with “Open and pair” in the USB assistant; the checks name the reason on the PC.",
  "Die Android-WebView ist zu alt": "The Android WebView is too old",
  "Im Play Store „Android System WebView“ (und Chrome) aktualisieren, dann die App neu öffnen.": "Update “Android System WebView” (and Chrome) in the Play Store, then open the app again.",
  "Die Anzeige der App ist abgestürzt": "The app's display crashed",
  "Die App einmal schließen und neu öffnen. Kommt es wieder vor, die Android-WebView im Play Store aktualisieren.":
    "Close the app once and open it again. If it happens again, update the Android WebView in the Play Store.",
};

for (const [german, english] of Object.entries(enAppPc)) if (!(german in en)) en[german] = english;
