// English for "Es klappt nicht?" (dialogs/RemoteTroubleshoot.tsx, rules in dialogs/troubleshootRules.ts): the PC's help
// when a phone or tablet does not connect. Loaded with the dialog, not with the start (bundleBudget.ts): importing this
// module adds its texts to the catalog in en.ts (never replacing one there). The same rules apply (src/i18n.test.ts
// imports it as well). The texts of the entry buttons and of the hint in "Handy & Tablet" stay in en.ts: they show before
// the dialog is loaded.
import { en } from "./en";

export const enTroubleshoot: Record<string, string> = {
  // ---- Dialog ----
  "Hilfe, wenn sich ein Handy oder Tablet nicht verbindet.": "Help when a phone or tablet does not connect.",
  "Hilft nichts davon? EmberDeck erstellt einen Bericht ohne persönliche Daten.": "None of this helps? EmberDeck creates a report without personal data.",
  "Wie ist das Gerät verbunden?": "How is the device connected?",
  "USB-Kabel (Android)": "USB cable (Android)",
  "Was siehst du am Handy?": "What do you see on the phone?",
  "Code am Handy": "Code on the phone",
  "Code wählen …": "Choose a code …",
  "Start der Seite": "Start of the page",
  "Abweisung durch den PC": "Refused by the PC",
  "Prüfungen starten": "Start the checks",
  "Erst auswählen, was du am Handy siehst.": "First choose what you see on the phone.",
  "Erst den Code wählen.": "First choose the code.",
  "EmberDeck prüft …": "EmberDeck is checking …",
  "{done} von {all} Prüfungen fertig": "{done} of {all} checks done",
  "Prüfungen": "Checks",
  "Ergebnis der Prüfungen": "Results of the checks",
  "Die Prüfungen ließen sich nicht starten. Die Schritte beruhen nur auf dem Stand von Handy & Tablet.":
    "The checks could not be started. The steps are based on the phone & tablet status only.",
  "Am PC haben die Prüfungen nichts gefunden. Die Ursache liegt dann eher am Handy oder im Netz.":
    "The checks found nothing on the PC. The cause is then more likely on the phone or in the network.",
  "Keine bekannte Ursache gefunden.": "No known cause found.",
  "Andere Auswahl": "Choose differently",
  "Bitte prüfen": "Please check",
  "Der Server läuft gerade nicht im Heimnetz, deshalb gibt es keine Adresse.": "The server is not running on the home network right now, so there is no address.",
  "Für einen kurzen Code „Kopplung neu starten“ wählen.": "For a short code, choose “Restart pairing”.",
  // ---- Symptoms ----
  "Zugriff verweigert": "Access denied",
  "Schwarzer oder leerer Bildschirm": "Black or empty screen",
  "Seite lädt nicht / Zeitüberschreitung": "Page does not load / timeout",
  "Fehlermeldung mit Code": "Error message with a code",
  "Kopplung läuft ab oder wird abgelehnt": "Pairing expires or is refused",
  "Handy wird am PC nicht erkannt (Kabel)": "The PC does not recognise the phone (cable)",
  "Der Browser zeigt „403“ oder „Zugriff verweigert“.": "The browser shows “403” or “Access denied”.",
  "Das Handy nennt einen Code wie E-BOOT-ERROR.": "The phone names a code such as E-BOOT-ERROR.",
  // ---- Actions ----
  "Netzwerkadapter wählen": "Choose network adapter",
  "Kopplung neu starten": "Restart pairing",
  "USB-Assistent öffnen": "Open the USB assistant",
  "Zur Einstellung": "Go to the setting",
  "Neue Kopplung gestartet.": "New pairing started.",
  "{all} Prüfungen · {issues} mit Befund": "{all} checks · {issues} with a finding",
  // ---- Checks ----
  "Netzwerkprofil": "Network profile",
  "Blockierende Firewall-Regeln": "Blocking firewall rules",
  "Virtueller Adapter": "Virtual adapter",
  "Server im Heimnetz": "Server on the home network",
  "Server antwortet": "Server answers",
  "Handy am Kabel": "Phone on the cable",
  "USB-Weiterleitung": "USB forwarding",
  "Anfrage vom Handy": "Request from the phone",
  "Start der Handy-Seite": "Start of the phone page",
  "Hinweis": "Note",
  "prüft …": "checking …",
  // ---- Steps ----
  "Handy & Tablet einschalten": "Switch on phone & tablet",
  "Gerade nimmt EmberDeck keine Geräte an. Unter „Handy & Tablet“ die Nutzungsart „Handy & Tablet“ oder „Beides“ wählen und den Schalter einschalten.":
    "EmberDeck does not accept devices right now. Under “Phone & tablet”, choose the usage “Phone & tablet” or “Both” and switch it on.",
  "iPhone und iPad nur per WLAN": "iPhone and iPad over Wi-Fi only",
  "Apple erlaubt keine Verbindung per USB-Kabel zu einer Webseite. iPhone und iPad im selben WLAN wie den PC verbinden.":
    "Apple allows no USB cable connection to a web page. Connect the iPhone or iPad to the same Wi-Fi as the PC.",
  "Netzwerk in Windows auf „Privat“ stellen": "Set the network to “Private” in Windows",
  "Windows führt dieses Netzwerk als „Öffentlich“. Dort öffnet EmberDeck keinen Zugang. Ist es dein Heimnetz: in Windows unter „Eigenschaften“ des Netzwerks das Profil auf „Privat“ stellen.":
    "Windows lists this network as “Public”. EmberDeck opens no access there. If it is your home network: in Windows, set the profile to “Private” in the network's “Properties”.",
  "Windows erkennt das Netzwerk vielleicht noch. Kurz warten oder das Profil in Windows unter „Eigenschaften“ des Netzwerks auf „Privat“ stellen.":
    "Windows may still be identifying the network. Wait a moment or set the profile to “Private” in the network's “Properties” in Windows.",
  "Die Windows-Abfrage wurde abgelehnt oder geschlossen. Erneut freigeben und die Abfrage mit „Ja“ bestätigen. Ohne Administratorrechte legt ein Administrator die Freigabe an.":
    "The Windows prompt was declined or closed. Allow it again and confirm the prompt with “Yes”. Without administrator rights, an administrator adds the rule.",
  "Firewall-Freigabe prüfen": "Check the firewall rule",
  "EmberDeck konnte die Regel nicht lesen. In Windows unter „Windows-Sicherheit → Firewall- & Netzwerkschutz → Zugriff von App durch Firewall zulassen“ nachsehen, ob „EmberDeck Remote Display“ für private Netzwerke erlaubt ist.":
    "EmberDeck could not read the rule. In Windows, check under “Windows Security → Firewall & network protection → Allow an app through firewall” that “EmberDeck Remote Display” is allowed for private networks.",
  "Eine Firewall-Regel blockiert EmberDeck": "A firewall rule blocks EmberDeck",
  "In der Windows-Firewall steht eine Regel, die eingehende Verbindungen zu EmberDeck oder seinem Port sperrt. In „Windows Defender Firewall mit erweiterter Sicherheit“ unter „Eingehende Regeln“ die sperrende Regel suchen und deaktivieren. Steht dort „Alle eingehenden Verbindungen blocken“, das für private Netzwerke ausschalten.":
    "The Windows Firewall has a rule that blocks incoming connections to EmberDeck or its port. In “Windows Defender Firewall with Advanced Security”, find the blocking rule under “Inbound Rules” and disable it. If “Block all incoming connections” is set, turn it off for private networks.",
  "Andere Firewall prüfen": "Check the other firewall",
  "Ein anderes Sicherheitsprogramm hat eine eigene Firewall. EmberDeck sieht deren Regeln nicht. Dort eingehende Verbindungen für EmberDeck (TCP-Port {port}) im Heimnetz erlauben.":
    "Another security program has its own firewall. EmberDeck cannot see its rules. Allow incoming connections for EmberDeck (TCP port {port}) on the home network there.",
  "Falscher Netzwerkadapter": "Wrong network adapter",
  "Der Server benutzt einen virtuellen Adapter (zum Beispiel Hyper-V, WSL, Docker oder VPN). Dort erreicht ihn das Handy nicht. Den Adapter des WLANs oder LANs wählen.":
    "The server uses a virtual adapter (for example Hyper-V, WSL, Docker or VPN). The phone cannot reach it there. Choose the Wi-Fi or LAN adapter.",
  "Mehrere Netzwerke am PC": "Several networks on the PC",
  "Der PC hängt in mehreren Netzen, und EmberDeck hat selbst eines gewählt. Den Adapter wählen, der im selben Netz wie das Handy ist, dann neu koppeln.":
    "The PC is on several networks, and EmberDeck chose one by itself. Choose the adapter that is on the same network as the phone, then pair again.",
  "Kein WLAN oder LAN gefunden": "No Wi-Fi or LAN found",
  "EmberDeck findet keine private Adresse eines echten Netzwerkadapters. Den PC mit dem Heimnetz verbinden; eine über einen Hyper-V-Switch geteilte Netzwerkkarte erkennt EmberDeck nicht.":
    "EmberDeck finds no private address of a real network adapter. Connect the PC to the home network; a network card shared through a Hyper-V switch is not recognised.",
  "Adresse des PCs geändert": "The PC's address changed",
  "Gekoppelte Geräte suchen den PC noch unter der alten Adresse. Auf dem iPhone oder iPad das EmberDeck-Symbol löschen und neu koppeln; dauerhaft hilft eine feste Adresse für den PC im Router.":
    "Paired devices still look for the PC at the old address. On the iPhone or iPad, delete the EmberDeck icon and pair again; a fixed address for the PC in the router helps for good.",
  "Port belegt oder reserviert": "Port in use or reserved",
  "Ein anderes Programm benutzt den Port, oder Windows hat ihn reserviert. Wird er frei, geht es von selbst weiter. Sonst in den Einstellungen „Freien Port nehmen“ wählen, die Firewall erneut freigeben und alle Geräte neu koppeln.":
    "Another program uses the port, or Windows reserved it. Once it is free, EmberDeck goes on by itself. Otherwise choose “Use a free port” in the settings, allow the firewall again and pair all devices again.",
  "Server läuft nicht": "Server not running",
  "Der Server nimmt im Heimnetz gerade nichts an. Den Grund nennt „Handy & Tablet“.": "The server accepts nothing on the home network right now. “Phone & tablet” names the reason.",
  "Server antwortet nicht über die WLAN-Adresse": "Server does not answer at its Wi-Fi address",
  "EmberDeck erreicht sich selbst nicht über seine Adresse im Heimnetz. Ein Sicherheitsprogramm kann das verhindern. EmberDeck neu starten und erneut prüfen.":
    "EmberDeck cannot reach itself at its address on the home network. A security program can prevent this. Restart EmberDeck and check again.",
  "Android-Werkzeug (adb) nicht bereit": "Android tool (adb) not ready",
  "Ohne adb erreicht das Handy den PC nicht über das Kabel. Unter „Handy & Tablet → Per USB (Android)“ das Werkzeug laden oder den adb-Ordner neu wählen. Läuft ein anderes adb (zum Beispiel Android Studio), dieses beenden.":
    "Without adb the phone cannot reach the PC over the cable. Under “Phone & tablet → Over USB (Android)”, load the tool or choose the adb folder again. If another adb runs (for example Android Studio's), close it.",
  "USB-Verbindung ist aus": "USB connection is off",
  "Im USB-Assistenten „USB-Verbindung erlauben“ einschalten. Fehlt das Android-Werkzeug, lädt EmberDeck es dann von Google; der Schalter nennt Größe und Lizenzbedingungen.":
    "Switch on “Allow the USB connection” in the USB assistant. If the Android tool is missing, EmberDeck then loads it from Google; the switch names the size and the licence terms.",
  "Kein Handy am Kabel erkannt": "No phone found on the cable",
  "Ein Datenkabel benutzen (ein reines Ladekabel reicht nicht), am Handy Entwickleroptionen und „USB-Debugging“ einschalten und einen anderen USB-Anschluss versuchen.":
    "Use a data cable (a charging-only cable is not enough), switch on developer options and “USB debugging” on the phone and try another USB port.",
  "USB-Treiber prüfen": "Check the USB driver",
  "Manche Hersteller brauchen einen eigenen USB-Treiber, zum Beispiel Samsung. Der USB-Assistent verlinkt die Treiberseiten.":
    "Some makers need their own USB driver, for example Samsung. The USB assistant links to the driver pages.",
  "Das Handy fragt, ob es USB-Debugging von diesem PC zulässt. Dort „Zulassen“ tippen (am besten „Immer von diesem Computer zulassen“). Kam keine Frage: das Kabel kurz trennen und wieder einstecken.":
    "The phone asks whether to allow USB debugging from this PC. Tap “Allow” there (best with “Always allow from this computer”). No question came: unplug the cable briefly and plug it in again.",
  "Handy am Kabel antwortet nicht": "Phone on the cable does not answer",
  "adb meldet das Handy als offline. Das Kabel trennen und wieder einstecken, sonst „USB-Debugging“ am Handy aus- und wieder einschalten.":
    "adb reports the phone as offline. Unplug the cable and plug it in again, otherwise switch “USB debugging” off and on again on the phone.",
  "Nur per USB-Kabel": "USB cable only",
  "Das Handy ist per kabellosem Debugging verbunden. EmberDeck nutzt dafür nur das Kabel: Datenkabel einstecken.":
    "The phone is connected through wireless debugging. EmberDeck uses only the cable for this: plug in a data cable.",
  "USB-Weiterleitung fehlt": "USB forwarding missing",
  "Die Weiterleitung vom Handy zum PC steht nicht. EmberDeck richtet sie von selbst neu ein; hilft das nicht, das Kabel kurz trennen und wieder einstecken.":
    "The forwarding from the phone to the PC is not in place. EmberDeck sets it up again by itself; if that does not help, unplug the cable briefly and plug it in again.",
  "USB-Weiterleitung auch im WLAN des Handys erreichbar": "USB forwarding also reachable from the phone's Wi-Fi",
  "Das Android-Werkzeug des Handys kann die Weiterleitung nicht auf das Handy selbst beschränken. Solange das Kabel steckt, erreichen Geräte im WLAN des Handys den Anschluss von EmberDeck. Gekoppelte Geräte bleiben durch ihren Schlüssel geschützt, aber Kopplungsversuche und Prüfungen können gebremst werden. Das Handy auf eine neuere Android-Version aktualisieren oder sein WLAN ausschalten, solange es per Kabel verbunden ist.":
    "The phone's Android tools cannot limit the forwarding to the phone itself. While the cable is plugged in, devices in the phone's Wi-Fi reach EmberDeck's port. Paired devices stay protected by their key, but pairing attempts and checks can be slowed down. Update the phone to a newer Android version, or switch its Wi-Fi off while it is connected by cable.",
  "Vom Handy kam nichts an": "Nothing arrived from the phone",
  "Adresse von Hand eintippen": "Type the address by hand",
  "Der Browser hat die Seite als Aufruf aus einer anderen App gemeldet. Das lässt EmberDeck zum Schutz nicht zu. Von Hand in die Adresszeile eingetippt klappt es.":
    "The browser reported the page as a call from another app. EmberDeck does not allow that, for protection. Typed into the address bar by hand, it works.",
  "Adresse genau so eintippen": "Type the address exactly",
  "Die Adresse kam in anderer Form an als erwartet (zum Beispiel ein anderer Name für den PC). Die Adresse genau so eintippen, wie EmberDeck sie zeigt.":
    "The address arrived in another form than expected (for example another name for the PC). Type the address exactly as EmberDeck shows it.",
  "Seite direkt öffnen": "Open the page directly",
  "Die Anfrage kam von einer anderen Seite. Die Adresse direkt in die Adresszeile eintippen, nicht aus einer anderen Seite heraus öffnen. Browser-Erweiterungen oder ein Proxy am Handy können das ebenfalls auslösen.":
    "The request came from another page. Type the address directly into the address bar instead of opening it from another page. Browser extensions or a proxy on the phone can cause this too.",
  "Nicht mit diesem PC gekoppelt": "Not paired with this PC",
  "Das Gerät ist mit diesem PC nicht (mehr) gekoppelt: entfernt, abgelaufen oder nie gekoppelt. Neu koppeln.": "The device is not (or no longer) paired with this PC: removed, expired or never paired. Pair again.",
  "Anmeldung passt nicht": "Sign-in does not match",
  "Der Schlüssel des Handys passt nicht zum PC, etwa nach einer Neuinstallation oder auf einem anderen PC. Neu koppeln.":
    "The phone's key does not match the PC, for example after a reinstallation or on another PC. Pair again.",
  "Zu viele Versuche": "Too many attempts",
  "Der PC bremst nach vielen Versuchen in kurzer Zeit. Eine Minute warten, dann die Seite am Handy neu laden.":
    "The PC slows down after many attempts in a short time. Wait a minute, then reload the page on the phone.",
  "PC nimmt keine weitere Verbindung an": "The PC accepts no further connection",
  "Es sind schon sehr viele Verbindungen offen (höchstens 16). Seiten auf anderen Geräten schließen, kurz warten und neu laden.":
    "Very many connections are already open (at most 16). Close pages on other devices, wait a moment and reload.",
  "Fehler beim Start der Seite (E-BOOT-ERROR)": "Error while starting the page (E-BOOT-ERROR)",
  "Seite kam nicht rechtzeitig (E-BOOT-TIMEOUT)": "Page did not arrive in time (E-BOOT-TIMEOUT)",
  "Die Dateien der Seite kamen nicht vollständig an. Meist ist die Verbindung schwach oder hängt. Näher an den Router gehen, die Seite neu laden.":
    "The page's files did not arrive completely. Usually the connection is weak or stuck. Move closer to the router and reload the page.",
  "Browser zu alt (E-BROWSER-OLD)": "Browser too old (E-BROWSER-OLD)",
  "Oberfläche lud nicht (E-LOAD-…)": "Interface did not load (E-LOAD-…)",
  "Die Seite begann, aber ihre Oberfläche kam nicht an. Die Seite neu laden. Bleibt es so, ist die Verbindung unzuverlässig: WLAN prüfen.":
    "The page started, but its interface did not arrive. Reload the page. If it stays like this, the connection is unreliable: check the Wi-Fi.",
  "PC schickt keine Daten (E-INIT-TIMEOUT)": "The PC sends no data (E-INIT-TIMEOUT)",
  "Die Verbindung steht, aber der PC hat nicht geantwortet. Am Handy „Neu verbinden“ tippen. Hat der PC gerade erst gestartet, kurz warten. Bleibt es so, EmberDeck am PC neu starten.":
    "The connection is up, but the PC did not answer. Tap “Connect again” on the phone. If the PC has just started, wait a moment. If it stays like this, restart EmberDeck on the PC.",
  "Vom Handy kommt nichts am PC an": "Nothing from the phone reaches the PC",
  "Die Anfrage des Handys erreicht den PC nicht. Meist liegt es am Netz: Gäste-WLAN, Isolation im Router oder ein anderes Netz.":
    "The phone's request does not reach the PC. Usually it is the network: a guest Wi-Fi, isolation in the router or another network.",
  "Netz prüfen": "Check the network",
  // Its text (with the way to "Fernzugriff", 0.34) is in en-vpn34.ts.
  "Auf das USB-Kabel wechseln": "Switch to the USB cable",
  "Ein Android-Handy verbindet sich auch per USB-Kabel, ganz ohne WLAN.": "An Android phone also connects over a USB cable, without any Wi-Fi.",
  "Ein Android-Handy verbindet sich auch per USB-Kabel, ganz ohne WLAN. Im USB-Assistenten „USB-Verbindung erlauben“ einschalten.":
    "An Android phone also connects over a USB cable, without any Wi-Fi. Switch on “Allow the USB connection” in the USB assistant.",
  "Die Adresse genau so in die Adresszeile des Browsers eintippen, wie EmberDeck sie zeigt, und mit dem kurzen Code koppeln.":
    "Type the address into the browser's address bar exactly as EmberDeck shows it, and pair with the short code.",
  "Seite am Handy neu laden": "Reload the page on the phone",
  "Die Seite am Handy neu laden. Erscheint ein Hinweis mit Code, diesen hier als „Fehlermeldung mit Code“ wählen.":
    "Reload the page on the phone. If a notice with a code appears, choose it here as “Error message with a code”.",
  "Browser aktualisieren": "Update the browser",
  "Neu koppeln": "Pair again",
  "Beide Codes gelten 10 Minuten und nur einmal. Eine neue Kopplung starten und den neuen Code benutzen.":
    "Both codes are valid for 10 minutes and only once. Start a new pairing and use the new code.",
  "Vergleichscode am PC bestätigen": "Confirm the comparison code on the PC",
  "Zeigt das Handy einen Vergleichscode, fragt der PC in einem eigenen Windows-Fenster nach. Es liegt manchmal hinter anderen Fenstern. Dort den gleichen Code bestätigen.":
    "When the phone shows a comparison code, the PC asks in a Windows window of its own. It sometimes lies behind other windows. Confirm the same code there.",
  "iPhone und iPad: über den Home-Bildschirm": "iPhone and iPad: through the Home Screen",
  "Auf iPhone und iPad EmberDeck erst zum Home-Bildschirm hinzufügen und von dort öffnen. Dann den QR-Code am PC fotografieren oder den kurzen Code eintippen. Im Browser gekoppelt bleibt die Kopplung nicht erhalten.":
    "On iPhone and iPad, first add EmberDeck to the Home Screen and open it from there. Then photograph the QR code on the PC or type the short code. A pairing made in the browser does not last.",
  "Safari warnt vor der Seite": "Safari warns about the page",
  "Warnt Safari, dass die Verbindung nicht sicher ist? Im Heimnetz gibt es kein HTTPS, deshalb ist das bei dieser Adresse normal. Dort trotzdem fortfahren, in fremden Netzen nicht.":
    "Does Safari warn that the connection is not secure? There is no HTTPS on the home network, so this is normal for this address. Continue anyway there, but not on other people's networks.",
  "PC wach halten": "Keep the PC awake",
  "Schläft der PC oder ist er im Energiesparmodus, kann das Handy ihn nicht erreichen. Den PC wecken; das Handy verbindet sich dann von selbst.":
    "When the PC sleeps or is in power saving mode, the phone cannot reach it. Wake the PC; the phone then connects by itself.",
  "Code wählen": "Choose the code",
  "Den Code wählen, den das Handy zeigt. Ohne Code helfen die Prüfungen am PC weiter unten.": "Choose the code the phone shows. Without a code, the PC's checks below help.",
  "Die App sucht den PC noch unter der alten Adresse. Stecke das Handy einmal per USB-Kabel an und öffne die App: Dann bekommt sie die neue. Dauerhaft hilft eine feste Adresse für den PC im Router.":
    "The app still looks for the PC at the old address. Plug the phone in with a USB cable once and open the app: it then gets the new one. A fixed address for the PC in the router helps for good.",
  "Die App hat den PC über das Kabel nicht erreicht. Das Handy entsperren und im USB-Assistenten noch einmal „Öffnen und koppeln“ wählen.":
    "The app did not reach the PC over the cable. Unlock the phone and choose “Open and pair” again in the USB assistant.",
  "Das Handy hat die App nicht geöffnet": "The phone did not open the app",
  "Das Handy entsperren und im USB-Assistenten noch einmal „Öffnen und koppeln“ wählen. Hilft das nicht, die App dort neu installieren.":
    "Unlock the phone and choose “Open and pair” again in the USB assistant. If that does not help, install the app again there.",
  "Auf Android die EmberDeck-App nutzen": "Use the EmberDeck app on Android",
  "Ein neues Android-Gerät verbindet sich über die App, nicht im Browser. Der USB-Assistent installiert und koppelt sie einmal per Kabel; danach läuft sie im WLAN.":
    "A new Android device connects through the app, not in the browser. The USB assistant installs and pairs it once over the cable; after that it runs over Wi-Fi.",
  "Das Handy per USB-Kabel anstecken und im USB-Assistenten „Öffnen und koppeln“ wählen. Die Kopplung gilt 2 Minuten und nur einmal; danach neu öffnen.":
    "Plug the phone in with a USB cable and choose “Open and pair” in the USB assistant. The pairing is valid for 2 minutes and only once; open it again after that.",
  "Die Seite ist angekommen, aber ihr Start ist im Browser gescheitert. Die Seite neu laden. Hilft das nicht: den Browser aktualisieren und Werbeblocker oder Datensparmodus für die Seite ausschalten.":
    "The page arrived, but its start failed in the browser. Reload the page. If that does not help: update the browser and turn off ad blockers or data saver for the page.",
  "Dem Browser fehlt, was die Seite braucht. Ein iPhone oder iPad braucht iOS bzw. iPadOS 17 oder neuer; lässt es sich darauf nicht aktualisieren, kann es EmberDeck nicht anzeigen. Andere Geräte brauchen Chrome 122 oder neuer.":
    "The browser lacks what the page needs. An iPhone or iPad needs iOS or iPadOS 17 or later; if it cannot be updated to that, it cannot show EmberDeck. Other devices need Chrome 122 or later.",
  "Bleibt die Seite ganz leer, startet sie im Browser gar nicht. Den Browser aktualisieren.": "If the page stays completely empty, it does not start in the browser at all. Update the browser.",
};

for (const [german, english] of Object.entries(enTroubleshoot)) if (!(german in en)) en[german] = english;
