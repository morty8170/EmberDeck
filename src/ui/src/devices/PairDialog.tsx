// Pairing a phone or tablet from the PC (decisions A2 step 3, A6, E8): the QR code with its one-time secret (valid for
// 120 seconds, a bar shows what is left), the address and the short code for the iPhone's Home Screen app (10 minutes).
// It waits for the device: the host confirms it in its own Windows dialog with the comparison code, then the device is
// in the list, and the dialog says what it found (phone or tablet) and leads to its settings. Closing before that ends
// the pairing window. "Per USB-Kabel (Android)" shows the USB assistant instead (dialogs/RemoteUsb.tsx).
import "../locales/en-remote-pc";
import "../locales/en-vpn34";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckCircle2, RefreshCw, Smartphone, Tablet, Usb } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs";
import { ChoiceChips } from "../dialogs/controls";
import { RemoteUsb } from "../dialogs/RemoteUsb";
import { TroubleshootButton } from "../dialogs/TroubleshootButton";
import { locale, t } from "../i18n";
import { openSettingsTab } from "../IntegrationGuide";
import { PairingQr } from "../remote/PairingQr";
import { formLabel } from "./labels";
import { canPair } from "./statusLine";
import { useRemoteStatus } from "./useRemoteStatus";
import "./devices.css";

/** How long a QR code is valid (E8). */
const QR_SECONDS = 120;
const secondsUntil = (until: string | undefined, now: number) => {
  const end = until ? Date.parse(until) : Number.NaN;
  return Number.isNaN(end) ? 0 : Math.max(0, Math.ceil((end - now) / 1000));
};

export function PairDialog({ onClose, onSetUp }: { onClose: () => void; onSetUp: (deviceId: string) => void }) {
  const remote = useRemoteStatus();
  const { run } = useDeckActions();
  const status = remote.status;
  // The devices paired before the dialog opened: a new one in the list is the device just paired.
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  if (status && !known) setKnown(new Set(status.devices.map((d) => d.id)));
  const [asking, setAsking] = useState(false);
  const [cable, setCable] = useState(false);
  const started = useRef(false);
  // Whether a pairing window may be open (asked for, or shown) without a device having come: closing ends it.
  const windowState = useRef({ active: false, paired: false, cancelled: false });
  const start = () => {
    windowState.current.cancelled = false;
    setAsking(true);
    void run("remote.pair.start").then((next) => { remote.take(next); setAsking(false); });
  };
  // Starts once the status is known and the server listens (once, also in StrictMode's second effect run).
  useEffect(() => {
    if (!status || !canPair(status) || started.current) return;
    started.current = true;
    start();
  });
  const pairing = status?.pairing ?? null;
  const paired = status && known ? status.devices.find((d) => !known.has(d.id)) : undefined;
  const [now, setNow] = useState(() => Date.now());
  const counting = !!pairing && !paired;
  useEffect(() => {
    if (!counting) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [counting, pairing?.expires]);
  const qrLeft = Math.min(QR_SECONDS, secondsUntil(pairing?.expires, now));
  const codeLeft = secondsUntil(pairing?.manualExpires, now);
  useLayoutEffect(() => { Object.assign(windowState.current, { active: asking || !!pairing, paired: !!paired }); });
  // An open pairing window ends with the dialog (it would end by itself after 10 minutes), also while its start is
  // still on the way.
  const cancel = useCallback(() => {
    const state = windowState.current;
    if (!state.active || state.paired || state.cancelled) return;
    state.cancelled = true;
    void run("remote.pair.cancel", {}, { quiet: true });
  }, [run]);
  // Leaving without closing (the dialog goes away with its window) ends it as well. Checked a moment later, so the trial
  // unmount and remount of StrictMode in development does not end the window it has just opened.
  const mountedAs = useRef<object | null>(null);
  useEffect(() => {
    const token = {};
    mountedAs.current = token;
    return () => { queueMicrotask(() => { if (mountedAs.current === token) cancel(); }); };
  }, [cancel]);
  const close = () => { cancel(); onClose(); };
  // The remote access over a private VPN: the same pairing on the VPN listener's address (the person chooses which one the
  // QR code carries; browsers keep a pairing per address). Only the VPN listener runs: its address is the only one.
  const [address, setAddress] = useState<"lan" | "vpn">("lan");
  const vpnUrl = pairing?.vpnUrl ?? null;
  const both = !!vpnUrl && vpnUrl !== pairing?.url;
  const vpnOnly = !!vpnUrl && vpnUrl === pairing?.url;
  const overVpn = vpnOnly || (both && address === "vpn");
  const shownUrl = pairing ? (overVpn && vpnUrl ? vpnUrl : pairing.url) : null;
  // The address as the pairing link has it (an IPv6 address keeps its brackets).
  let origin: string | null = null;
  try { origin = shownUrl ? new URL(shownUrl).origin : null; } catch { origin = null; }

  let body;
  if (paired) {
    const Icon = paired.form === "tablet" ? Tablet : Smartphone;
    body = <div className="device-pair-done" role="status">
      <span className="device-pair-done-icon" aria-hidden="true"><Icon size={34} /><CheckCircle2 size={20} /></span>
      <strong>{t("„{name}“ ist gekoppelt.", { name: paired.name })}</strong>
      <p>{t("Erkannt: {form}", { form: formLabel(paired.form) })}</p>
      <p className="muted">{t("Es darf erst nur ansehen. Rechte, Layout und Datenbereiche stellst du in der Gerätezentrale ein.")}</p>
      <div className="help-actions">
        <button className="primary-button" onClick={() => onSetUp(paired.id)}>{t("Einrichten")}</button>
        <button className="secondary-button" onClick={onClose}>{t("Fertig")}</button>
      </div>
    </div>;
  } else if (status && cable) {
    // "Per USB-Kabel (Android)": the USB assistant (the same as in the settings); a device it pairs shows up above.
    body = <div className="device-pair-usb">
      <RemoteUsb status={status} take={remote.take} />
      <button className="text-button" onClick={() => setCable(false)}>{t("Zurück zum QR-Code")}</button>
    </div>;
  } else if (!status) {
    body = remote.failed
      ? <div className="info-box" role="note"><p>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}</p>
        <button className="secondary-button" onClick={() => void remote.read()}>{t("Erneut lesen")}</button></div>
      : <p className="muted">{t("Der Stand von Handy & Tablet wird gelesen …")}</p>;
  } else if (!canPair(status)) {
    body = <div className="info-box" role="note">
      <p>{t("Koppeln geht erst, wenn Handy & Tablet bereit ist. Den Grund zeigt der Bereich „Handy & Tablet“ in den Einstellungen.")}</p>
      <button className="secondary-button" onClick={() => { openSettingsTab("remote"); onClose(); }}>{t("Handy & Tablet öffnen")}</button>
    </div>;
  } else if (!pairing) {
    body = asking ? <p className="muted" role="status">{t("Die Kopplung wird gestartet …")}</p>
      : <div className="info-box" role="note"><p>{t("Die Kopplung ist beendet.")}</p>
        <button className="secondary-button" onClick={start}><RefreshCw size={16} aria-hidden="true" />{t("Neu starten")}</button></div>;
  } else {
    const until = new Date(pairing.manualExpires);
    body = <>{both && <div className="device-pair-address-choice">
      <ChoiceChips label={t("Adresse im QR-Code")} value={address} columns={2}
        options={[["lan", t("Über WLAN")], ["vpn", t("Über VPN")]] as const} onChange={setAddress} />
    </div>}
    <div className="device-pair-body">
      <div className="device-pair-qr">
        {qrLeft > 0 ? <>
          <PairingQr value={shownUrl ?? pairing.url} size={220} label={t("QR-Code zum Koppeln")} />
          <div className="device-pair-expiry" role="progressbar" aria-label={t("QR-Code gültig")} aria-valuemin={0} aria-valuemax={QR_SECONDS}
            aria-valuenow={qrLeft} aria-valuetext={t("noch {s} s", { s: qrLeft })}>
            <span style={{ width: `${(qrLeft / QR_SECONDS) * 100}%` }} />
          </div>
          <small>{t("Noch {s} s gültig", { s: qrLeft })}</small>
        </> : <div className="info-box" role="note"><p>{t("Der QR-Code ist abgelaufen.")}</p>
          <button className="secondary-button" onClick={start} disabled={asking}><RefreshCw size={16} aria-hidden="true" />{t("Neuen Code zeigen")}</button></div>}
      </div>
      <div className="device-pair-text">
        <p>{t("Mit der Handy-Kamera scannen und den Link öffnen.")}</p>
        <p className="muted">{t("iPhone und iPad: erst „Zum Home-Bildschirm“, dann dort mit diesem Code koppeln.")}</p>
        {origin && <p className="device-pair-address">{origin}</p>}
        <p className="device-pair-code">{pairing.code}</p>
        <small>{codeLeft > 0 && !Number.isNaN(until.getTime())
          ? t("Der Code gilt bis {time}.", { time: until.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
          : t("Der Code ist abgelaufen.")}</small>
        {overVpn && <p className="muted">{t("Am Handy muss das VPN (zum Beispiel Tailscale) verbunden sein. Browser merken sich die Kopplung je Adresse: über diese Adresse einmal koppeln.")}</p>}
        {status.usb?.listening && <p className="muted">{t("Per USB-Kabel (Android): am Handy http://127.0.0.1:{port} öffnen und auf dieser Seite mit dem kurzen Code koppeln, nicht per QR.", { port: status.port })}</p>}
        <p className="device-pair-wait" role="status">{t("Warte auf das Gerät … Zeigt es einen Vergleichscode, bestätige ihn am PC.")}</p>
      </div>
    </div></>;
  }
  return <Dialog wide className="pair-dialog" title={t("Gerät koppeln")}
    subtitle={cable ? t("Ein Android-Gerät per USB-Kabel verbinden.") : overVpn ? t("Ein Handy oder Tablet über dein privates VPN verbinden.") : t("Ein Handy oder Tablet im selben WLAN verbinden.")} onClose={close}>
    {body}
    {status && !paired && !cable && <button className="secondary-button device-pair-cable" onClick={() => setCable(true)}>
      <Usb size={16} aria-hidden="true" />{t("Per USB-Kabel (Android)")}</button>}
    {status && !paired && !cable && <TroubleshootButton className="text-button" onShowUsb={() => setCable(true)} />}
  </Dialog>;
}

// Loaded when first opened (lazy.tsx).
export default PairDialog;
