// Einstellungen → Handy & Tablet → "Per USB (Android)" and the device centre's pairing ("Per USB-Kabel (Android)"): the
// USB assistant (rulings R25, R30, R37). An Android phone on the cable reaches EmberDeck through adb reverse on its own
// 127.0.0.1, without the Wi-Fi (host: AdbBridge, the 127.0.0.1 listener). Switching "USB-Verbindung erlauben" on is the
// person's one click: with no adb found the host loads Google's platform-tools (checked: manifest checksum, signature,
// pinned; AdbDownloader). Everything after that runs by itself and the live checklist follows the host's status:
// the tool, the phone on the cable (vendor hints, a driver hint after 20 s without a device), "zulassen" on the phone,
// the page opened on the phone with a one-time pairing secret (remote.usb.open, by itself once per phone – for a phone
// connected here before and plugged in again only if its page does not sign in again within RECONNECT_GRACE_MS –;
// "Kopplung gestartet" only once a pairing arrived over the cable with exactly this secret, with the reminder to compare
// the code first, since another app may have taken the link; "Seite erreicht" for a page that merely reached the PC – with several phones
// forwarded the address stays in view –, else the refusal code or "nichts angekommen" with the address to type and the
// short code, which a late page still turns around; the PC still confirms with the comparison code), done – with the optional tier "Programme starten" (over the cable and, since ruling R44, over Wi-Fi:
// with the warning that Wi-Fi is unencrypted, devices/UsbSection.tsx). The status says what is true:
// the listener (its reason from devices/statusLine.ts), adb, the devices adb lists (one paired over the network is listed
// but never forwarded: "Nur per USB-Kabel.") and the forwarding. "adb-Ordner wählen" waits under "Erweitert".
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, FolderOpen, LoaderCircle, RefreshCw } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import type { RemoteDeviceInfo, RemoteStatus, RemoteTierName, RemoteUsbOpenState, RemoteUsbStatus } from "../commands";
import { appOf, isAppClient } from "../devices/appCodes";
import { notListeningReason } from "../devices/statusLine";
import { LaunchWarning } from "../devices/UsbSection";
import { locale, msg, t } from "../i18n";
import { useOpenLink } from "../InfoWidgets";
import { rightDetails, rightLabels } from "../remote/grants";
import { Toggle } from "./controls";
import { RemoteUsbAppStep } from "./RemoteUsbApp";
import { TroubleshootButton } from "./TroubleshootButton";

const LICENCE_URL = "https://developer.android.com/studio/terms";
const DRIVERS = [
  [msg("USB-Treiber von Samsung"), "https://developer.samsung.com/android-usb-driver"],
  [msg("USB-Treiber anderer Hersteller"), "https://developer.android.com/studio/run/oem-usb"],
] as const;
/** How long the assistant waits for a phone on the cable before it shows the driver hint. */
export const NO_DEVICE_HINT_MS = 20_000;
/** A phone that was connected over the cable here comes back after it was unplugged (or its forwarding was gone for a
 * moment): its page on the phone connects again by itself (it tries again after about 5 s, then 10 s later;
 * remote/remoteLink.ts). The assistant waits this long for that before it opens a new pairing page on the phone, which
 * would pair it a second time (a second device entry, the new key replacing the page's). "Erneut am Handy öffnen" opens
 * it at once. */
export const RECONNECT_GRACE_MS = 15_000;

const sourceTexts: Record<NonNullable<RemoteUsbStatus["source"]>, string> = {
  chosen: msg("Gefunden im gewählten Ordner."), emberdeck: msg("Von Google geladen und geprüft."), androidSdk: msg("Gefunden im Android SDK."),
  installed: msg("Gefunden in einer Installation (winget, scoop oder Chocolatey)."), path: msg("Gefunden über PATH."),
};
const adbTexts: Record<Exclude<RemoteUsbStatus["adb"], "ok">, string> = {
  missing: msg("Fehlt noch."),
  hashChanged: msg("Die Dateien im gewählten adb-Ordner haben sich geändert. Hast du sie selbst aktualisiert, den Ordner unter „Erweitert“ erneut wählen."),
  versionMismatch: msg("Ein adb in anderer Version läuft schon (zum Beispiel von Android Studio). Dieses beenden oder seinen Ordner unter „Erweitert“ wählen."),
  failed: msg("adb ließ sich nicht starten."),
  unknown: msg("Wird gesucht …"),
};
const downloadErrors: Record<string, string> = {
  offline: msg("Keine Verbindung zu Google. Internet prüfen und erneut versuchen."),
  checksum: msg("Die Prüfsumme stimmt nicht mit Googles Angabe überein. Nichts wurde installiert."),
  size: msg("Die Größe stimmt nicht mit Googles Angabe überein. Nichts wurde installiert."),
  signature: msg("adb.exe trägt keine gültige Signatur von Google. Nichts wurde installiert."),
  redirect: msg("Der Download wurde auf eine fremde Adresse umgeleitet und abgebrochen."),
  manifest: msg("Googles Liste der Werkzeuge ließ sich nicht lesen."),
  archive: msg("Das Archiv ist unvollständig oder enthält Unerwartetes. Nichts wurde installiert."),
  disk: msg("Das Werkzeug ließ sich nicht speichern."),
};
const downloadFailed = msg("Das Android-Werkzeug ließ sich nicht laden.");
const stateTexts: Record<RemoteUsbStatus["devices"][number]["state"], string> = {
  device: msg("verbunden"), unauthorized: msg("Am Handy erlauben"), offline: msg("offline"), wireless: msg("Nur per USB-Kabel."),
};
const vendors = [
  [msg("Samsung"), msg("Einstellungen → Telefoninfo → Softwareinformationen → siebenmal auf „Buildnummer“ tippen. Dann Einstellungen → Entwickleroptionen → „USB-Debugging“.")],
  [msg("Google Pixel"), msg("Einstellungen → Über das Telefon → siebenmal auf „Build-Nummer“ tippen. Dann Einstellungen → System → Entwickleroptionen → „USB-Debugging“.")],
  [msg("Xiaomi / Redmi"), msg("Einstellungen → Über das Telefon → siebenmal auf „OS-Version“ (älter: „MIUI-Version“) tippen. Dann Weitere Einstellungen → Entwickleroptionen → „USB-Debugging“.")],
  [msg("Andere"), msg("Einstellungen → Über das Telefon → siebenmal auf „Build-Nummer“ tippen. Die Entwickleroptionen stehen danach meist unter „System“.")],
] as const;

/** Bytes as megabytes with one decimal, in the interface's language ("3,1" in German, "3.1" in English). */
const megabytes = (bytes: number) => (bytes / 1e6).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** The USB line: what is true now (the switch shows the wish). "Bereit" only once adb is there as well. */
function usbLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  const usb = s.usb;
  if (!usb.enabled) return { tone: "off", text: t("Aus.") };
  if (s.usage === "panel" || !s.enabled) return { tone: "off", text: t("Pausiert, solange Handy & Tablet aus ist.") };
  if (usb.listening && usb.adb !== "ok") {
    if (usb.download?.state === "running") return { tone: "off", text: t("Lädt das Android-Werkzeug …") };
    if (usb.adb === "unknown") return { tone: "off", text: t("Startet …") };
    return { tone: "warn", text: usb.adb === "missing" ? t("Eingeschaltet, aber das Android-Werkzeug fehlt noch.") : t("Eingeschaltet, aber das Android-Werkzeug ist nicht bereit.") };
  }
  if (usb.listening) return { tone: "ok", text: t("Bereit für ein Android-Gerät am USB-Kabel.") };
  if (usb.reason === null) return { tone: "off", text: t("Startet …") };
  const reason = notListeningReason({ ...s, reason: usb.reason });
  return { tone: "warn", text: reason ? t("Eingeschaltet, aber noch nicht erreichbar: {reason}", { reason }) : t("Eingeschaltet, aber noch nicht erreichbar.") };
}

/** Why the server refused the page opened over the cable (host: RemoteRefusalCodes), one sentence each. */
const hostText = msg("Die Adresse kam in anderer Form an als erwartet. Tippe sie genau so ein, wie sie hier steht.");
const refusalTexts: Record<string, string> = {
  "fetch-site": msg("Der Browser hat die Seite als Aufruf aus einer anderen App gemeldet. Das lässt EmberDeck zum Schutz nicht zu; von Hand eingetippt klappt es."),
  "host-mismatch": hostText,
  "host-missing": hostText,
  rate: msg("Zu viele Versuche in kurzer Zeit. Kurz warten, dann erneut öffnen."),
  busy: msg("Der PC nimmt gerade keine weitere Verbindung an. Kurz warten, dann erneut öffnen."),
};
const refusalOther = msg("Tippe die Adresse von Hand ein und kopple mit dem kurzen Code.");

/** What came of the page opened over the cable (a host without `state`: Android's answer alone). */
const openStateOf = (opened: NonNullable<RemoteUsbStatus["opened"]>): RemoteUsbOpenState => opened.state ?? (opened.ok ? "confirmed" : "failed");

/** The address to type on the phone (its own 127.0.0.1, never the name localhost, without the one-time secret) and the
 * short code. */
function ManualAddress({ status }: { status: RemoteStatus }) {
  // Two calm groups: the address large enough to type off the screen, the short code set apart below it.
  return <div className="usb-manual">
    <div className="usb-manual-group">
      <p className="usb-manual-label">{t("Am Handy in die Adresszeile des Browsers eintippen:")}</p>
      <p className="device-pair-address">{`http://127.0.0.1:${status.port}`}</p>
    </div>
    {status.pairing ? <div className="usb-manual-group usb-manual-code">
      <p className="usb-manual-label">{t("Dann auf der Seite mit diesem kurzen Code koppeln, nicht per QR:")}</p>
      <p className="device-pair-code">{status.pairing.code}</p>
    </div> : <p className="muted">{t("Für einen neuen kurzen Code „Erneut am Handy öffnen“ wählen.")}</p>}
  </div>;
}

/** Step 4's result: "geöffnet" only once this phone paired over the cable with the opening's own secret (host:
 * RemoteController.OpenOnPhone); a page that merely reached the PC is "loaded" (with several phones on the cable it may be
 * another one's, so the address and the short code stay in view); otherwise what happened and the next step. */
function OpenResult({ sending, opened, status, showAddress, onShowAddress, several, gone, waiting }: {
  sending: boolean; opened: RemoteUsbStatus["opened"]; status: RemoteStatus; showAddress: boolean; onShowAddress: () => void;
  several: boolean; gone: boolean; waiting: boolean;
}) {
  if (sending) return <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />{t("Öffnet die Seite am Handy …")}</p>;
  // A phone connected over the cable before is back: its page may connect again by itself (RECONNECT_GRACE_MS).
  if (waiting) return <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
    {t("Das Handy ist wieder am Kabel. Wartet kurz, ob sich die Seite am Handy von selbst wieder verbindet …")}</p>;
  // Paired before and disconnected since: the old result says nothing any more.
  if (gone) return <p className="muted" role="status">{t("Das Handy ist nicht mehr verbunden. Zum neuen Verbinden die Seite erneut am Handy öffnen.")}</p>;
  if (!opened) return null;
  const state = openStateOf(opened);
  if (state === "opening") return <p className="muted" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />
    {t("Die Seite ist am Handy aufgerufen. Warte, bis sie den PC erreicht …")}</p>;
  // The pairing with this opening's secret arrived: started on the phone, but the app that took the link could be
  // another one than the browser – the PC's comparison code is the check (threat model T30).
  if (state === "confirmed") return <p className="muted" role="status">{t("Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und bestätige erst dann.")}</p>;
  if (state === "loaded") return <div role="status">
    <p className="muted">{t("Eine Seite hat den PC über das Kabel erreicht. Koppelt sich das Handy, fragt der PC gleich nach dem Vergleichscode.")}</p>
    {several && <>
      <p className="muted">{t("Mehrere Geräte hängen am Kabel. Kommt keine Abfrage, die Adresse am richtigen Handy von Hand eintippen.")}</p>
      <ManualAddress status={status} />
    </>}
  </div>;
  if (state === "failed") return <div className="info-box usb-open-problem" role="note">
    <p>{t("Das Handy hat die Seite nicht geöffnet. Am Handy http://127.0.0.1:{port} eintippen und auf dieser Seite mit dem kurzen Code koppeln, nicht per QR.", { port: status.port })}</p>
    {status.pairing && <p className="device-pair-code">{status.pairing.code}</p>}
  </div>;
  return <div className="info-box usb-open-problem" role="alert">
    {state === "refused" ? <div className="usb-open-why">
      <p className="usb-open-title">{t("EmberDeck hat die Seite am Handy abgewiesen (Grund: {code}).", { code: opened.code ?? "?" })}</p>
      <p>{t(refusalTexts[opened.code ?? ""] ?? refusalOther)}</p>
    </div> : <div className="usb-open-why">
      <p className="usb-open-title">{t("Vom Handy ist nichts am PC angekommen.")}</p>
      <p>{t("Vielleicht blockiert der Browser den Aufruf, oder eine andere App hat den Link geöffnet. EmberDeck prüft die USB-Weiterleitung neu. Danach erneut öffnen oder die Adresse von Hand eintippen.")}</p>
      <p className="muted">{t("Kommt die Seite am Handy noch (etwa nach der Wahl des Browsers), geht es hier von selbst weiter.")}</p>
    </div>}
    {showAddress ? <ManualAddress status={status} />
      : <button className="secondary-button" onClick={onShowAddress}>{t("Adresse zum Abtippen anzeigen")}</button>}
  </div>;
}

type StepState = "done" | "active" | "todo";
/** One step of the checklist: done with a tick, the active one with its number in an accent ring (and "aria-current"),
 * the ones to come with their number, calm. */
function Step({ state, number, title, children }: { state: StepState; number: number; title: string; children?: ReactNode }) {
  return <li className="usb-step" data-state={state} aria-current={state === "active" ? "step" : undefined}>
    <span className="usb-step-mark" aria-hidden="true">{state === "done" ? <Check size={16} /> : number}</span>
    <div><strong>{title}</strong>{state === "done" && <span className="sr-only">{t("erledigt")}</span>}{children}</div>
  </li>;
}

export function RemoteUsb({ status, take }: { status: RemoteStatus; take: (status: RemoteStatus | undefined) => unknown }) {
  const { run } = useDeckActions();
  const open = useOpenLink();
  const id = useId();
  const usb = status.usb;
  const line = usbLine(status);
  const running = usb.enabled && usb.listening;
  const download = usb.download ?? null;
  const toolReady = usb.adb === "ok";
  const onCable = usb.devices.filter((d) => d.state !== "wireless");
  const ready = onCable.find((d) => d.state === "device");
  // Ready and forwarded: EmberDeck's own rule stands for exactly this phone (else its 127.0.0.1 may be another app's).
  const forwarded = onCable.find((d) => d.state === "device" && d.reversed);
  const asking = onCable.some((d) => d.state === "unauthorized");
  const done = status.devices.find((d) => d.connected && d.secure);
  // The EmberDeck app is the way over the cable where the host knows it for this phone (RemoteAppState: not "unavailable",
  // i.e. this build ships it); "Stattdessen im Browser öffnen" chooses the earlier way (the page opened in the browser).
  const app = appOf(ready?.app);
  const [browserWay, setBrowserWay] = useState(false);
  const viaApp = !!app && !browserWay;
  // Step 4 by itself: once per phone that is ready and forwarded, while no phone is connected over USB yet (not with the app).
  const openFor = running && toolReady && !done && !viaApp ? forwarded?.serial : undefined;
  const tried = useRef(new Set<string>());
  const [opening, setOpening] = useState(false);
  // The phone was connected over USB and is not any more (disconnected on the PC or the phone): the last result is old.
  const [gone, setGone] = useState(false);
  const wasDone = useRef(false);
  // The devices connected over the cable while the assistant is open: their page lives on the phone's 127.0.0.1 and
  // signs in again by itself (a disconnected device does not say over which way it was paired, so only these count).
  const [cableIds, setCableIds] = useState<readonly string[]>([]);
  // The phone whose page the assistant waits for after it came back (RECONNECT_GRACE_MS), instead of opening a new one.
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  const forwardedSerial = forwarded?.serial;
  const lastForwarded = useRef<string | undefined>(undefined);
  const doneId = done?.id;
  useEffect(() => {
    if (doneId) { wasDone.current = true; setGone(false); setWaitingFor(null); setCableIds((ids) => ids.includes(doneId) ? ids : [...ids, doneId]); return; }
    if (!wasDone.current) return;
    wasDone.current = false;
    setGone(true);
    // Its page went away while the phone stays on the cable (closed, or the phone asleep): it is paired, so nothing opens
    // by itself ("Erneut am Handy öffnen" does), also when it was connected before the assistant opened.
    if (lastForwarded.current) tried.current.add(lastForwarded.current);
  }, [doneId]);
  // One of them is still paired and not connected: the phone on the cable may be it, its page coming back by itself.
  const mayComeBack = !done && status.devices.some((d) => cableIds.includes(d.id) && !d.connected);
  // The phone or its forwarding went away (unplugged, the rule gone): when it is back, the assistant starts over for it
  // (a phone connected here before gets RECONNECT_GRACE_MS first).
  useEffect(() => {
    const before = lastForwarded.current;
    lastForwarded.current = forwardedSerial;
    if (before && before !== forwardedSerial) { tried.current.delete(before); setGone(false); setWaitingFor(null); }
  }, [forwardedSerial]);
  // The pairing window the assistant opens (remote.usb.open) ends when the assistant goes away before the phone is
  // paired, as the pairing dialog's does. Checked a moment later, so StrictMode's trial unmount ends nothing.
  const windowState = useRef({ opened: false, paired: false });
  useLayoutEffect(() => { windowState.current.paired = !!done; });
  const mountedAs = useRef<object | null>(null);
  useEffect(() => {
    const token = {};
    mountedAs.current = token;
    return () => {
      queueMicrotask(() => {
        const state = windowState.current;
        if (mountedAs.current !== token || !state.opened || state.paired) return;
        state.opened = false;
        void run("remote.pair.cancel", {}, { quiet: true });
      });
    };
  }, [run]);
  const openOnPhone = (serial: string) => {
    // Opened (by itself or by hand): no second opening for it after a wait.
    tried.current.add(serial);
    setWaitingFor(null);
    setOpening(true);
    setShowAddress(false);
    setGone(false);
    windowState.current.opened = true;
    // Never stuck on "Öffnet …" when the call fails (the button to open again comes back).
    void run("remote.usb.open", { serial }).then(take).finally(() => setOpening(false));
  };
  // "Programme und Shortcuts starten" switched off again returns to the level the device had before (never quietly more rights): the
  // last level below "launch" seen here, so a change made elsewhere (the device centre) counts too; once restored it is
  // forgotten. Unknown (switched on elsewhere before this was open): "Nur ansehen".
  const tierBefore = useRef(new Map<string, RemoteTierName>());
  useLayoutEffect(() => { if (done && done.tier !== "launch") tierBefore.current.set(done.id, done.tier); });
  const setLaunch = (device: RemoteDeviceInfo, on: boolean) => {
    if (on && device.tier !== "launch") tierBefore.current.set(device.id, device.tier);
    const tier: RemoteTierName = on ? "launch" : tierBefore.current.get(device.id) ?? "view";
    if (!on) tierBefore.current.delete(device.id);
    void run("remote.device.set", { id: device.id, tier }).then(take);
  };
  // Step 4 by itself, once per phone: at once for a phone not connected here before; for one that was (its page may sign
  // in again over the cable by itself), only after RECONNECT_GRACE_MS without that – a new pairing page would pair it a
  // second time.
  const autoOpen = useEffectEvent((serial: string) => {
    if (tried.current.has(serial)) return;
    tried.current.add(serial);
    if (mayComeBack) setWaitingFor(serial);
    else openOnPhone(serial);
  });
  // (A phone that went away is forgotten in `tried` above, so it counts anew once it is back.)
  useEffect(() => { if (openFor) autoOpen(openFor); }, [openFor]);
  const openAfterWait = useEffectEvent((serial: string) => openOnPhone(serial));
  useEffect(() => {
    // Ended early when the page came back, the phone went away again or it was opened by hand (each clears it).
    if (!waitingFor) return;
    const timer = window.setTimeout(() => openAfterWait(waitingFor), RECONNECT_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [waitingFor]);
  // No phone on the cable for a while: the calm driver hint.
  const waiting = running && toolReady && onCable.length === 0;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => setSlow(true), NO_DEVICE_HINT_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  const awaitingPage = !!waitingFor && waitingFor === forwarded?.serial;
  // While waiting, the result of the opening before the phone went away says nothing any more either.
  const opened = !gone && !awaitingPage && usb.opened && usb.opened.serial === forwarded?.serial ? usb.opened : null;
  const openState = opened ? openStateOf(opened) : null;
  // More than one phone forwarded: a page that reached the PC may be another one's.
  const several = onCable.filter((d) => d.state === "device" && d.reversed).length > 1;
  // "Adresse zum Abtippen anzeigen": once asked for, it stays until the next opening.
  const [showAddress, setShowAddress] = useState(false);
  const stepState = (isDone: boolean, isActive: boolean): StepState => isDone ? "done" : isActive ? "active" : "todo";
  const toolStep = stepState(toolReady, true);
  const cableStep = stepState(onCable.length > 0, toolReady);
  const allowStep = stepState(!!ready, onCable.length > 0);
  const openStep = stepState(!!done, !!ready);

  return <section className="remote-usb" aria-labelledby={id}>
    <h3 id={id}>{t("Per USB (Android)")}</h3>
    <Toggle label={t("USB-Verbindung erlauben")} checked={usb.enabled} onChange={(enabled) => void run("remote.usb", { enabled }).then(take)}
      detail={t("Ein Android-Gerät am Kabel verbindet sich ohne WLAN. Fehlt das Android-Werkzeug, lädt EmberDeck es von Google (ca. 8 MB).")} />
    <p className="muted remote-usb-licence">{t("Mit dem Laden gelten die Lizenzbedingungen von Google für die Android SDK Platform-Tools.")}{" "}
      <button className="text-button" onClick={() => open(LICENCE_URL)}>{t("Lizenzbedingungen")}</button></p>
    <p className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />{line.text}</p>

    {usb.enabled && <ol className="usb-steps" aria-label={t("Einrichtung per USB")}>
      <Step state={toolStep} number={1}title={t("Android-Werkzeug (adb)")}>
        {toolReady ? <p className="muted">{t(sourceTexts[usb.source ?? "path"])}</p>
          : download?.state === "running" ? <div className="usb-download">
            <div className="usb-progress" role="progressbar" aria-label={t("Android-Werkzeug wird geladen")} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={download.total ? Math.round((download.done / download.total) * 100) : 0}>
              <span style={{ width: `${download.total ? (download.done / download.total) * 100 : 0}%` }} />
            </div>
            <p className="muted">{download.total
              ? t("Wird von Google geladen … {done} von {total} MB", { done: megabytes(download.done), total: megabytes(download.total) })
              : t("Verbinde mit Google …")}</p>
            <button className="secondary-button" onClick={() => void run("remote.adb.cancel").then(take)}>{t("Abbrechen")}</button>
          </div>
          : download?.state === "failed" ? <div className="info-box" role="alert">
            <p>{t(downloadErrors[download.error ?? ""] ?? downloadFailed)}</p>
            <button className="secondary-button" onClick={() => void run("remote.adb.download").then(take)}><RefreshCw size={16} aria-hidden="true" />{t("Erneut versuchen")}</button>
          </div>
          : <>
            <p className="muted">{t(adbTexts[usb.adb as Exclude<RemoteUsbStatus["adb"], "ok">])}</p>
            {usb.adb === "missing" && <button className="primary-button" onClick={() => void run("remote.adb.download").then(take)}>{t("Android-Werkzeug laden (von Google, ca. 8 MB)")}</button>}
            {usb.adb === "versionMismatch" && usb.source === "emberdeck" && <button className="secondary-button" onClick={() => void run("remote.adb.download").then(take)}>
              <RefreshCw size={16} aria-hidden="true" />{t("Werkzeug aktualisieren")}</button>}
          </>}
      </Step>
      <Step state={cableStep} number={2}title={t("Handy per USB-Kabel verbinden")}>
        {cableStep !== "done" && <>
          <p className="muted">{t("Am Handy Entwickleroptionen und USB-Debugging einschalten, dann mit einem Datenkabel verbinden (ein reines Ladekabel reicht nicht).")}</p>
          {vendors.map(([name, how]) => <details key={name} className="mode-more usb-vendor"><summary>{t(name)}</summary><p>{t(how)}</p></details>)}
        </>}
        {slow && <div className="info-box" role="note">
          <p>{t("Handy wird nicht erkannt? Datenkabel prüfen, USB-Debugging an? Manche Hersteller brauchen einen USB-Treiber (z. B. Samsung).")}</p>
          <div className="help-actions">{DRIVERS.map(([label, url]) => <button key={url} className="text-button" onClick={() => open(url)}>{t(label)}</button>)}</div>
        </div>}
      </Step>
      <Step state={allowStep} number={3}title={t("Am Handy zulassen")}>
        {asking && !ready && <p className="usb-allow" role="note">{t("Am Handy „USB-Debugging zulassen“ tippen (am besten „Immer von diesem Computer zulassen“).")}</p>}
      </Step>
      {viaApp && ready && app ? <Step state={openStep} number={4} title={t("EmberDeck-App")}>
        <RemoteUsbAppStep take={take} serial={ready.serial} app={app} done={!!done} onBrowser={() => setBrowserWay(true)}
          onOpened={() => { windowState.current.opened = true; }} />
      </Step> : <Step state={openStep} number={4}title={t("Seite am Handy öffnen und koppeln")}>
        {app && openStep === "active" && <button className="text-button" onClick={() => setBrowserWay(false)}>{t("Stattdessen die EmberDeck-App verwenden")}</button>}
        {openStep === "active" && <OpenResult sending={opening} opened={opened} status={status} several={several} gone={gone && !!forwarded}
          waiting={awaitingPage} showAddress={showAddress} onShowAddress={() => setShowAddress(true)} />}
        {openStep === "active" && !forwarded && !opening && <p className="muted">{t("Wartet auf die Weiterleitung zum Handy …")}</p>}
        {openStep === "active" && forwarded && !opening && openState !== "opening" && <button className="secondary-button usb-open-again" onClick={() => openOnPhone(forwarded.serial)}>
          <RefreshCw size={15} aria-hidden="true" />{t("Erneut am Handy öffnen")}</button>}
      </Step>}
      <Step state={done ? "done" : "todo"} number={5}title={t("Fertig")}>
        {done && <>
          {/* The app needs no home-screen shortcut: that tip is for the page in the browser. */}
          <p className="muted">{isAppClient(done.lastClient) ? t("„{name}“ ist per USB verbunden.", { name: done.name })
            : t("„{name}“ ist per USB verbunden. Tipp: die Seite am Handy auf den Startbildschirm legen.", { name: done.name })}</p>
          {/* The words of the rights model (grants.ts), as in the pairing dialog and the device centre. */}
          <Toggle label={t(rightLabels.launch)} checked={done.tier === "launch"} detail={t(rightDetails.launch)}
            onChange={(on) => setLaunch(done, on)} />
          <LaunchWarning tier={done.tier} />
        </>}
      </Step>
    </ol>}

    {usb.enabled && usb.devices.some((d) => appOf(d.app)) && <Toggle label={t("App automatisch aktualisieren")} checked={status.appAutoUpdate !== false}
      detail={t("Hängt das Handy am Kabel und ist die App älter als die mitgelieferte, spielt EmberDeck die neue Version auf. Ohne Kabel ändert sich nichts.")}
      onChange={(on) => void run("remote.app.autoUpdate", { on }).then(() => run("remote.status")).then(take)} />}
    {usb.enabled && usb.devices.length > 0 && <ul className="remote-usb-devices" aria-label={t("Geräte am Kabel")}>
      {usb.devices.map((d) => <li key={d.serial}><code>{d.model ?? d.serial}</code>{" · "}{t(stateTexts[d.state])}
        {/* Review FX3 M-1: the fallback rule on every address of the phone is said here too, not only in the help. */}
        {d.reversed && d.wide && <>{" · "}{t("Weiterleitung auch im WLAN des Handys erreichbar (Es klappt nicht? erklärt es)")}</>}</li>)}
    </ul>}
    {running && <p className="muted">{usb.reverse ? t("Weiterleitung aktiv.") : t("Keine Weiterleitung aktiv.")}</p>}
    {usb.enabled && <TroubleshootButton device="android" via="usb" label={t("Es klappt nicht? Hilfe für das USB-Kabel")} />}
    <p className="info-box" role="note">{t("USB-Debugging nach Gebrauch abschalten.")}{" "}{t("Manche Banking-Apps starten nicht, solange USB-Debugging an ist.")}</p>
    <details className="mode-more">
      <summary>{t("Erweitert: eigenes adb verwenden")}</summary>
      <p className="muted">{t("Statt des geladenen Werkzeugs einen Ordner mit adb.exe wählen (zum Beispiel Googles „platform-tools“). EmberDeck merkt sich die Prüfsummen der Dateien.")}</p>
      <button className="secondary-button" onClick={() => void run("remote.adb.choose").then(take)}><FolderOpen size={16} aria-hidden="true" />{t("adb-Ordner wählen")}</button>
    </details>
  </section>;
}
