// English for the 0.34 remote access over a private VPN ("Fernzugriff"): the settings section (dialogs/
// RemoteAccessSettings.tsx), its place in the settings window and search, the pairing dialog's address choice and the
// help's VPN steps (dialogs/troubleshootRules.ts). Only the PC's lazy parts show them, so like en-remote-pc.ts this
// catalog loads with those parts (never with the start, bundleBudget.ts): importing it adds its texts to the catalog in
// en.ts (never replacing one there), and every module that shows one of them imports it (src/i18n.test.ts).
import { en } from "./en";

export const enVpn34: Record<string, string> = {
  // ---- Settings window and search (SettingsDialog.tsx, settingsSearch.ts) ----
  "Fernzugriff": "Remote access",
  "Unterwegs über ein privates VPN wie Tailscale": "On the road through a private VPN such as Tailscale",
  "Zugriff über VPN erlauben": "Allow access over VPN",
  // ---- The section (RemoteAccessSettings.tsx) ----
  "Dein EmberDeck von unterwegs": "Your EmberDeck on the road",
  "Mit einem privaten VPN erreichst du EmberDeck auch außerhalb deines WLANs, zum Beispiel unterwegs mit mobilen Daten. EmberDeck unterstützt dafür Tailscale: Du installierst es selbst auf PC und Handy, beide melden sich mit demselben Konto an, und nur deine eigenen Geräte sehen sich.":
    "With a private VPN you reach EmberDeck outside your Wi-Fi as well, for example on the road with mobile data. EmberDeck supports Tailscale for this: you install it yourself on the PC and the phone, both sign in with the same account, and only your own devices see each other.",
  "Was es nicht ist": "What it is not",
  "Keine Portweiterleitung im Router, kein offener Zugang ins Internet und keine Cloud von EmberDeck. EmberDeck installiert und steuert Tailscale nicht; es erkennt nur dessen Netzwerkadapter.":
    "No port forwarding in the router, no open access from the internet and no cloud of EmberDeck's. EmberDeck neither installs nor controls Tailscale; it only recognises its network adapter.",
  "So richtest du es ein": "How to set it up",
  "Einrichtung des Fernzugriffs": "Setting up remote access",
  "Tailscale auf dem PC installieren und anmelden.": "Install Tailscale on the PC and sign in.",
  "Tailscale für Windows": "Tailscale for Windows",
  "Tailscale auf dem Handy installieren und mit demselben Konto anmelden.": "Install Tailscale on the phone and sign in with the same account.",
  "Für Android": "For Android",
  "Für iPhone und iPad": "For iPhone and iPad",
  "Hier „Zugriff über VPN erlauben“ einschalten und die Firewall für VPN freigeben.": "Turn on “Allow access over VPN” here and allow the firewall for VPN.",
  "Das Handy einmal über die VPN-Adresse koppeln.": "Pair the phone once over the VPN address.",
  "Unter „Gerät koppeln“ die Adresse „Über VPN“ wählen. Die EmberDeck-App lernt die Adresse für unterwegs über das USB-Kabel von selbst.":
    "Under “Pair device”, choose the address “Over VPN”. The EmberDeck app learns its address for on the road over the USB cable by itself.",
  "Tailscale ist für private Nutzung kostenlos – Bedingungen auf der Tailscale-Website.": "Tailscale is free for personal use – terms on the Tailscale website.",
  "An: Geräte in deinem privaten VPN dürfen sich verbinden – mit denselben Rechten wie im WLAN.": "On: devices in your private VPN may connect – with the same rights as on Wi-Fi.",
  "Aus: kein Zugang über das VPN. Standard.": "Off: no access over the VPN. Default.",
  "Bereit. Geräte in deinem VPN können sich verbinden.": "Ready. Devices in your VPN can connect.",
  "Tailscale ist am PC nicht verbunden.": "Tailscale is not connected on the PC.",
  "Am PC ist kein Tailscale-Adapter zu finden.": "No Tailscale adapter can be found on the PC.",
  "Der Tailscale-Adapter hat noch keine Adresse.": "The Tailscale adapter has no address yet.",
  "Die Firewall-Freigabe für VPN fehlt.": "The firewall rule for VPN is missing.",
  "Die VPN-Adresse des PCs hat sich geändert.": "The PC's VPN address has changed.",
  "Adresse für unterwegs": "Address for on the road",
  "Stand des Fernzugriffs": "State of remote access",
  "Tailscale-Adapter gefunden": "Tailscale adapter found",
  "Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden.": "Tailscale is installed but not connected. Open Tailscale on the PC and sign in.",
  "Auf diesem PC ist kein Tailscale-Adapter zu finden. Tailscale installieren (Schritt 1).": "No Tailscale adapter can be found on this PC. Install Tailscale (step 1).",
  "VPN-Adresse vorhanden": "VPN address present",
  "Adresse des PCs im VPN: {address}": "The PC's address in the VPN: {address}",
  "Noch keine Adresse im VPN. Tailscale am PC anmelden.": "No address in the VPN yet. Sign in to Tailscale on the PC.",
  "Firewall-Freigabe für VPN": "Firewall rule for VPN",
  "Angelegt: nur Geräte aus dem VPN, nur Port {port}, nur EmberDeck.": "Created: only devices from the VPN, only port {port}, only EmberDeck.",
  "Fehlt. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für Adressen aus dem VPN.":
    "Missing. Windows asks once for administrator rights; the rule only applies to addresses from the VPN.",
  "Windows hat die Freigabe nicht erlaubt. Erneut „Freigeben“ wählen und die Abfrage mit „Ja“ bestätigen.": "Windows did not allow the rule. Choose “Allow” again and confirm the prompt with “Yes”.",
  "Freigabe für VPN entfernen": "Remove the rule for VPN",
  "Firewall für VPN freigeben": "Allow the firewall for VPN",
  "Zugang über VPN aktiv": "Access over VPN active",
  "EmberDeck nimmt Verbindungen über die VPN-Adresse an.": "EmberDeck accepts connections over the VPN address.",
  "Aus: „Zugriff über VPN erlauben“ ist ausgeschaltet.": "Off: “Allow access over VPN” is turned off.",
  "Selbsttest über die VPN-Adresse": "Self-test over the VPN address",
  "EmberDeck antwortet über seine VPN-Adresse.": "EmberDeck answers over its VPN address.",
  "EmberDeck antwortet nicht über seine VPN-Adresse. Tailscale am PC neu verbinden, EmberDeck neu starten und erneut prüfen.":
    "EmberDeck does not answer over its VPN address. Reconnect Tailscale on the PC, restart EmberDeck and check again.",
  "Noch nicht geprüft. „Verbindung prüfen“ wählen.": "Not checked yet. Choose “Check connection”.",
  "wird geprüft …": "checking …",
  "Privat": "Private",
  "Öffentlich": "Public",
  "Netzwerkprofil des VPN-Adapters in Windows: {profile}. Die Freigabe für VPN gilt nur für private und öffentliche Netzwerke.":
    "Network profile of the VPN adapter in Windows: {profile}. The rule for VPN only applies to private and public networks.",
  "Netzwerkprofil des VPN-Adapters in Windows: {profile}. Für den Fernzugriff ist das in Ordnung.":
    "Network profile of the VPN adapter in Windows: {profile}. That is fine for remote access.",
  "Verbindung prüfen": "Check connection",
  "Gerät über VPN koppeln": "Pair a device over VPN",
  "Erweitert: Tailscale-Name (MagicDNS)": "Advanced: Tailscale name (MagicDNS)",
  "Tailscale-Name des PCs": "The PC's Tailscale name",
  "Name übernehmen": "Apply name",
  "Name entfernen": "Remove name",
  "Den Namen so eingeben, wie ihn die Tailscale-App beim PC zeigt; er endet auf „.ts.net“.": "Enter the name as the Tailscale app shows it for the PC; it ends in “.ts.net”.",
  "Optional. Steht in der Tailscale-App beim PC. EmberDeck nimmt dann auch Aufrufe über diesen Namen an; ohne Namen gilt nur die VPN-Adresse.":
    "Optional. The Tailscale app shows it for the PC. EmberDeck then also accepts requests by this name; without a name only the VPN address counts.",
  "Tailscale-Name übernommen.": "Tailscale name applied.",
  "Tailscale-Name entfernt.": "Tailscale name removed.",
  "Firewall-Freigabe für VPN angelegt.": "Firewall rule for VPN created.",
  "Firewall-Freigabe für VPN nicht angelegt: Windows hat nicht zugestimmt.": "Firewall rule for VPN not created: Windows did not agree.",
  "Firewall-Freigabe für VPN entfernt.": "Firewall rule for VPN removed.",
  "Gut zu wissen": "Good to know",
  "Der PC muss eingeschaltet sein und EmberDeck laufen.": "The PC must be on and EmberDeck running.",
  "Am Handy muss die VPN-App verbunden bleiben. Handys erlauben nur ein VPN zur selben Zeit.": "The VPN app must stay connected on the phone. Phones allow only one VPN at a time.",
  "Unterwegs verbraucht EmberDeck mobile Daten, solange die Seite offen ist.": "On the road, EmberDeck uses mobile data while its page is open.",
  "Browser merken sich die Kopplung je Adresse: Über die VPN-Adresse einmal neu koppeln. Die EmberDeck-App behält ihre Kopplung.":
    "Browsers keep the pairing per address: pair once more over the VPN address. The EmberDeck app keeps its pairing.",
  "EmberDeck nutzt hier kein HTTPS. Die Verbindung verschlüsselt das VPN.": "EmberDeck does not use HTTPS here. The VPN encrypts the connection.",
  "Ein Gerät darf unterwegs genau das, was es zu Hause darf. Rechte änderst du unter Geräte & Layouts.": "A device may do on the road exactly what it may do at home. You change rights under Devices & layouts.",
  // ---- Handy & Tablet points to it (RemoteSettings.tsx) ----
  "Von unterwegs verbinden: Fernzugriff": "Connect from the road: remote access",
  // ---- The pairing dialog (devices/PairDialog.tsx) ----
  "Adresse im QR-Code": "Address in the QR code",
  "Über WLAN": "Over Wi-Fi",
  "Über VPN": "Over VPN",
  "Ein Handy oder Tablet über dein privates VPN verbinden.": "Connect a phone or tablet through your private VPN.",
  "Am Handy muss das VPN (zum Beispiel Tailscale) verbunden sein. Browser merken sich die Kopplung je Adresse: über diese Adresse einmal koppeln.":
    "The VPN (for example Tailscale) must be connected on the phone. Browsers keep the pairing per address: pair once over this address.",
  // ---- "Es klappt nicht?" over the VPN (dialogs/troubleshootRules.ts, RemoteTroubleshoot.tsx) ----
  "Unterwegs (VPN)": "On the road (VPN)",
  "iPhone und iPad verbinden sich per WLAN oder unterwegs per VPN, nicht per Kabel.": "iPhone and iPad connect over Wi-Fi or, on the road, over VPN – not over a cable.",
  "Tailscale-Adapter": "Tailscale adapter",
  "Netzwerkprofil des VPN-Adapters": "VPN adapter's network profile",
  "Server im VPN": "Server in the VPN",
  "Server antwortet über VPN": "Server answers over VPN",
  "Fernzugriff öffnen": "Open remote access",
  "Fernzugriff einschalten": "Turn on remote access",
  "Unter „Fernzugriff“ „Zugriff über VPN erlauben“ einschalten.": "Under “Remote access”, turn on “Allow access over VPN”.",
  "Tailscale am PC installieren": "Install Tailscale on the PC",
  "EmberDeck findet keinen Tailscale-Adapter. Tailscale für Windows installieren und anmelden; der Bereich „Fernzugriff“ verlinkt die offizielle Seite.":
    "EmberDeck finds no Tailscale adapter. Install Tailscale for Windows and sign in; the “Remote access” section links the official page.",
  "Tailscale am PC verbinden": "Connect Tailscale on the PC",
  "Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden; danach geht es von selbst weiter.":
    "Tailscale is installed but not connected. Open Tailscale on the PC and sign in; then it goes on by itself.",
  "Tailscale-Anmeldung prüfen": "Check the Tailscale sign-in",
  "Der Tailscale-Adapter hat noch keine Adresse. In Tailscale am PC anmelden und kurz warten.": "The Tailscale adapter has no address yet. Sign in to Tailscale on the PC and wait a moment.",
  "Windows hat die Firewall-Freigabe für VPN nicht erlaubt": "Windows did not allow the firewall rule for VPN",
  "Die Windows-Abfrage wurde abgelehnt oder geschlossen. Erneut freigeben und die Abfrage mit „Ja“ bestätigen.": "The Windows prompt was declined or closed. Allow it again and confirm the prompt with “Yes”.",
  "Firewall-Freigabe für VPN fehlt": "Firewall rule for VPN missing",
  "Ohne sie erreicht kein Gerät aus dem VPN den PC. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für Adressen aus dem VPN.":
    "Without it no device from the VPN reaches the PC. Windows asks once for administrator rights; the rule only applies to addresses from the VPN.",
  "Firmennetz am VPN-Adapter": "Company network on the VPN adapter",
  "Windows führt den Tailscale-Adapter als Firmennetz (Domäne). Die Firewall-Freigabe für VPN gilt nur für private und öffentliche Netzwerke.":
    "Windows lists the Tailscale adapter as a company network (domain). The firewall rule for VPN only applies to private and public networks.",
  "Fernzugriff läuft nicht": "Remote access is not running",
  "Der Zugang über das VPN nimmt gerade nichts an. Den Grund nennt „Fernzugriff“.": "Access over the VPN accepts nothing right now. “Remote access” names the reason.",
  "Server antwortet nicht über die VPN-Adresse": "Server does not answer over the VPN address",
  "EmberDeck erreicht sich selbst nicht über seine VPN-Adresse. Tailscale am PC neu verbinden, EmberDeck neu starten und erneut prüfen.":
    "EmberDeck does not reach itself over its VPN address. Reconnect Tailscale on the PC, restart EmberDeck and check again.",
  "VPN am Handy prüfen": "Check the VPN on the phone",
  "Tailscale am Handy eingeschaltet und mit demselben Konto angemeldet wie am PC? Handys erlauben nur ein VPN gleichzeitig: ein anderes VPN am Handy ausschalten.":
    "Is Tailscale on the phone turned on and signed in with the same account as on the PC? Phones allow only one VPN at a time: turn off another VPN on the phone.",
  "Über die VPN-Adresse koppeln": "Pair over the VPN address",
  "Browser merken sich die Kopplung je Adresse. Unter „Gerät koppeln“ die Adresse „Über VPN“ wählen und einmal neu koppeln. Die EmberDeck-App lernt die Adresse über das USB-Kabel.":
    "Browsers keep the pairing per address. Under “Pair device”, choose the address “Over VPN” and pair once more. The EmberDeck app learns the address over the USB cable.",
  "Handy und PC im selben Heimnetz? Kein Gäste-WLAN und keine „AP-Isolation“ im Router; bei Mesh-WLAN mit mehreren Netzen beide am selben Router. Ein VPN, das allen Verkehr umleitet, an PC und Handy ausschalten und am Handy WLAN statt mobiler Daten nutzen. Für unterwegs gibt es „Fernzugriff“.":
    "Phone and PC in the same home network? No guest Wi-Fi and no “AP isolation” in the router; with mesh Wi-Fi and several networks, both on the same router. Turn off a VPN that redirects all traffic on PC and phone, and use Wi-Fi instead of mobile data on the phone. For the road there is “Remote access”.",
  "Der Fernzugriff läuft gerade nicht, deshalb gibt es keine VPN-Adresse.": "Remote access is not running right now, so there is no VPN address.",
};

for (const [german, english] of Object.entries(enVpn34)) if (!(german in en)) en[german] = english;
