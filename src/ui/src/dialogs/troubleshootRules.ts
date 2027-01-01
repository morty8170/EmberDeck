// "Es klappt nicht?" (help on the PC for "Handy & Tablet", plan 3.2): the rules that turn what the person sees on the
// phone (the symptom, perhaps a code read off the phone) and what the PC knows (the automatic diagnosis's checks, the
// server's refusals, the phones' start reports, the USB assistant's last opening, the status) into an ordered list of
// concrete steps. Pure functions without the interface, so every combination is testable (troubleshootRules.test.ts).
// Texts are German (msg) and translated where shown; codes and parameters come from remote/diagnostics.ts and never
// carry an address or a name. What the PC cannot see (a guest network, client isolation, another program's firewall
// rules) is never claimed as found: it comes as "bitte prüfen" (`verify`) with a short way to check.
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import "../locales/en-vpn34";
import type { RemoteStatus } from "../commands";
import { appCodeInfo, appOf, isAppClient, isAppCode, type AppCode } from "../devices/appCodes";
import { msg } from "../i18n";
import { BOOT_CODES, type BootCode } from "../remote/bootCodes";
import { REMOTE_REFUSAL_CODES, type RemoteCheckCode, type RemoteCheckId, type RemoteDiagnosticCheck, type RemoteRefusalCode } from "../remote/diagnostics";

/** What the person sees on the phone, in the order the dialog offers it. */
export const SYMPTOMS = ["refused", "blank", "timeout", "code", "app", "pairing", "usb-not-found", "pc-silent"] as const;
export type Symptom = (typeof SYMPTOMS)[number];
export type TroubleDevice = "android" | "iphone" | "ipad";
/** "vpn": on the road over the remote access's private VPN ("Fernzugriff"). */
export type TroubleVia = "wlan" | "usb" | "vpn";

export const symptomLabels: Record<Symptom, string> = {
  refused: msg("Zugriff verweigert"),
  blank: msg("Schwarzer oder leerer Bildschirm"),
  timeout: msg("Seite lädt nicht / Zeitüberschreitung"),
  code: msg("Fehlermeldung mit Code"),
  app: msg("Die EmberDeck-App (Android)"),
  pairing: msg("Kopplung läuft ab oder wird abgelehnt"),
  "usb-not-found": msg("Handy wird am PC nicht erkannt (Kabel)"),
  "pc-silent": msg("PC antwortet nicht"),
};
export const symptomDetails: Partial<Record<Symptom, string>> = {
  refused: msg("Der Browser zeigt „403“ oder „Zugriff verweigert“."),
  code: msg("Das Handy nennt einen Code wie E-BOOT-ERROR."),
  app: msg("Installation, Start oder Anzeige der App am Handy; die App nennt Codes wie E-APP-UNREACHABLE."),
};

/** The codes a phone can show: its start codes (bootCodes.ts) and the server's refusal codes (on the refusal page). */
export const BOOT_CODE_LIST: readonly BootCode[] = Object.values(BOOT_CODES);
export const REFUSAL_CODE_LIST: readonly RemoteRefusalCode[] = REMOTE_REFUSAL_CODES;
const isBootCode = (code: string | null | undefined): code is BootCode => !!code && (BOOT_CODE_LIST as readonly string[]).includes(code);
const isRefusalCode = (code: string | null | undefined): code is RemoteRefusalCode => !!code && (REFUSAL_CODE_LIST as readonly string[]).includes(code);

/** The way the person can act on a step right in the dialog (each an existing command or window event). An Android device
 * pairs only through the EmberDeck app over the cable, so its steps lead to the USB assistant, never to an address or a QR
 * code for a browser (a page paired in the browser before works on). "usb-show"
 * leads to the USB assistant, also while the cable is off: it is switched on only there, on the switch that says what
 * EmberDeck then loads from Google and under which licence (R37: that switch is the consent; the help never switches it
 * on, since the PC decides only then whether adb is missing). "settings" leads to the part of "Handy & Tablet" the step
 * names. */
export type TroubleAction = "firewall" | "network" | "adapter" | "usb-show" | "pair" | "address" | "retry" | "settings"
  | "app-install" | "app-remove" | "vpn-firewall" | "vpn-settings";
export const actionLabels: Record<TroubleAction, string> = {
  // The remote access over a private VPN: its own firewall rule and its own section.
  "vpn-firewall": msg("Firewall für VPN freigeben"),
  "vpn-settings": msg("Unterwegs-Einstellungen öffnen"),
  firewall: msg("Firewall freigeben"),
  network: msg("Netzwerk in Windows öffnen"),
  adapter: msg("Netzwerkadapter wählen"),
  "usb-show": msg("USB-Assistent öffnen"),
  pair: msg("Kopplung neu starten"),
  address: msg("Adresse zum Abtippen anzeigen"),
  retry: msg("Erneut prüfen"),
  settings: msg("Einstellungen öffnen"),
  "app-install": msg("App installieren"),
  "app-remove": msg("Andere App entfernen und neu installieren"),
};
/** Where the help was opened: the dialog never offers a button that only leads to where the person already is
 * (settings: it goes to the named part instead; setup: the setup's own steps; pairdialog: the pairing that is open). */
export type TroublePlace = "settings" | "setup" | "pairdialog" | "devicecenter";
/** "settings" while "Handy & Tablet" is open already: it shows the named part. */
export const settingsHereLabel = msg("Zur Einstellung");

export interface TroubleStep {
  /** Stable name of the step (tests, keys); never shown. */
  id: string;
  title: string;
  detail: string;
  action?: TroubleAction;
  /** The PC cannot see it: "bitte prüfen". */
  verify?: boolean;
  /** The phone on the cable a step is about (the app's steps); missing: the dialog asks, when several are on the cable. */
  serial?: string;
  /** Order: lower first (the PC's own blockers before the network, the network before the phone, guesses last). */
  rank: number;
}

export interface TroubleInput {
  symptom: Symptom;
  /** The code read off the phone (symptom "code"; a start code or a refusal code). */
  code?: string | null;
  device?: TroubleDevice;
  via: TroubleVia;
  status: RemoteStatus;
  /** For "recent" refusals and phone reports (ms since 1970; default: now). */
  now?: number;
}

/** A refusal counts as part of this problem for an hour, a phone's start report for a day. */
export const REFUSAL_RECENT_MS = 60 * 60 * 1000;
export const REPORT_RECENT_MS = 24 * 60 * 60 * 1000;

/** The checks the dialog shows live, by the connection (USB checks only for the cable, network checks only for Wi-Fi). */
export const WLAN_CHECKS: readonly RemoteCheckId[] = ["network-profile", "firewall-rule", "firewall-blocking", "adapter-choice", "adapter-virtual", "listener-lan", "port-free", "self-reach-lan", "phone-reached", "phone-boot"];
export const USB_CHECKS: readonly RemoteCheckId[] = ["usb-adb", "usb-device", "usb-reverse", "app-installed", "app-install", "app-start", "phone-reached", "phone-boot"];
export const VPN_CHECKS: readonly RemoteCheckId[] = ["vpn-adapter", "vpn-profile", "vpn-firewall", "vpn-listener", "vpn-self-reach", "phone-reached", "phone-boot"];
export const checksFor = (via: TroubleVia) => (via === "usb" ? USB_CHECKS : via === "vpn" ? VPN_CHECKS : WLAN_CHECKS);

export const checkLabels: Record<RemoteCheckId, string> = {
  "network-profile": msg("Netzwerkprofil"),
  "firewall-rule": msg("Firewall-Freigabe"),
  "firewall-blocking": msg("Blockierende Firewall-Regeln"),
  "adapter-choice": msg("Netzwerkadapter"),
  "adapter-virtual": msg("Virtueller Adapter"),
  "listener-lan": msg("Server im Heimnetz"),
  "port-free": msg("Port"),
  "self-reach-lan": msg("Server antwortet"),
  "usb-adb": msg("Android-Werkzeug (adb)"),
  "usb-device": msg("Handy am Kabel"),
  "usb-reverse": msg("USB-Weiterleitung"),
  "phone-reached": msg("Anfrage vom Handy"),
  "phone-boot": msg("Start der Handy-Seite"),
  // The EmberDeck app on an Android phone at the cable (host: RemoteChecks, lane L2).
  "app-installed": msg("EmberDeck-App auf dem Handy"),
  "app-install": msg("Letzte App-Installation"),
  "app-start": msg("Start der App"),
  // The remote access over a private VPN (host: Checks/VpnChecks.cs).
  "vpn-adapter": msg("Tailscale-Adapter"),
  "vpn-profile": msg("Netzwerkprofil des VPN-Adapters"),
  "vpn-firewall": msg("Firewall-Freigabe für VPN"),
  "vpn-listener": msg("Server im VPN"),
  "vpn-self-reach": msg("Server antwortet über VPN"),
};
export const stateLabels = {
  ok: msg("in Ordnung"), warn: msg("Hinweis"), fail: msg("Problem"), unknown: msg("nicht geprüft"), running: msg("prüft …"),
} as const;

const s = (id: string, rank: number, title: string, detail: string, extra: Partial<TroubleStep> = {}): TroubleStep => ({ id, rank, title, detail, ...extra });

// ---- The steps, one per cause (German, translated where shown) ----
const STEPS = {
  turnOn: (r: number) => s("turn-on", r, msg("Handy & Tablet einschalten"),
    msg("Gerade nimmt EmberDeck keine Geräte an. Unter „Handy & Tablet“ die Nutzungsart „Handy & Tablet“ oder „Beides“ wählen und den Schalter einschalten."), { action: "settings" }),
  iosWlanOnly: (r: number) => s("ios-wlan-only", r, msg("iPhone und iPad nur per WLAN"),
    msg("Apple erlaubt keine Verbindung per USB-Kabel zu einer Webseite. iPhone und iPad im selben WLAN wie den PC verbinden.")),
  profilePublic: (r: number) => s("profile-public", r, msg("Netzwerk in Windows auf „Privat“ stellen"),
    msg("Windows führt dieses Netzwerk als „Öffentlich“. Dort öffnet EmberDeck keinen Zugang. Ist es dein Heimnetz: in Windows unter „Eigenschaften“ des Netzwerks das Profil auf „Privat“ stellen."), { action: "network" }),
  profileUnknown: (r: number) => s("profile-unknown", r, msg("Windows nennt kein Netzwerkprofil"),
    msg("Windows erkennt das Netzwerk vielleicht noch. Kurz warten oder das Profil in Windows unter „Eigenschaften“ des Netzwerks auf „Privat“ stellen."), { action: "network" }),
  profileDomain: (r: number) => s("profile-domain", r, msg("Firmennetz (Domäne)"),
    msg("In Firmennetzen öffnet EmberDeck keinen Zugang. Handy und Tablet funktionieren nur im eigenen Heimnetz.")),
  uacDeclined: (r: number) => s("uac-declined", r, msg("Windows hat die Firewall-Freigabe nicht erlaubt"),
    msg("Die Windows-Abfrage wurde abgelehnt oder geschlossen. Erneut freigeben und die Abfrage mit „Ja“ bestätigen. Ohne Administratorrechte legt ein Administrator die Freigabe an."), { action: "firewall" }),
  ruleMissing: (r: number) => s("rule-missing", r, msg("Firewall-Freigabe fehlt"),
    msg("Windows fragt nach Administratorrechten. Die Freigabe gilt nur im privaten Heimnetz."), { action: "firewall" }),
  ruleUnreadable: (r: number) => s("rule-unreadable", r, msg("Firewall-Freigabe prüfen"),
    msg("EmberDeck konnte die Regel nicht lesen. In Windows unter „Windows-Sicherheit → Firewall- & Netzwerkschutz → Zugriff von App durch Firewall zulassen“ nachsehen, ob „EmberDeck Remote Display“ für private Netzwerke erlaubt ist."), { verify: true }),
  blockRule: (r: number) => s("block-rule", r, msg("Eine Firewall-Regel blockiert EmberDeck"),
    msg("In der Windows-Firewall steht eine Regel, die eingehende Verbindungen zu EmberDeck oder seinem Port sperrt. In „Windows Defender Firewall mit erweiterter Sicherheit“ unter „Eingehende Regeln“ die sperrende Regel suchen und deaktivieren. Steht dort „Alle eingehenden Verbindungen blocken“, das für private Netzwerke ausschalten.")),
  thirdParty: (r: number) => s("third-party-firewall", r, msg("Andere Firewall prüfen"),
    msg("Ein anderes Sicherheitsprogramm hat eine eigene Firewall. EmberDeck sieht deren Regeln nicht. Dort eingehende Verbindungen für EmberDeck (TCP-Port {port}) im Heimnetz erlauben."), { verify: true }),
  adapterVirtual: (r: number) => s("adapter-virtual", r, msg("Falscher Netzwerkadapter"),
    msg("Der Server benutzt einen virtuellen Adapter (zum Beispiel Hyper-V, WSL, Docker oder VPN). Dort erreicht ihn das Handy nicht. Den Adapter des WLANs oder LANs wählen."), { action: "adapter" }),
  adapterMultiple: (r: number) => s("adapter-multiple", r, msg("Mehrere Netzwerke am PC"),
    msg("Der PC hängt in mehreren Netzen, und EmberDeck hat selbst eines gewählt. Den Adapter wählen, der im selben Netz wie das Handy ist, dann neu koppeln."), { action: "adapter" }),
  noAddress: (r: number) => s("no-address", r, msg("Kein WLAN oder LAN gefunden"),
    msg("EmberDeck findet keine private Adresse eines echten Netzwerkadapters. Den PC mit dem Heimnetz verbinden; eine über einen Hyper-V-Switch geteilte Netzwerkkarte erkennt EmberDeck nicht.")),
  addressChanged: (r: number) => s("address-changed", r, msg("Adresse des PCs geändert"),
    msg("Gekoppelte Geräte suchen den PC noch unter der alten Adresse. Auf dem iPhone oder iPad das EmberDeck-Symbol löschen und neu koppeln; dauerhaft hilft eine feste Adresse für den PC im Router."), { action: "pair" }),
  addressChangedAndroid: (r: number) => s("address-changed", r, msg("Adresse des PCs geändert"),
    msg("Die App sucht den PC noch unter der alten Adresse. Stecke das Handy einmal per USB-Kabel an und öffne die App: Dann bekommt sie die neue. Dauerhaft hilft eine feste Adresse für den PC im Router."), { action: "usb-show" }),
  port: (r: number) => s("port", r, msg("Port belegt oder reserviert"),
    msg("Ein anderes Programm benutzt den Port, oder Windows hat ihn reserviert. Wird er frei, geht es von selbst weiter. Sonst in den Einstellungen „Freien Port nehmen“ wählen, die Firewall erneut freigeben und alle Geräte neu koppeln."), { action: "settings" }),
  notListening: (r: number) => s("not-listening", r, msg("Server läuft nicht"),
    msg("Der Server nimmt im Heimnetz gerade nichts an. Den Grund nennt „Handy & Tablet“."), { action: "settings" }),
  selfUnreachable: (r: number) => s("self-unreachable", r, msg("Server antwortet nicht über die WLAN-Adresse"),
    msg("EmberDeck erreicht sich selbst nicht über seine Adresse im Heimnetz. Ein Sicherheitsprogramm kann das verhindern. EmberDeck neu starten und erneut prüfen."), { action: "retry" }),
  usbAdb: (r: number) => s("usb-adb", r, msg("Android-Werkzeug (adb) nicht bereit"),
    msg("Ohne adb erreicht das Handy den PC nicht über das Kabel. Unter „Handy & Tablet → Per USB (Android)“ das Werkzeug laden oder den adb-Ordner neu wählen. Läuft ein anderes adb (zum Beispiel Android Studio), dieses beenden."), { action: "settings" }),
  usbEnable: (r: number) => s("usb-enable", r, msg("USB-Verbindung ist aus"),
    msg("Im USB-Assistenten „USB-Verbindung erlauben“ einschalten. Fehlt das Android-Werkzeug, lädt EmberDeck es dann von Google; der Schalter nennt Größe und Lizenzbedingungen."), { action: "usb-show" }),
  usbNoDevice: (r: number) => s("usb-no-device", r, msg("Kein Handy am Kabel erkannt"),
    msg("Ein Datenkabel benutzen (ein reines Ladekabel reicht nicht), am Handy Entwickleroptionen und „USB-Debugging“ einschalten und einen anderen USB-Anschluss versuchen.")),
  usbDriver: (r: number) => s("usb-driver", r, msg("USB-Treiber prüfen"),
    msg("Manche Hersteller brauchen einen eigenen USB-Treiber, zum Beispiel Samsung. Der USB-Assistent verlinkt die Treiberseiten."), { verify: true }),
  usbUnauthorized: (r: number) => s("usb-unauthorized", r, msg("Am Handy erlauben"),
    msg("Das Handy fragt, ob es USB-Debugging von diesem PC zulässt. Dort „Zulassen“ tippen (am besten „Immer von diesem Computer zulassen“). Kam keine Frage: das Kabel kurz trennen und wieder einstecken.")),
  usbOffline: (r: number) => s("usb-offline", r, msg("Handy am Kabel antwortet nicht"),
    msg("adb meldet das Handy als offline. Das Kabel trennen und wieder einstecken, sonst „USB-Debugging“ am Handy aus- und wieder einschalten.")),
  usbWireless: (r: number) => s("usb-wireless", r, msg("Nur per USB-Kabel"),
    msg("Das Handy ist per kabellosem Debugging verbunden. EmberDeck nutzt dafür nur das Kabel: Datenkabel einstecken.")),
  usbReverse: (r: number) => s("usb-reverse", r, msg("USB-Weiterleitung fehlt"),
    msg("Die Weiterleitung vom Handy zum PC steht nicht. EmberDeck richtet sie von selbst neu ein; hilft das nicht, das Kabel kurz trennen und wieder einstecken."), { action: "retry" }),
  // H-I1: the phone's adb could not limit the rule to the phone itself (UsbDevice.wide).
  usbReverseWide: (r: number) => s("usb-reverse-wide", r, msg("USB-Weiterleitung auch im WLAN des Handys erreichbar"),
    msg("Das Android-Werkzeug des Handys kann die Weiterleitung nicht auf das Handy selbst beschränken. Solange das Kabel steckt, erreichen Geräte im WLAN des Handys den Anschluss von EmberDeck. Gekoppelte Geräte bleiben durch ihren Schlüssel geschützt, aber Kopplungsversuche und Prüfungen können gebremst werden. Das Handy auf eine neuere Android-Version aktualisieren oder sein WLAN ausschalten, solange es per Kabel verbunden ist.")),
  usbNoResponse: (r: number) => s("usb-no-response", r, msg("Vom Handy kam nichts an"),
    msg("Die App hat den PC über das Kabel nicht erreicht. Das Handy entsperren und im USB-Assistenten noch einmal „Öffnen und koppeln“ wählen."), { action: "usb-show" }),
  usbOpenFailed: (r: number) => s("usb-open-failed", r, msg("Das Handy hat die App nicht geöffnet"),
    msg("Das Handy entsperren und im USB-Assistenten noch einmal „Öffnen und koppeln“ wählen. Hilft das nicht, die App dort neu installieren."), { action: "usb-show" }),
  androidApp: (r: number) => s("android-app", r, msg("Auf Android die EmberDeck-App nutzen"),
    msg("Ein neues Android-Gerät verbindet sich über die App, nicht im Browser. Der USB-Assistent installiert und koppelt sie einmal per Kabel; danach läuft sie im WLAN."), { action: "usb-show" }),
  refusalFetchSite: (r: number) => s("refusal-fetch-site", r, msg("Adresse von Hand eintippen"),
    msg("Der Browser hat die Seite als Aufruf aus einer anderen App gemeldet. Das lässt EmberDeck zum Schutz nicht zu. Von Hand in die Adresszeile eingetippt klappt es."), { action: "address" }),
  refusalHost: (r: number) => s("refusal-host", r, msg("Adresse genau so eintippen"),
    msg("Die Adresse kam in anderer Form an als erwartet (zum Beispiel ein anderer Name für den PC). Die Adresse genau so eintippen, wie EmberDeck sie zeigt."), { action: "address" }),
  refusalOrigin: (r: number) => s("refusal-origin", r, msg("Seite direkt öffnen"),
    msg("Die Anfrage kam von einer anderen Seite. Die Adresse direkt in die Adresszeile eintippen, nicht aus einer anderen Seite heraus öffnen. Browser-Erweiterungen oder ein Proxy am Handy können das ebenfalls auslösen."), { action: "address" }),
  pairAndroid: (r: number, id: string, title: string) => s(id, r, title,
    msg("Das Handy per USB-Kabel anstecken und im USB-Assistenten „Öffnen und koppeln“ wählen. Die Kopplung gilt 2 Minuten und nur einmal; danach neu öffnen."), { action: "usb-show" }),
  refusalRevoked: (r: number) => s("refusal-revoked", r, msg("Nicht mit diesem PC gekoppelt"),
    msg("Das Gerät ist mit diesem PC nicht (mehr) gekoppelt: entfernt, abgelaufen oder nie gekoppelt. Neu koppeln."), { action: "pair" }),
  refusalAuth: (r: number) => s("refusal-auth", r, msg("Anmeldung passt nicht"),
    msg("Der Schlüssel des Handys passt nicht zum PC, etwa nach einer Neuinstallation oder auf einem anderen PC. Neu koppeln."), { action: "pair" }),
  refusalRate: (r: number) => s("refusal-rate", r, msg("Zu viele Versuche"),
    msg("Der PC bremst nach vielen Versuchen in kurzer Zeit. Eine Minute warten, dann die Seite am Handy neu laden.")),
  refusalBusy: (r: number) => s("refusal-busy", r, msg("PC nimmt keine weitere Verbindung an"),
    msg("Es sind schon sehr viele Verbindungen offen (höchstens 16). Seiten auf anderen Geräten schließen, kurz warten und neu laden.")),
  bootError: (r: number) => s("boot-error", r, msg("Fehler beim Start der Seite (E-BOOT-ERROR)"),
    msg("Die Seite ist angekommen, aber ihr Start ist im Browser gescheitert. Die Seite neu laden. Hilft das nicht: den Browser aktualisieren und Werbeblocker oder Datensparmodus für die Seite ausschalten.")),
  bootTimeout: (r: number) => s("boot-timeout", r, msg("Seite kam nicht rechtzeitig (E-BOOT-TIMEOUT)"),
    msg("Die Dateien der Seite kamen nicht vollständig an. Meist ist die Verbindung schwach oder hängt. Näher an den Router gehen, die Seite neu laden.")),
  browserOld: (r: number) => s("browser-old", r, msg("Browser zu alt (E-BROWSER-OLD)"),
    msg("Dem Browser fehlt, was die Seite braucht. Ein iPhone oder iPad braucht iOS bzw. iPadOS 17 oder neuer; lässt es sich darauf nicht aktualisieren, kann es EmberDeck nicht anzeigen. Andere Geräte brauchen Chrome 122 oder neuer.")),
  loadFailed: (r: number) => s("load-failed", r, msg("Oberfläche lud nicht (E-LOAD-…)"),
    msg("Die Seite begann, aber ihre Oberfläche kam nicht an. Die Seite neu laden. Bleibt es so, ist die Verbindung unzuverlässig: WLAN prüfen.")),
  initTimeout: (r: number) => s("init-timeout", r, msg("PC schickt keine Daten (E-INIT-TIMEOUT)"),
    msg("Die Verbindung steht, aber der PC hat nicht geantwortet. Am Handy „Neu verbinden“ tippen. Hat der PC gerade erst gestartet, kurz warten. Bleibt es so, EmberDeck am PC neu starten.")),
  notReachedWlan: (r: number) => s("not-reached", r, msg("Vom Handy kommt nichts am PC an"),
    msg("Die Anfrage des Handys erreicht den PC nicht. Meist liegt es am Netz: Gäste-WLAN, Isolation im Router oder ein anderes Netz.")),
  networkCheck: (r: number) => s("network-check", r, msg("Netzwerk prüfen"),
    msg("Handy und PC im selben Heimnetz? Kein Gäste-WLAN und keine „AP-Isolation“ im Router; bei Mesh-WLAN mit mehreren Netzen beide am selben Router. Ein VPN, das allen Verkehr umleitet, an PC und Handy ausschalten und am Handy WLAN statt mobiler Daten nutzen. Für unterwegs gibt es unter Handy & Tablet „Auch unterwegs erreichbar“."), { verify: true }),
  switchUsb: (r: number, usbOn: boolean) => s("switch-usb", r, msg("Auf das USB-Kabel wechseln"),
    usbOn ? msg("Ein Android-Handy verbindet sich auch per USB-Kabel, ganz ohne WLAN.")
      : msg("Ein Android-Handy verbindet sich auch per USB-Kabel, ganz ohne WLAN. Im USB-Assistenten „USB-Verbindung erlauben“ einschalten."),
    { action: "usb-show" }),
  typeAddress: (r: number) => s("type-address", r, msg("Adresse von Hand eintippen"),
    msg("Die Adresse genau so in die Adresszeile des Browsers eintippen, wie EmberDeck sie zeigt, und mit dem kurzen Code koppeln."), { action: "address" }),
  reloadPhone: (r: number) => s("reload-phone", r, msg("Seite am Handy neu laden"),
    msg("Die Seite am Handy neu laden. Erscheint ein Hinweis mit Code, diesen hier als „Fehlermeldung mit Code“ wählen.")),
  browserUpdate: (r: number) => s("browser-update", r, msg("Browser aktualisieren"),
    msg("Bleibt die Seite ganz leer, startet sie im Browser gar nicht. Den Browser aktualisieren."), { verify: true }),
  pairAgain: (r: number) => s("pair-again", r, msg("Neu koppeln"),
    msg("Beide Codes gelten 10 Minuten und nur einmal. Eine neue Kopplung starten und den neuen Code benutzen."), { action: "pair" }),
  pairConfirm: (r: number) => s("pair-confirm", r, msg("Vergleichscode am PC bestätigen"),
    msg("Zeigt das Handy einen Vergleichscode, fragt der PC in einem eigenen Windows-Fenster nach. Es liegt manchmal hinter anderen Fenstern. Dort den gleichen Code bestätigen."), { verify: true }),
  pairIos: (r: number) => s("pair-ios", r, msg("iPhone und iPad: über den Home-Bildschirm"),
    msg("Auf iPhone und iPad EmberDeck erst zum Home-Bildschirm hinzufügen und von dort öffnen. Dann den QR-Code am PC fotografieren oder den kurzen Code eintippen. Im Browser gekoppelt bleibt die Kopplung nicht erhalten.")),
  safariWarns: (r: number) => s("safari-warns", r, msg("Safari warnt vor der Seite"),
    msg("Warnt Safari, dass die Verbindung nicht sicher ist? Im Heimnetz gibt es kein HTTPS, deshalb ist das bei dieser Adresse normal. Dort trotzdem fortfahren, in fremden Netzen nicht."), { verify: true }),
  pcAwake: (r: number) => s("pc-awake", r, msg("PC wach halten"),
    msg("Schläft der PC oder ist er im Energiesparmodus, kann das Handy ihn nicht erreichen. Den PC wecken; das Handy verbindet sich dann von selbst."), { verify: true }),
  codeUnknown: (r: number) => s("code-unknown", r, msg("Code wählen"),
    msg("Den Code wählen, den das Handy zeigt. Ohne Code helfen die Prüfungen am PC weiter unten.")),
  appNotInstalled: (r: number) => s("app-not-installed", r, msg("Die EmberDeck-App ist noch nicht auf dem Handy"),
    msg("Am Kabel hängt ein Handy ohne die App. EmberDeck kann sie selbst installieren; am Handy kann dabei eine Abfrage erscheinen."), { action: "app-install" }),
  appNoCode: (r: number) => s("app-no-code", r, msg("Code der App nachsehen"),
    msg("Zeigt die App einen Code wie E-APP-UNREACHABLE, ihn unter „Fehlermeldung mit Code“ wählen. Sonst helfen die Prüfungen am PC weiter unten oder im USB-Assistenten noch einmal „Öffnen und koppeln“."), { action: "usb-show" }),
  // ---- On the road over the remote access's private VPN (host: Checks/VpnChecks.cs) ----
  vpnOff: (r: number) => s("vpn-off", r, msg("„Auch unterwegs erreichbar“ einschalten"),
    msg("Unter Handy & Tablet → „Unterwegs (über Tailscale)“ „Auch unterwegs erreichbar“ einschalten."), { action: "vpn-settings" }),
  vpnNoAdapter: (r: number) => s("vpn-no-adapter", r, msg("Tailscale am PC installieren"),
    msg("EmberDeck findet keinen Tailscale-Adapter. Tailscale für Windows installieren und anmelden; „So richtest du Tailscale ein“ unter Handy & Tablet verlinkt die offizielle Seite."), { action: "vpn-settings" }),
  vpnAdapterDown: (r: number) => s("vpn-adapter-down", r, msg("Tailscale am PC verbinden"),
    msg("Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden; danach geht es von selbst weiter.")),
  vpnNoAddress: (r: number) => s("vpn-no-address", r, msg("Tailscale-Anmeldung prüfen"),
    msg("Der Tailscale-Adapter hat noch keine Adresse. In Tailscale am PC anmelden und kurz warten.")),
  vpnUacDeclined: (r: number) => s("vpn-uac-declined", r, msg("Windows hat die Firewall-Freigabe für VPN nicht erlaubt"),
    msg("Die Windows-Abfrage wurde abgelehnt oder geschlossen. Erneut freigeben und die Abfrage mit „Ja“ bestätigen."), { action: "vpn-firewall" }),
  vpnRuleMissing: (r: number) => s("vpn-rule-missing", r, msg("Firewall-Freigabe für VPN fehlt"),
    msg("Ohne sie erreicht kein Gerät aus dem VPN den PC. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für Adressen aus dem VPN."), { action: "vpn-firewall" }),
  vpnProfileDomain: (r: number) => s("vpn-profile-domain", r, msg("Firmennetz am VPN-Adapter"),
    msg("Windows führt den Tailscale-Adapter als Firmennetz (Domäne). Die Firewall-Freigabe für VPN gilt nur für private und öffentliche Netzwerke.")),
  vpnNotListening: (r: number) => s("vpn-not-listening", r, msg("Der Zugang für unterwegs läuft nicht"),
    msg("Der Zugang über das VPN nimmt gerade nichts an. Den Grund nennt „Unterwegs (über Tailscale)“ unter Handy & Tablet."), { action: "vpn-settings" }),
  vpnSelfUnreachable: (r: number) => s("vpn-self-unreachable", r, msg("Server antwortet nicht über die VPN-Adresse"),
    msg("EmberDeck erreicht sich selbst nicht über seine VPN-Adresse. Tailscale am PC neu verbinden, EmberDeck neu starten und erneut prüfen."), { action: "retry" }),
  vpnPhone: (r: number) => s("vpn-phone", r, msg("VPN am Handy prüfen"),
    msg("Tailscale am Handy eingeschaltet und mit demselben Konto angemeldet wie am PC? Handys erlauben nur ein VPN gleichzeitig: ein anderes VPN am Handy ausschalten."), { verify: true }),
  vpnPair: (r: number) => s("vpn-pair", r, msg("EmberDeck am Gerät einmal zu Hause öffnen"),
    msg("Den Weg für unterwegs lernt ein Gerät, während es zu Hause mit dem PC verbunden ist. Danach wechselt die Verbindung von selbst, ohne neues Koppeln und mit demselben Symbol."), { verify: true }),
} as const;

const refusalStep = (code: RemoteRefusalCode, rank: number, android: boolean): TroubleStep => {
  switch (code) {
    case "fetch-site": return STEPS.refusalFetchSite(rank);
    case "host-mismatch": case "host-missing": return STEPS.refusalHost(rank);
    case "origin": case "ws-origin": case "api-origin": return STEPS.refusalOrigin(rank);
    case "revoked": return android ? STEPS.pairAndroid(rank, "refusal-revoked", msg("Nicht mit diesem PC gekoppelt")) : STEPS.refusalRevoked(rank);
    case "mac": case "auth": return android ? STEPS.pairAndroid(rank, "refusal-auth", msg("Anmeldung passt nicht")) : STEPS.refusalAuth(rank);
    case "rate": return STEPS.refusalRate(rank);
    case "busy": return STEPS.refusalBusy(rank);
  }
};
/** The step for an E-APP-* code: its sentence (devices/appCodes.ts) and the one way EmberDeck can do itself (removing a
 * foreign app first, installing again; else the USB assistant, which its sentence names – none where only a new EmberDeck or
 * another Android helps). `serial`: the phone it is about (null: a code read off the phone
 * while several are on the cable, the dialog asks which one). */
const appStep = (code: AppCode, rank: number, serial: string | null): TroubleStep => {
  const info = appCodeInfo[code];
  const action: TroubleAction | undefined = info.fixes.includes("remove") ? "app-remove" : info.fixes.includes("install") ? "app-install"
    : code === "E-APP-MISSING" || code === "E-APP-INSTALL-ANDROID" || code === "E-APP-WEBVIEW-OLD" ? undefined : "usb-show";
  return { ...s(`app-${code}`, rank, info.title, info.detail, action ? { action } : {}), ...(serial ? { serial } : {}) };
};
/** The phones on the cable that adb lists as ready. */
export const cablePhones = (status: RemoteStatus) => (status.usb?.devices ?? []).filter((d) => d.state === "device");
/** The app's code that belongs to this problem and the phone it is about: the code read off the phone (that phone, when
 * only one is on the cable), else the one the host reported for a phone ("failed", or "unavailable" with E-APP-MISSING:
 * no APK in this build). */
export function appFindingOf(input: TroubleInput): { code: AppCode; serial: string | null } | null {
  const phones = cablePhones(input.status);
  if (isAppCode(input.code)) return { code: input.code, serial: phones.length === 1 ? phones[0].serial : null };
  for (const d of phones) {
    const app = d.app;
    if (!app || !isAppCode(app.code)) continue;
    if (app.state === "failed" || (app.state === "unavailable" && app.code === "E-APP-MISSING")) return { code: app.code, serial: d.serial };
  }
  return null;
}
/** A phone on the cable that has no app yet. */
const appMissing = (status: RemoteStatus) => cablePhones(status).find((d) => appOf(d.app)?.state === "missing");
const bootStep = (code: BootCode, rank: number): TroubleStep => {
  switch (code) {
    case "E-BOOT-ERROR": return STEPS.bootError(rank);
    case "E-BOOT-TIMEOUT": return STEPS.bootTimeout(rank);
    case "E-BROWSER-OLD": return STEPS.browserOld(rank);
    case "E-LOAD-TIMEOUT": case "E-LOAD-FAILED": return STEPS.loadFailed(rank);
    case "E-INIT-TIMEOUT": return STEPS.initTimeout(rank);
  }
};

/** The checks that found something (state warn or fail), by id. */
export function findings(status: RemoteStatus): Map<RemoteCheckId, RemoteDiagnosticCheck> {
  return new Map((status.diagnostics?.checks ?? []).filter((c) => c.state === "warn" || c.state === "fail").map((c) => [c.id, c]));
}

const recent = (at: string | null | undefined, now: number, within: number) => {
  const time = at ? Date.parse(at) : Number.NaN;
  return !Number.isNaN(time) && now - time <= within && time - now <= within;
};

/** The refusal that belongs to this problem: the code read off the phone, the USB opening's, the check's, else the last
 * recent one on the listener of this connection. */
export function refusalOf(input: TroubleInput): RemoteRefusalCode | null {
  const { status, via } = input;
  if (isRefusalCode(input.code)) return input.code;
  const opened = status.usb?.opened;
  if (via === "usb" && opened?.state === "refused" && isRefusalCode(opened.code)) return opened.code;
  const reached = findings(status).get("phone-reached");
  if (reached?.code === "page-refused" && isRefusalCode(reached.params?.refusal)) return reached.params!.refusal as RemoteRefusalCode;
  const last = status.diagnostics?.refusals.last;
  if (last && last.listener === listenerOf(via) && recent(last.at, input.now ?? Date.now(), REFUSAL_RECENT_MS)) return last.code;
  return null;
}

/** The host's listener of a connection: the cable's 127.0.0.1, the remote access's VPN listener, else the LAN listener. */
const listenerOf = (via: TroubleVia) => (via === "usb" ? "loopback" : via === "vpn" ? "vpn" : "lan");

/** The start code that belongs to this problem: read off the phone, the check's, else the newest recent phone report –
 * newest by when it happened, not by when it arrived (a phone sends a kept failure only after its next sign-in). */
export function bootCodeOf(input: TroubleInput): BootCode | null {
  if (isBootCode(input.code)) return input.code;
  const boot = findings(input.status).get("phone-boot");
  if (isBootCode(boot?.params?.bootCode)) return boot!.params!.bootCode as BootCode;
  const now = input.now ?? Date.now();
  let newest: { code: BootCode; at: number } | null = null;
  for (const p of input.status.diagnostics?.phone ?? []) {
    if (!p.code || !recent(p.at, now, REPORT_RECENT_MS)) continue;
    const at = Date.parse(p.at);
    if (!newest || at > newest.at) newest = { code: p.code, at };
  }
  return newest?.code ?? null;
}

/** Whether the phone page went out on this connection's listener (null: the host does not say). */
function documentServed(input: TroubleInput): boolean | null {
  const served = input.status.diagnostics?.refusals.documentServed;
  if (!served) return null;
  return !!(input.via === "usb" ? served.loopback : input.via === "vpn" ? served.vpn : served.lan);
}

/** The steps for a symptom, ordered (most likely and most fixable first), each once. */
export function troubleshootSteps(input: TroubleInput): TroubleStep[] {
  const { status, symptom, via, device } = input;
  const steps = new Map<string, TroubleStep>();
  const add = (step: TroubleStep) => {
    const before = steps.get(step.id);
    if (!before || step.rank < before.rank) steps.set(step.id, step);
  };
  const found = findings(status);
  const is = (id: RemoteCheckId, ...codes: RemoteCheckCode[]) => {
    const check = found.get(id);
    return !!check && (codes.length === 0 || codes.includes(check.code));
  };
  const ios = device === "iphone" || device === "ipad";
  // The cable is Android's way, also while the device was not named.
  const android = device === "android" || (!ios && (via === "usb" || symptom === "usb-not-found" || symptom === "app"));
  const usb = status.usb;

  // ---- EmberDeck itself takes no device ----
  if (status.usage === "panel" || !status.enabled) add(STEPS.turnOn(0));
  if (ios && (via === "usb" || symptom === "usb-not-found")) add(STEPS.iosWlanOnly(1));

  let networkBlocked = false;
  if (via === "wlan") {
    // ---- The PC's network (2.1 checks; the status's reason where no check says it) ----
    const reason = status.listening ? null : status.reason;
    if (is("network-profile", "profile-public") || (reason === "publicProfile" && status.category === "public")) add(STEPS.profilePublic(10));
    else if (is("network-profile", "profile-domain") || (!status.listening && status.category === "domain")) add(STEPS.profileDomain(10));
    else if (is("network-profile", "profile-unknown") || reason === "publicProfile") add(STEPS.profileUnknown(10));
    if (is("firewall-rule", "uac-declined")) add(STEPS.uacDeclined(12));
    else if (is("firewall-rule", "rule-missing") || reason === "noFirewallRule" || (status.firewall === "missing" && status.usage !== "panel")) add(STEPS.ruleMissing(14));
    else if (is("firewall-rule", "rule-unreadable")) add(STEPS.ruleUnreadable(40));
    if (is("firewall-blocking", "block-rule")) add(STEPS.blockRule(16));
    if (is("firewall-blocking", "third-party-firewall")) add(STEPS.thirdParty(18));
    if (is("adapter-virtual", "adapter-virtual") || is("adapter-choice", "adapter-virtual")) add(STEPS.adapterVirtual(20));
    if (is("adapter-choice", "adapter-multiple")) add(STEPS.adapterMultiple(22));
    if (is("adapter-choice", "adapter-missing", "no-address") || reason === "noAddress") add(STEPS.noAddress(20));
    if (is("adapter-choice", "address-changed") || reason === "addressChanged" || (status.listening && status.addressChangedAt)) add(android ? STEPS.addressChangedAndroid(24) : STEPS.addressChanged(24));
    // (The cable or the way on the road can lose the port alone: the Wi-Fi works then.)
    const portAt = found.get("port-free")?.params?.listener ?? listenerOf(via);
    if ((is("port-free", "port-in-use", "port-reserved") && portAt === listenerOf(via)) || reason === "portInUse" || reason === "portReserved") add(STEPS.port(26));
    else if (is("listener-lan") && status.enabled && status.usage !== "panel") add(STEPS.notListening(27));
    if (is("self-reach-lan", "self-unreachable")) add(STEPS.selfUnreachable(28));
    networkBlocked = steps.size > 0;
  } else if (via === "vpn") {
    // ---- The remote access over a private VPN (vpn-* checks; the status's VPN part where no check says it) ----
    const vpn = status.vpn;
    const reason = vpn && !vpn.listening ? vpn.reason : null;
    const usable = status.usage !== "panel" && status.enabled;
    if (usable && !vpn?.enabled) add(STEPS.vpnOff(5));
    if (is("vpn-adapter", "vpn-adapter-missing") || (vpn?.enabled && !vpn.adapterFound)) add(STEPS.vpnNoAdapter(10));
    else if (is("vpn-adapter", "vpn-adapter-down") || (vpn?.enabled && !vpn.adapterUp)) add(STEPS.vpnAdapterDown(10));
    else if (is("vpn-adapter", "vpn-address-missing") || reason === "noVpnAddress") add(STEPS.vpnNoAddress(11));
    if (is("vpn-firewall", "uac-declined")) add(STEPS.vpnUacDeclined(12));
    else if (is("vpn-firewall", "rule-missing") || reason === "noFirewallRule" || (vpn?.enabled && vpn.firewall === "missing")) add(STEPS.vpnRuleMissing(14));
    if (is("vpn-profile", "profile-domain")) add(STEPS.vpnProfileDomain(16));
    if (is("vpn-listener", "port-in-use", "port-reserved") || reason === "portInUse" || reason === "portReserved") add(STEPS.port(26));
    else if (is("vpn-listener") && vpn?.enabled && usable && steps.size === 0) add(STEPS.vpnNotListening(27));
    if (is("vpn-self-reach", "self-unreachable")) add(STEPS.vpnSelfUnreachable(28));
    networkBlocked = steps.size > 0;
  } else {
    // ---- The cable (USB checks) ----
    if (usb && !usb.enabled) add(STEPS.usbEnable(5));
    else if (usb && !usb.listening && (usb.reason === "portInUse" || usb.reason === "portReserved")) add(STEPS.port(8));
    if (is("usb-adb") || (usb?.enabled && usb.adb !== "ok" && usb.adb !== "unknown")) add(STEPS.usbAdb(10));
    if (is("usb-device", "device-unauthorized") || usb?.devices.some((d) => d.state === "unauthorized")) add(STEPS.usbUnauthorized(11));
    if (is("usb-device", "no-device")) { add(STEPS.usbNoDevice(12)); add(STEPS.usbDriver(13)); }
    if (is("usb-device", "device-offline")) add(STEPS.usbOffline(13));
    if (is("usb-device", "device-wireless")) add(STEPS.usbWireless(14));
    if (is("usb-reverse", "reverse-missing")) add(STEPS.usbReverse(15));
    if (is("usb-reverse", "reverse-wide")) add(STEPS.usbReverseWide(16));
    const opened = usb?.opened?.state;
    if (opened === "noResponse") add(STEPS.usbNoResponse(31));
    if (opened === "failed") add(STEPS.usbOpenFailed(31));
  }

  // ---- What reached the PC from the phone ----
  const refusal = refusalOf(input);
  if (refusal) add(refusalStep(refusal, 30, android));
  const notReached = is("phone-reached", "no-request", "not-reached");
  if (notReached && via === "wlan") { add(STEPS.notReachedWlan(32)); add(STEPS.networkCheck(33)); }
  if (notReached && via === "usb") add(STEPS.usbNoResponse(32));
  if (notReached && via === "vpn") add(STEPS.vpnPhone(33));
  const boot = bootCodeOf(input);
  if (boot) add(bootStep(boot, 34));
  // ---- The Android app (a code read off the phone, or the one the host reported for the phone on the cable) ----
  // (Not for an iPhone or iPad: there is no app.)
  const appFinding = ios ? null : appFindingOf(input);
  const missingPhone = ios ? undefined : appMissing(status);
  if (appFinding) add(appStep(appFinding.code, 29, appFinding.serial));
  else if (symptom === "app" && missingPhone) add({ ...STEPS.appNotInstalled(29), serial: missingPhone.serial });

  // ---- The symptom, where the PC's findings do not explain it ----
  const served = documentServed(input);
  switch (symptom) {
    case "refused":
      if (!refusal && !android) add(STEPS.typeAddress(50));
      if (!refusal && ios) add(STEPS.safariWarns(51));
      break;
    case "blank":
      if (!boot && !refusal) {
        if (served === false || notReached) {
          if (via === "wlan") { add(STEPS.notReachedWlan(50)); add(STEPS.networkCheck(51)); }
          if (via === "vpn") add(STEPS.vpnPhone(50));
          if (ios) add(STEPS.safariWarns(54));
        } else { add(STEPS.reloadPhone(52)); add(STEPS.browserUpdate(53)); }
      }
      break;
    case "timeout":
      if (via === "wlan") add(STEPS.networkCheck(51));
      else if (via === "vpn") add(STEPS.vpnPhone(51));
      else add(STEPS.usbReverse(51));
      if (!android) add(STEPS.typeAddress(55));
      if (ios) add(STEPS.safariWarns(56));
      break;
    case "code":
      if (!input.code) add(STEPS.codeUnknown(2));
      else if (!isBootCode(input.code) && !isRefusalCode(input.code) && !isAppCode(input.code)) add(STEPS.reloadPhone(52));
      break;
    case "app":
      if (!appFinding && !missingPhone) add(STEPS.appNoCode(50));
      break;
    case "pairing":
      if (via === "vpn") add(STEPS.vpnPair(39));
      if (ios) add(STEPS.pairIos(40));
      add(android ? STEPS.pairAndroid(41, "pair-again", msg("Neu koppeln")) : STEPS.pairAgain(41));
      add(STEPS.pairConfirm(42));
      break;
    case "usb-not-found":
      if (!ios && usb?.enabled) { add(STEPS.usbNoDevice(50)); add(STEPS.usbDriver(51)); }
      break;
    case "pc-silent":
      add(STEPS.pcAwake(45));
      if (via === "wlan") add(STEPS.networkCheck(51));
      if (via === "vpn") add(STEPS.vpnPhone(51));
      break;
  }

  // ---- A page in a browser on Android: a device paired there before works on, a new one takes the app ----
  if (android && !appFinding && !missingPhone && !status.devices.some((d) => isAppClient(d.lastClient))
    && (symptom === "refused" || symptom === "blank" || symptom === "timeout" || steps.has("browser-old") || steps.has("boot-error")))
    add(STEPS.androidApp(60));

  // ---- The cable as a way around a Wi-Fi problem (Android only) ----
  if (via === "wlan" && device === "android" && !steps.has("android-app") && (networkBlocked || notReached || steps.has("network-check")))
    add(STEPS.switchUsb(70, !!usb?.enabled));

  return [...steps.values()].sort((a, b) => a.rank - b.rank);
}

/** Whether "Handy & Tablet" offers the help on its own while the server runs: no device is connected and a phone was
 * recently refused or reported a failed start (a phone reports that after its next sign-in, so with a device connected
 * it is over). */
export function troubleSigns(status: RemoteStatus, now = Date.now()): boolean {
  if (status.devices.some((d) => d.connected)) return false;
  const diagnostics = status.diagnostics;
  if (!diagnostics) return false;
  return recent(diagnostics.refusals.last?.at, now, REFUSAL_RECENT_MS)
    || diagnostics.phone.some((p) => p.code && recent(p.at, now, REPORT_RECENT_MS));
}

/** Whether the PC's checks found nothing at all (shown honestly: the cause is then on the phone or in the network). */
export const pcClean = (status: RemoteStatus) => (status.diagnostics?.checks.length ?? 0) > 0 && findings(status).size === 0;
