// Setup step "Netzwerk prüfen": whether phones and tablets can reach this PC, line by line with the fix next to what is
// missing (network set to "Private" in Windows, the firewall rule, a network at all). Everything comes from the PC's
// status ("remote.status" and the "remote" event); nothing here is assumed. "Weiter" reads the status once more, so the
// pairing starts from what the PC has now; going on while something is missing stays possible.
import "../locales/en-remote-pc";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Check, LoaderCircle, ShieldCheck, Wifi } from "lucide-react";
import type { RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";

type Line = { ok: boolean | null; text: string; action?: ReactNode };

/** Why the server does not listen, in plain words (RemoteStatus.reason). */
export function remoteReasonText(status: RemoteStatus): string {
  switch (status.reason) {
    case "off": return t("Handy & Tablet ist ausgeschaltet.");
    case "publicProfile": return t("Wartet auf ein privates Netzwerk.");
    case "addressChanged": return t("Die Adresse des PCs hat sich geändert; EmberDeck verbindet sich gleich neu.");
    // The firewall line above already says what is missing; this one only says what follows.
    case "noFirewallRule": return t("Startet nach der Freigabe.");
    case "portInUse": return t("Port {port} ist schon belegt. Unter Einstellungen → Handy & Tablet lässt sich ein anderer wählen.", { port: status.port });
    case "portReserved": return t("Port {port} ist von Windows reserviert. Unter Einstellungen → Handy & Tablet lässt sich ein anderer wählen.", { port: status.port });
    case "noAddress": return t("Wartet auf eine Netzwerkverbindung.");
    case "notAvailable": return t("Der Server für Handy und Tablet läuft nicht.");
    default: return t("Noch nicht bereit.");
  }
}
export const remoteReady = (status: RemoteStatus | null) => !!status?.listening && !!status.address;

export function NetworkStep({ status, onStatus, beforeNext }: {
  status: RemoteStatus | null;
  onStatus: (status: RemoteStatus) => void;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
  const { run } = useDeckActions();
  const [busy, setBusy] = useState<"" | "firewall" | "check">("");
  const refresh = async () => {
    const next = await run("remote.status", {}, { quiet: true });
    if (next) onStatus(next);
  };
  useEffect(() => {
    beforeNext.current = refresh;
    return () => { beforeNext.current = null; };
  });
  if (!status) return <div className="network-step"><p className="setup-note" role="status"><LoaderCircle className="spin" size={18} />{t("Netzwerk wird geprüft …")}</p></div>;

  const allow = async () => {
    setBusy("firewall");
    // Windows asks once for administrator rights (netsh with the full path, only for this program and the private network).
    const next = await run("remote.firewall", { action: "add" });
    setBusy("");
    if (next) onStatus(next);
  };
  const check = async () => { setBusy("check"); await refresh(); setBusy(""); };
  const network: Line = status.category === "private" ? { ok: true, text: t("Netzwerk ist „Privat“.") }
    : status.category === "public" ? { ok: false, text: t("Netzwerk ist „Öffentlich“: Windows lässt Handy und Tablet dann nicht zu."),
      action: <button className="secondary-button" onClick={() => void run("system.open", { name: "network" })}>{t("In Windows auf Privat stellen")}</button> }
    : status.category === "domain" ? { ok: false, text: t("Firmennetz erkannt: Handy und Tablet funktionieren nur in einem privaten Heimnetz.") }
    : status.reason === "noAddress" ? { ok: false, text: t("Kein WLAN/LAN gefunden.") }
    : { ok: null, text: t("Netzwerk noch nicht geprüft.") };
  const firewall: Line = status.firewall === "ok" ? { ok: true, text: t("Firewall-Freigabe ist eingerichtet.") }
    : status.firewall === "missing" ? { ok: false, text: t("Firewall-Freigabe fehlt."),
      action: <button className="secondary-button" disabled={busy === "firewall"} onClick={() => void allow()}>{busy === "firewall" ? t("Wird freigegeben …") : t("Freigeben")}</button> }
    : { ok: null, text: t("Firewall-Freigabe noch nicht geprüft.") };
  const ready: Line = remoteReady(status)
    ? { ok: true, text: t("Bereit: Handy und Tablet erreichen EmberDeck unter {address}.", { address: `${status.address}:${status.port}` }) }
    : { ok: false, text: remoteReasonText(status) };
  return <div className="network-step">
    <div className="integration-card">
      <h3><Wifi size={20} />{t("Heimnetz")}</h3>
      {[network, firewall, ready].map((line) => <div key={line.text} className="network-line">
        <p className={line.ok ? "ok" : "missing"}>{line.ok ? <Check size={16} /> : <span className="dot" />}{line.text}</p>
        {line.action}
      </div>)}
      {status.firewall === "missing" && <small className="muted">{t("Windows fragt dafür einmal nach Administratorrechten. Die Freigabe gilt nur für EmberDeck und nur im privaten Netzwerk.")}</small>}
      <button className="link-button" disabled={busy === "check"} onClick={() => void check()}>{t("Erneut prüfen")}</button>
    </div>
    <p className="setup-note one-line"><ShieldCheck size={18} aria-hidden="true" /><span>{t("Die Verbindung im WLAN ist unverschlüsselt: nur im eigenen Heimnetz nutzen. Ohne Cloud und ohne Konto.")}</span></p>
  </div>;
}
