// Setup step "Gerät koppeln": a large QR code with the address and the short code below it, then waiting for the device.
// The PC asks in its own window whether to admit the device (with a comparison code on both screens) and only then saves
// it; this step only sees the device appear in the PC's status. The QR code is valid for two minutes and once, the short
// code (for the iPhone's home-screen app) for ten minutes; an expired code is renewed with one tap. Leaving the step
// without a device ends the open pairing.
import "../locales/en-remote-pc";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, LoaderCircle, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import type { RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { locale, t } from "../i18n";
import { PairingQr } from "../remote/PairingQr";
import { remoteReady, remoteReasonText } from "./NetworkStep";

/** The address without its fragment: the secret after "#" is only in the QR code, never shown as text. */
const visibleAddress = (url: string) => url.split("#")[0].replace(/\/$/, "");

export function PairStep({ status, onStatus, pairedId, onPaired, onNetwork, beforeNext }: {
  status: RemoteStatus | null;
  onStatus: (status: RemoteStatus) => void;
  /** The device paired in this run of the setup (null until one is). */
  pairedId: string | null;
  onPaired: (id: string) => void;
  /** Back to the network check (the way out while the PC cannot be reached). */
  onNetwork?: () => void;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
  const { run } = useDeckActions();
  const ready = remoteReady(status);
  const paired = status?.devices.find((d) => d.id === pairedId) ?? null;
  // Devices that were there before this pairing: a new id in the status is the one just admitted.
  const known = useRef<Set<string> | null>(null);
  const started = useRef(false);
  const ended = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [allowing, setAllowing] = useState(false);
  // The firewall rule from here (Windows asks once for administrator rights); a reachable PC then starts the pairing.
  const allow = async () => {
    setAllowing(true);
    const next = await run("remote.firewall", { action: "add" });
    setAllowing(false);
    if (next) onStatus(next);
  };

  const start = async () => {
    started.current = true;
    ended.current = false;
    const next = await run("remote.pair.start");
    if (!next || !Array.isArray(next.devices)) return;
    known.current ??= new Set(next.devices.map((d) => d.id));
    onStatus(next);
    setNow(Date.now());
  };
  const end = () => {
    if (!started.current || ended.current) return;
    ended.current = true;
    void run("remote.pair.cancel", {}, { quiet: true });
  };

  // Starts once the PC is reachable (refs survive the second effect run of the development mode).
  useEffect(() => {
    if (ready && !started.current && !pairedId) {
      known.current = new Set((status?.devices ?? []).map((d) => d.id));
      void start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // A device that was not there before is the one just paired.
  useEffect(() => {
    if (pairedId || !known.current || !status) return;
    const added = status.devices.find((d) => !known.current!.has(d.id));
    if (added) { ended.current = true; onPaired(added.id); }
  }, [status, pairedId, onPaired]);
  // Leaving the step: an open pairing ends. Deferred, so the development mode's immediate second effect run (same
  // component) cancels the timer instead of the pairing.
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => {
    window.clearTimeout(pending.current);
    return () => { pending.current = window.setTimeout(end, 0); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    beforeNext.current = async () => { if (!pairedId) end(); };
    return () => { beforeNext.current = null; };
  });
  // Re-render when the QR code (and later the short code) expires.
  const pairing = status?.pairing ?? null;
  const qrUntil = pairing ? Date.parse(pairing.expires) : NaN;
  const codeUntil = pairing ? Date.parse(pairing.manualExpires) : NaN;
  useEffect(() => {
    const next = [qrUntil, codeUntil].filter((at) => Number.isFinite(at) && at > now).sort((a, b) => a - b)[0];
    if (next === undefined) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(next - now + 50, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [qrUntil, codeUntil, now]);

  if (paired) return <div className="pair-step">
    <div className="pair-done" role="status">
      <Check size={28} />
      <p><strong>{t("„{name}“ ist gekoppelt ({form}).", { name: paired.name, form: paired.form === "tablet" ? t("Tablet") : t("Handy") })}</strong>
        <span>{t("Es darf erst nur anzeigen. Musik, Lautstärke und Smart Home bedienen schaltest du in der Gerätezentrale frei.")}</span></p>
    </div>
  </div>;
  if (!status) return <div className="pair-step"><p className="setup-note" role="status"><LoaderCircle className="spin" size={18} />{t("Netzwerk wird geprüft …")}</p></div>;
  if (!ready) {
    // Nothing to scan yet: the concrete reason and the direct way (the firewall rule here, else back to the network check).
    const firewall = status.reason === "noFirewallRule" || status.firewall === "missing";
    return <div className="pair-step">
      <div className="integration-card pair-blocked" role="status">
        <h3><ShieldCheck size={20} aria-hidden="true" />{t("Koppeln ist noch nicht möglich")}</h3>
        {firewall
          ? <p>{t("Die Firewall-Freigabe fehlt.")} {t("Ohne sie erreicht kein Gerät den PC. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für private Netzwerke im eigenen Subnetz.")}</p>
          : <p>{remoteReasonText(status)}</p>}
        {firewall
          ? <button className="secondary-button" disabled={allowing} onClick={() => void allow()}>{allowing ? t("Wird freigegeben …") : t("Freigeben")}</button>
          : onNetwork && <button className="secondary-button" onClick={onNetwork}>{t("Zur Netzwerkprüfung")}</button>}
      </div>
    </div>;
  }

  const qrValid = Number.isFinite(qrUntil) && qrUntil > now;
  const codeValid = Number.isFinite(codeUntil) && codeUntil > now;
  const time = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
  return <div className="pair-step">
    <div className="pair-code">
      {pairing && qrValid
        ? <PairingQr value={pairing.url} size={260} label={t("QR-Code zum Koppeln")} />
        : <button className="secondary-button pair-renew" onClick={() => void start()}><RefreshCw size={18} />{pairing ? t("Neuen QR-Code erstellen") : t("QR-Code erstellen")}</button>}
    </div>
    <div className="pair-text">
      <p className="pair-lead"><Smartphone size={20} />{t("Mit der Handy-Kamera scannen.")}</p>
      {pairing && <dl className="pair-facts">
        <div><dt>{t("Adresse")}</dt><dd>{visibleAddress(pairing.url)}</dd></div>
        {codeValid && <div><dt>{t("Code")}</dt><dd className="pair-manual">{pairing.code}</dd></div>}
      </dl>}
      {pairing && codeValid && <small className="muted">{t("iPhone und iPad: erst im Teilen-Menü „Zum Home-Bildschirm“ wählen, dann dort mit diesem Code koppeln. Gültig bis {time}.", { time: time(codeUntil) })}</small>}
      {pairing && !qrValid && codeValid && <small className="muted">{t("Der QR-Code ist abgelaufen; der Code gilt noch.")}</small>}
      <p className="setup-note" role="status"><LoaderCircle className="spin" size={18} />{t("Warte auf das Gerät …")}</p>
      <small className="muted">{t("Sobald das Gerät die Seite öffnet, fragt EmberDeck am PC in einem eigenen Fenster nach. Vergleiche dort den Code mit dem auf dem Gerät und lass es zu.")}</small>
    </div>
  </div>;
}
