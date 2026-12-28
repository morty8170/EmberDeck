// The EmberDeck app on Android: the E-APP-* codes the host reports (host: RemoteDiagnosis, lane L2 task 2.3) in one sentence
// each, with what the person can do – shared by the USB assistant (dialogs/RemoteUsb.tsx) and "Es klappt nicht?"
// (dialogs/troubleshootRules.ts). Codes are fixed words; they carry no address, serial number or model.
import "../locales/en-app-pc";
import { msg } from "../i18n";
import type { RemoteAppState } from "../commands";

/** The codes of the app, in the order "Es klappt nicht?" lists them. */
export const APP_CODES = [
  "E-APP-MISSING", "E-APP-INSTALL-RESTRICTED", "E-APP-INSTALL-VERIFY", "E-APP-INSTALL-SIGNATURE", "E-APP-INSTALL-ANDROID",
  "E-APP-INSTALL-STORAGE", "E-APP-INSTALL-TIMEOUT", "E-APP-INSTALL-FAILED", "E-APP-UNREACHABLE", "E-APP-CABLE-PROOF", "E-APP-HTTP", "E-APP-WEBVIEW-OLD",
  "E-APP-RENDERER", "E-APP-NOTICE",
] as const;
export type AppCode = (typeof APP_CODES)[number];
export const isAppCode = (code: string | null | undefined): code is AppCode => !!code && (APP_CODES as readonly string[]).includes(code);

/** What can be done about a code in the dialog itself: try the installation again, or remove the other app and install
 * (after a question). None: the sentence says what helps. */
export type AppFix = "install" | "remove";
export interface AppCodeInfo { title: string; detail: string; fixes: readonly AppFix[] }

const none: readonly AppFix[] = [];
export const appCodeInfo: Record<AppCode, AppCodeInfo> = {
  "E-APP-MISSING": { title: msg("Die App-Datei fehlt"), fixes: none,
    detail: msg("Diese EmberDeck-Installation enthält die Android-App nicht oder die Datei ist beschädigt. EmberDeck am PC neu installieren; deine Einstellungen bleiben.") },
  "E-APP-INSTALL-RESTRICTED": { title: msg("Das Handy erlaubt keine Installation per USB"), fixes: ["install"],
    detail: msg("Xiaomi, Redmi und Poco: Entwickleroptionen → „Über USB installieren“ einschalten. Samsung: Einstellungen → Sicherheit und Datenschutz → „Auto Blocker“ ausschalten. Dann erneut installieren.") },
  "E-APP-INSTALL-VERIFY": { title: msg("Google Play Protect hat die Installation abgelehnt"), fixes: ["install"],
    detail: msg("Am Handy bei der Abfrage „Trotzdem installieren“ wählen, oder in den Entwickleroptionen „Über USB installierte Apps überprüfen“ ausschalten. Dann erneut installieren.") },
  "E-APP-INSTALL-SIGNATURE": { title: msg("Eine andere EmberDeck-App ist installiert"), fixes: ["remove"],
    detail: msg("Auf dem Handy ist schon eine EmberDeck-App mit anderer Signatur. Sie lässt sich nicht überschreiben; sie muss erst entfernt werden. Die Kopplung auf dem Handy geht dabei verloren.") },
  "E-APP-INSTALL-ANDROID": { title: msg("Das Handy hat ein zu altes Android"), fixes: none,
    detail: msg("Die App braucht Android 10 oder neuer. Gibt es für das Handy ein Android-Update, danach erneut versuchen; sonst ein anderes Gerät verwenden.") },
  "E-APP-INSTALL-STORAGE": { title: msg("Auf dem Handy ist zu wenig Speicher frei"), fixes: ["install"],
    detail: msg("Am Handy etwas Speicher freigeben (die App braucht wenig, die Installation aber Platz). Dann erneut installieren.") },
  "E-APP-INSTALL-TIMEOUT": { title: msg("Am Handy kam keine Bestätigung"), fixes: ["install"],
    detail: msg("Manche Handys fragen vor der Installation nach. Das Display einschalten, die Abfrage bestätigen und erneut installieren.") },
  "E-APP-INSTALL-FAILED": { title: msg("Die Installation ist fehlgeschlagen"), fixes: ["install"],
    detail: msg("Android hat die App nicht installiert und keinen genaueren Grund genannt. Kabel prüfen, das Handy entsperren und erneut versuchen.") },
  "E-APP-UNREACHABLE": { title: msg("Die App erreicht den PC nicht"), fixes: none,
    detail: msg("Weder über das Kabel noch über das WLAN kam eine Antwort. Kabel und USB-Weiterleitung prüfen, und ob Handy und PC im selben WLAN sind.") },
  "E-APP-CABLE-PROOF": { title: msg("Am Kabel antwortet nicht dieser PC"), fixes: none,
    detail: msg("Am Kabel hat etwas geantwortet, das sich nicht als dieser PC ausweisen konnte – etwa weil das Gerät am PC entfernt wurde oder eine andere App den Port belegt. Die App im USB-Assistenten mit „Öffnen und koppeln“ neu koppeln; hilft das nicht, andere Apps mit eigenem Server am Handy schließen.") },
  "E-APP-HTTP": { title: msg("EmberDeck hat die Seite abgelehnt"), fixes: none,
    detail: msg("EmberDeck am PC hat die Seite der App mit einem Fehler beantwortet, etwa weil die gespeicherte Adresse nicht mehr passt. Die App im USB-Assistenten mit „Öffnen und koppeln“ neu öffnen; die Prüfungen nennen den Grund am PC.") },
  "E-APP-WEBVIEW-OLD": { title: msg("Die Android-WebView ist zu alt"), fixes: none,
    detail: msg("Im Play Store „Android System WebView“ (und Chrome) aktualisieren, dann die App neu öffnen.") },
  "E-APP-RENDERER": { title: msg("Die Anzeige der App ist abgestürzt"), fixes: none,
    detail: msg("Die App einmal schließen und neu öffnen. Kommt es wieder vor, die Android-WebView im Play Store aktualisieren.") },
  "E-APP-NOTICE": { title: msg("Die App sendet keine Mitteilungen mehr"), fixes: none,
    detail: msg("EmberDeck am PC konnte die Mitteilungen der App nicht lesen. Das Handy per USB anschließen, damit die App aktualisiert wird, dann dort „Mitteilungen am PC“ aus- und wieder einschalten.") },
};

/** The version names the host may add (RemoteAppState.installedName / shippedName, versionName of the APK). Until it does,
 * no version text is shown at all: a version code is not a version. */
type NamedApp = RemoteAppState & { installedName?: string | null; shippedName?: string | null };
const named = (value: string | null | undefined) => (typeof value === "string" && /^[A-Za-z0-9 .+-]{1,20}$/.test(value.trim()) ? value.trim() : "");
export const installedVersion = (app: RemoteAppState) => named((app as NamedApp).installedName);
export const shippedVersion = (app: RemoteAppState) => named((app as NamedApp).shippedName);

/** The app of this cable device: absent where the host does not say or has no app in this build ("unavailable"). */
export const appOf = (app: RemoteAppState | null | undefined): RemoteAppState | null => (app && app.state !== "unavailable" ? app : null);

/** Whether a device's `lastClient` ("app 1.0.0 · WebView 124") says the Android app. */
export const isAppClient = (client: string | null | undefined) => typeof client === "string" && /^app\b/i.test(client);
