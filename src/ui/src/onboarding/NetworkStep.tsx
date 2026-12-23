// Setup step "Netzwerk prüfen": whether phones and tablets can reach this PC. One plain answer with its picture, and under
// it line by line why, with the fix next to what is missing (network set to "Private" in Windows, the firewall rule, a
// network at all); a reason is said once. Everything comes from the PC's status ("remote.status" and the "remote" event);
// nothing here is assumed. "Weiter" reads the status once more, so the pairing starts from what the PC has now; going on
// while something is missing stays possible. For an Android device the step comes after the app was set up over the cable and
// says whether the app can go on without it; who only wants the cable goes on with "Ich nutze nur das Kabel" (Setup.tsx).
import "../locales/en-pair35";
import "../locales/en-remote-pc";
import "../locales/en-setup-device";
import "../locales/en-start35";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Check, LoaderCircle, ShieldCheck } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { firewallHint } from "../devices/statusLine";
import type { SetupDeviceKind } from "../types";
import { NetworkArt } from "./SetupArt";

type Line = { ok: boolean | null; text: string; action?: ReactNode };

/** Why the server does not listen, in plain words (RemoteStatus.reason). */
export function remoteReasonText(status: RemoteStatus): string {
  switch (status.reason) {
    case "off": return t("Handy & Tablet ist ausgeschaltet.");
    case "publicProfile": return t("Wartet auf ein privates Netzwerk.");
    case "addressChanged": return t("Die Adresse des PCs hat sich geändert; EmberDeck verbindet sich gleich neu.");
    case "noFirewallRule": return t("Startet nach der Freigabe.");
    case "portInUse": return t("Port {port} ist schon belegt. Unter Einstellungen → Handy & Tablet lässt sich ein anderer wählen.", { port: status.port });
    case "portReserved": return t("Port {port} ist von Windows reserviert. Unter Einstellungen → Handy & Tablet lässt sich ein anderer wählen.", { port: status.port });
    case "noAddress": return t("Wartet auf eine Netzwerkverbindung.");
    case "notAvailable": return t("Der Server für Handy und Tablet läuft nicht.");
    default: return t("Noch nicht bereit.");
  }
}
export const remoteReady = (status: RemoteStatus | null) => !!status?.listening && !!status.address;

export function NetworkStep({ status, failed, take, beforeNext, kind, device }: {
  kind: SetupDeviceKind | undefined;
  /** An Android device: the phone set up in this run or before (null: none yet). Undefined: an iPhone or iPad. */
  device?: RemoteDeviceInfo | null;
  status: RemoteStatus | null;
  /** The status could not be read. */
  failed: boolean;
  take: (status: RemoteStatus | undefined) => unknown;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
  const { run } = useDeckActions();
  const [busy, setBusy] = useState<"" | "firewall" | "check">("");
  const refresh = async () => { take(await run("remote.status", {}, { quiet: true })); };
  useEffect(() => {
    beforeNext.current = refresh;
    return () => { beforeNext.current = null; };
  });
  const check = async () => { setBusy("check"); await refresh(); setBusy(""); };
  if (!status) return <div className="setup-step network-step">{failed && !busy
    ? <p className="setup-note" role="alert">{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}{" "}<button className="link-button" onClick={() => void check()}>{t("Erneut lesen")}</button></p>
    : <p className="setup-note" role="status"><LoaderCircle className="spin" size={18} aria-hidden="true" />{t("Netzwerk wird geprüft …")}</p>}</div>;

  const allow = async () => {
    setBusy("firewall");
    // Windows asks once for administrator rights (netsh with the full path, only for this program and the private network).
    take(await run("remote.firewall", { action: "add" }));
    setBusy("");
  };
  const isReady = remoteReady(status);
  const network: Line = status.category === "private" ? { ok: true, text: t("Netzwerk ist „Privat“.") }
    : status.category === "public" ? { ok: false, text: t("Netzwerk ist „Öffentlich“: Windows lässt Handy und Tablet dann nicht zu."),
      action: <button className="primary-button" onClick={() => void run("system.open", { name: "network" })}>{t("In Windows auf Privat stellen")}</button> }
    : status.category === "domain" ? { ok: false, text: t("Firmennetz erkannt: Handy und Tablet funktionieren nur in einem privaten Heimnetz.") }
    : status.reason === "noAddress" ? { ok: false, text: t("Kein WLAN/LAN gefunden.") }
    : { ok: null, text: t("Netzwerk noch nicht geprüft.") };
  const firewall: Line = status.firewall === "ok" ? { ok: true, text: t("Firewall-Freigabe ist eingerichtet.") }
    : status.firewall === "missing" ? { ok: false, text: t("Firewall-Freigabe fehlt."),
      action: <button className="primary-button" disabled={busy === "firewall"} onClick={() => void allow()}>{busy === "firewall" ? t("Wird freigegeben …") : t("Freigeben")}</button> }
    : { ok: null, text: t("Firewall-Freigabe noch nicht geprüft.") };
  const reach: Line = isReady
    ? { ok: true, text: t("Handy und Tablet erreichen EmberDeck unter {address}.", { address: `${status.address}:${status.port}` }) }
    : { ok: false, text: remoteReasonText(status) };
  // The network's or the firewall's own line says it already.
  const said = firewall.ok === false && status.reason === "noFirewallRule" || network.ok === false && (status.reason === "publicProfile" || status.reason === "noAddress");
  // The app set up over the cable: whether it has the PC's Wi-Fi address (the PC gives it over the cable by itself).
  const app: Line[] = device && isReady ? [device.appAddressOld
    ? { ok: false, text: t("„{name}“ kennt die WLAN-Adresse noch nicht: Steck das Gerät noch einmal an und öffne die App.", { name: device.name }) }
    : { ok: true, text: t("„{name}“ ist bereit. Du kannst das Kabel abziehen.", { name: device.name }) }] : [];
  return <div className="setup-step network-step"><div className="step-split">
    <div className="step-main">
      <div className="integration-card">
        <h3>{isReady ? t("Dein PC ist bereit") : t("Dein PC ist noch nicht bereit")}</h3>
        <div className="network-lines">
          {[network, firewall, ...(said ? [] : [reach]), ...app].map((line) => <div key={line.text} className="network-line" data-missing={line.action ? "" : undefined} data-firewall-missing={line === firewall && line.ok === false || undefined}>
            <p className={line.ok ? "ok" : "missing"}>{line.ok ? <Check size={16} /> : <span className="dot" />}{line.text}</p>
            {line.action}
          </div>)}
        </div>
        {status.firewall === "missing" && <small className="muted">{firewallHint(status, device !== undefined)}</small>}
        {!isReady && <button className="link-button" disabled={busy === "check"} onClick={() => void check()}>{t("Erneut prüfen")}</button>}
      </div>
      <p className="setup-note"><ShieldCheck size={18} aria-hidden="true" /><span>{t("Die Verbindung im WLAN ist unverschlüsselt: nur im eigenen Heimnetz nutzen. Ohne Cloud und ohne Konto.")}</span></p>
    </div>
    <NetworkArt ready={isReady} kind={kind} />
  </div></div>;
}
