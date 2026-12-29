// Einstellungen → Handy & Tablet → "Per USB (Android)": the USB assistant (rulings R25, R30, R37) as one list. The pairing
// dialog and the setup show the same, one step at a time (devices/pair). An Android phone gets the EmberDeck app over the
// cable: EmberDeck installs it through adb, opens it and pairs it (RemoteUsbApp.tsx); from then on the app uses the cable
// while it is in and the Wi-Fi without it. The phone reaches EmberDeck through adb reverse on its own
// 127.0.0.1 (host: AdbBridge, the 127.0.0.1 listener). The default-on state never downloads tools on its own. If adb is
// missing the checklist offers a download. Manually switching "USB-Verbindung erlauben" on is the person's one click: with
// no adb found the host loads Google's platform-tools (checked: manifest checksum, signature, pinned; AdbDownloader).
// Everything after that follows the host's status in a live checklist: the tool, the phone on the cable (vendor hints, a
// driver hint after 20 s without a device), "zulassen" on the phone, the app, done – with the optional tier "Programme
// starten" (over the cable and, since ruling R44, over Wi-Fi: with the warning that Wi-Fi is unencrypted,
// devices/UsbSection.tsx). A phone paired in the browser before keeps working and is offered the app, never given it
// unasked. The status says what is true: the listener (its reason from devices/statusLine.ts), adb, the devices adb lists
// (one paired over the network is listed but never forwarded: "Nur per USB-Kabel.") and the forwarding. "adb-Ordner wählen"
// waits under "Erweitert".
import "../locales/en-app-pc";
import "../locales/en-pair35";
import "../locales/en-remote-pc";
import "../locales/en-usb";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, FolderOpen, RefreshCw } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import type { RemoteDeviceInfo, RemoteStatus, RemoteTierName, RemoteUsbStatus } from "../commands";
import { appOf, isAppClient } from "../devices/appCodes";
import { OrientationPreference } from "../devices/OrientationPreference";
import { kindNoun } from "../devices/pair/kinds";
import { LaunchWarning } from "../devices/UsbSection";
import { msg, t } from "../i18n";
import { useOpenLink } from "../InfoWidgets";
import { rightDetails, rightLabels } from "../remote/grants";
import { CableChoice } from "./CableChoice";
import { Toggle } from "./controls";
import { Marked } from "./Marked";
import { PortHint } from "./PortHint";
import { RemoteUsbAppStep } from "./RemoteUsbApp";
import { TroubleshootButton } from "./TroubleshootButton";
import { debuggingBrands, deviceOnCable, downloadProblem, DRIVERS, LICENCE_URL, megabytes, sourceTexts, usbLine, useCable } from "./usbAssistant";
export { NO_DEVICE_HINT_MS } from "./usbAssistant";

const adbTexts: Record<Exclude<RemoteUsbStatus["adb"], "ok">, string> = {
  missing: msg("Fehlt noch."),
  hashChanged: msg("Die Dateien im gewählten adb-Ordner haben sich geändert. Hast du sie selbst aktualisiert, den Ordner unter „Erweitert“ erneut wählen."),
  versionMismatch: msg("Ein adb in anderer Version läuft schon (zum Beispiel von Android Studio). Dieses beenden oder seinen Ordner unter „Erweitert“ wählen."),
  failed: msg("adb ließ sich nicht starten."),
  unknown: msg("Wird gesucht …"),
};
const stateTexts: Record<RemoteUsbStatus["devices"][number]["state"], string> = {
  device: msg("verbunden"), unauthorized: msg("Am Handy erlauben"), offline: msg("offline"), wireless: msg("Nur per USB-Kabel."),
};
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
  const download = usb.download ?? null;
  const { onCable, ready, asking, running, toolReady, slow } = useCable(status);
  // Done: the app is connected over the cable, or a device that was not there when the assistant opened (or when the
  // person picked the phone, below).
  const ids = () => new Set(status.devices.map((d) => d.id));
  const [before, setBefore] = useState(ids);
  const { done, browser: inBrowser, apps } = deviceOnCable(status.devices, before);
  // The phone the app goes on: the only one on the cable. Of several – also one that still has to allow the PC – the person
  // picks it, and when it comes off before it is paired, no other one takes its place by itself.
  const [picked, setPicked] = useState<{ serial: string; paired: boolean } | null>(null);
  const several = onCable.length > 1, found = picked && ready.find((d) => d.serial === picked.serial);
  const slipped = !!picked && !picked.paired && !found && ready.length > 0;
  const phone = found ?? (several || slipped ? null : ready[0] ?? null);
  // With several there it is done for the one that came just now, or when every one of them has its app connected.
  const settled = !!done && !slipped && (!several || apps >= onCable.length || !before.has(done.id));
  if (found && settled && !picked.paired) setPicked({ ...picked, paired: true });
  const pick = (serial: string) => { if (serial !== picked?.serial) { setPicked({ serial, paired: false }); setBefore(ids()); } };
  // The pairing window the assistant opens (remote.app.open) ends when the assistant goes away before the phone is
  // paired, as the pairing dialog's does. Checked a moment later, so StrictMode's trial unmount ends nothing.
  const windowState = useRef({ opened: false, paired: false });
  useLayoutEffect(() => { windowState.current.paired = settled; });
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
  const stepState = (isDone: boolean, isActive: boolean): StepState => isDone ? "done" : isActive ? "active" : "todo";
  const toolStep = stepState(toolReady, true);
  const cableStep = stepState(onCable.length > 0, toolReady);
  const allowStep = stepState(ready.length > 0, onCable.length > 0);
  const openStep = stepState(settled, ready.length > 0);
  const allow = <p className="usb-allow" role="note">{t("Am Handy „USB-Debugging zulassen“ tippen (am besten „Immer von diesem Computer zulassen“).")}</p>;

  return <section className="remote-usb" aria-labelledby={id}>
    <h3 id={id}>{t("Per USB (Android)")}</h3>
    <Toggle label={t("USB-Verbindung erlauben")} checked={usb.enabled} onChange={(enabled) => void run("remote.usb", { enabled }).then(take)}
      detail={usb.enabled ? t("So kommt die EmberDeck-App aufs Handy. Fehlt das Werkzeug dafür, lädst du es unten von Google (ca. 8\u00a0MB).")
        : t("So kommt die EmberDeck-App aufs Handy. Fehlt das Android-Werkzeug, lädt EmberDeck es von Google (ca. 8\u00a0MB).")} />
    <p className="muted remote-usb-licence">{t("Mit dem Laden gelten die Lizenzbedingungen von Google für die Android SDK Platform-Tools.")}{" "}
      <button className="text-button" onClick={() => open(LICENCE_URL)}>{t("Lizenzbedingungen")}</button></p>
    <p className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />{line.text}</p>
    <PortHint status={status} take={take} way="usb" said />

    {usb.enabled && <ol className="usb-steps" aria-label={t("Einrichtung per USB")}>
      <Step state={toolStep} number={1} title={t("Android-Werkzeug (adb)")}>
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
            <p>{downloadProblem(download.error)}</p>
            <button className="secondary-button" onClick={() => void run("remote.adb.download").then(take)}><RefreshCw size={16} aria-hidden="true" />{t("Erneut versuchen")}</button>
          </div>
          : <>
            <p className="muted">{t(adbTexts[usb.adb as Exclude<RemoteUsbStatus["adb"], "ok">])}</p>
            {usb.adb === "missing" && <button className="primary-button" onClick={() => void run("remote.adb.download").then(take)}>{t("Android-Werkzeug laden (von Google, ca. 8\u00a0MB)")}</button>}
            {usb.adb === "versionMismatch" && usb.source === "emberdeck" && <button className="secondary-button" onClick={() => void run("remote.adb.download").then(take)}>
              <RefreshCw size={16} aria-hidden="true" />{t("Werkzeug aktualisieren")}</button>}
          </>}
      </Step>
      <Step state={cableStep} number={2} title={t("Handy per USB-Kabel verbinden")}>
        {cableStep !== "done" && <>
          <p className="muted">{t("Am Handy Entwickleroptionen und USB-Debugging einschalten, dann mit einem Datenkabel verbinden (ein reines Ladekabel reicht nicht).")}</p>
          {debuggingBrands.map(({ id: brand, name, steps }) => <details key={brand} className="mode-more usb-vendor"><summary>{t(name)}</summary>
            <ol>{steps.map((step) => <li key={step}><Marked text={t(step)} /></li>)}</ol></details>)}
        </>}
        {slow && <div className="info-box" role="note">
          <p>{t("Handy wird nicht erkannt? Datenkabel prüfen, USB-Debugging an? Manche Hersteller brauchen einen USB-Treiber (z. B. Samsung).")}</p>
          <div className="help-actions">{DRIVERS.map(([label, url]) => <button key={url} className="text-button" onClick={() => open(url)}>{t(label)}</button>)}</div>
        </div>}
      </Step>
      <Step state={allowStep} number={3} title={t("Am Handy zulassen")}>
        {asking && !ready.length && allow}
      </Step>
      <Step state={openStep} number={4} title={t("EmberDeck-App")}>
        {ready.length > 0 && (several || slipped) && <>
          <CableChoice phones={ready} picked={phone?.serial ?? null} onPick={pick} label={settled ? t("Gerät am Kabel")
            : slipped ? t("Das Kabel ist ab. Stecke dein {device} wieder an, oder wähle ein anderes Gerät.", { device: kindNoun("android-phone") })
            : t("Mehrere Geräte hängen am Kabel. Welches soll es sein?")} />
          {asking && allow}
        </>}
        {phone ? <RemoteUsbAppStep key={phone.serial} take={take} serial={phone.serial} app={phone.app} forwarded={!!phone.reversed} done={settled} browserDevice={inBrowser?.name}
          opened={usb.opened?.serial === phone.serial ? usb.opened : null} refused={status.pairingState === "declined" || status.pairingState === "ended"} onOpened={() => { windowState.current.opened = true; }} />
          : !ready.length && <p className="muted">{t("EmberDeck installiert die App auf dem Handy, öffnet und koppelt sie.")}</p>}
      </Step>
      <Step state={done ? "done" : "todo"} number={5} title={t("Fertig")}>
        {done && <>
          <p className="muted">{t("„{name}“ ist per USB verbunden.", { name: done.name })}{" "}
            {/* Without the cable the app needs the home network, and the address the PC gave it over the cable. */}
            {status.listening && !done.appAddressOld ? t("Du kannst das Kabel abziehen: Die App läuft über dein WLAN weiter.")
              : t("Ohne Kabel läuft die App, sobald das Heimnetz bereit ist.")}</p>
          <OrientationPreference device={done} take={take} />
          {/* The words of the rights model (grants.ts), as in the pairing dialog and the device centre. */}
          <Toggle label={t(rightLabels.launch)} checked={done.tier === "launch"} detail={t(rightDetails.launch)}
            onChange={(on) => setLaunch(done, on)} />
          <LaunchWarning tier={done.tier} />
        </>}
      </Step>
    </ol>}

    {usb.enabled && (usb.devices.some((d) => appOf(d.app)) || status.devices.some((d) => isAppClient(d.lastClient))) && <Toggle label={t("App automatisch aktualisieren")} checked={status.appAutoUpdate !== false}
      detail={t("Hängt das Handy am Kabel und ist die App älter als die mitgelieferte, spielt EmberDeck die neue Version auf. Ohne Kabel ändert sich nichts.")}
      onChange={(on) => void run("remote.app.autoUpdate", { on }).then(() => run("remote.status")).then(take)} />}
    {usb.enabled && usb.devices.length > 0 && <ul className="remote-usb-devices" aria-label={t("Geräte am Kabel")}>
      {usb.devices.map((d) => <li key={d.serial}><code>{d.model ?? d.serial}</code>{" · "}{t(stateTexts[d.state])}
        {/* Review FX3 M-1: the fallback rule on every address of the phone is said here too, not only in the help. */}
        {d.reversed && d.wide && <>{" · "}{t("Weiterleitung auch im WLAN des Handys erreichbar (Es klappt nicht? erklärt es)")}</>}</li>)}
    </ul>}
    {running && <p className="muted">{usb.reverse ? t("Weiterleitung aktiv.") : t("Keine Weiterleitung aktiv.")}</p>}
    {usb.enabled && <TroubleshootButton device="android" via="usb" label={t("Es klappt nicht? Hilfe für das USB-Kabel")} />}
    <p className="info-box" role="note">{t("USB-Debugging nach Gebrauch abschalten; für ein App-Update kurz wieder einschalten.")}{" "}{t("Manche Banking-Apps starten nicht, solange USB-Debugging an ist.")}</p>
    <details className="mode-more">
      <summary>{t("Erweitert: eigenes adb verwenden")}</summary>
      <p className="muted">{t("Statt des geladenen Werkzeugs einen Ordner mit adb.exe wählen (zum Beispiel Googles „platform-tools“). EmberDeck merkt sich die Prüfsummen der Dateien.")}</p>
      <button className="secondary-button" onClick={() => void run("remote.adb.choose").then(take)}><FolderOpen size={16} aria-hidden="true" />{t("adb-Ordner wählen")}</button>
    </details>
  </section>;
}
