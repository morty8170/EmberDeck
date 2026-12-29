// Einstellungen → Handy & Tablet → "Unterwegs (über Tailscale)": the devices paired at home reach EmberDeck on the road
// too, over a private VPN of the Tailscale kind, with the same pairing and the same rights – no second pairing, no address
// to handle. The person installs Tailscale themselves on the PC and the phone (official links in the folded guide, opened
// in the PC's browser), signs in with the same account on both and switches "Auch unterwegs erreichbar" on (off by
// default). The host then runs a listener on the PC's tailnet address with its own firewall rule
// (RemoteController.Vpn.cs) and tells every signed-in device that address in its session (RemoteServer.VpnFrame): the
// Android app and a browser page keep it and take it by themselves when the PC is gone at home (remote/road.ts).
// EmberDeck never installs, calls or asks Tailscale – it only finds its network adapter. The checklist shows what the host
// knows (adapter, address, rule, listener) and the diagnosis's self-test ("Verbindung prüfen"); the MagicDNS name is
// optional. Diagnostics stay in "Es klappt nicht?".
import "../locales/en-remote-pc";
import "../locales/en-settings35";
import "../locales/en-vpn34";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Check, CircleDashed, ExternalLink, LoaderCircle, ShieldCheck, ShieldOff, Stethoscope, X } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import type { RemoteStatus, RemoteVpnStatus } from "../commands";
import { notListeningReason, portTaken } from "../devices/statusLine";
import { PortHint } from "./PortHint";
import type { useRemoteStatus } from "../devices/useRemoteStatus";
import { msg, t } from "../i18n";
import { useOpenLink } from "../InfoWidgets";
import { Toggle } from "./controls";
import { OpenRights } from "./RemoteDeviceCards";
import { TroubleshootButton } from "./TroubleshootButton";

/** The official download pages (opened in the PC's browser through the host). */
export const TAILSCALE_LINKS = {
  windows: "https://tailscale.com/download/windows",
  android: "https://tailscale.com/download/android",
  ios: "https://tailscale.com/download/ios",
} as const;

/** How a MagicDNS name looks (the same in every language): the field's example, with placeholders for the parts. */
const NAME_EXAMPLE = "<pc>.<tailnet>.ts.net";

/** The PC's MagicDNS name as the host accepts it (RemoteSecurity.NormalizeTailnetName): lower case, at least one label
 * before the tailnet's, labels of a–z, 0–9 and "-", ending in ".ts.net". The host checks it again. */
export function validTailnetName(text: string): string | null {
  const name = text.trim().toLowerCase();
  if (!name || name.length > 253 || !name.endsWith(".ts.net")) return null;
  const labels = name.split(".");
  if (labels.length < 4) return null;
  return labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l)) ? name : null;
}

/** Why the VPN listener does not run although it is switched on, as one clause (host: RemoteVpnInfo.reason). */
export function vpnReason(s: RemoteStatus, vpn: RemoteVpnStatus): string | null {
  switch (vpn.reason) {
    case "noVpnAdapter": return vpn.adapterFound ? t("Tailscale ist am PC nicht verbunden.") : t("Am PC ist kein Tailscale-Adapter zu finden.");
    case "noVpnAddress": return t("Der Tailscale-Adapter hat noch keine Adresse.");
    case "noFirewallRule": return t("Die Firewall-Freigabe für VPN fehlt.");
    case "addressChanged": return t("Die VPN-Adresse des PCs hat sich geändert.");
    case "off": return t("Pausiert, solange Handy & Tablet aus ist.");
    default: return notListeningReason({ ...s, reason: vpn.reason });
  }
}

/** The line under the switch: what is true now (the switch shows the wish). */
export function vpnStatusLine(s: RemoteStatus): { tone: "ok" | "off" | "warn"; text: string } {
  const vpn = s.vpn;
  if (s.usage === "panel") return { tone: "off", text: t("Aus. EmberDeck zeigt nur auf dem zweiten Bildschirm.") };
  if (!vpn || !vpn.enabled) return { tone: "off", text: t("Aus.") };
  if (vpn.listening) return { tone: "ok", text: t("Bereit. Gekoppelte Geräte erreichen EmberDeck auch unterwegs.") };
  if (!s.enabled) return { tone: "off", text: t("Pausiert, solange Handy & Tablet aus ist.") };
  if (vpn.reason === null) return { tone: "off", text: t("Startet …") };
  const reason = vpnReason(s, vpn);
  return { tone: "warn", text: reason ? t("Eingeschaltet, aber noch nicht erreichbar: {reason}", { reason }) : t("Eingeschaltet, aber noch nicht erreichbar.") };
}

const categoryNames: Record<RemoteVpnStatus["category"], string> = {
  private: msg("Privat"), public: msg("Öffentlich"), domain: msg("Firmennetz (Domäne)"), unknown: msg("unbekannt"),
};

type RowState = "ok" | "fail" | "wait" | "off";
/** One line of the checklist: a mark, what is checked, what was found, and a button where EmberDeck can do it itself. */
function Row({ state, label, detail, children }: { state: RowState; label: string; detail?: string; children?: ReactNode }) {
  const mark = state === "ok" ? <Check size={16} /> : state === "fail" ? <X size={16} /> : state === "wait" ? <LoaderCircle size={16} className="spin" /> : <CircleDashed size={16} />;
  const said = state === "ok" ? t("in Ordnung") : state === "fail" ? t("fehlt") : state === "wait" ? t("wird geprüft …") : t("nicht geprüft");
  return <li className="vpn-check" data-state={state}>
    <span className="vpn-check-mark" aria-hidden="true">{mark}</span>
    <div className="vpn-check-text">
      <strong>{label}</strong><span className="sr-only">: {said}</span>
      {detail && <p>{detail}</p>}
      {children}
    </div>
  </li>;
}

type Take = ReturnType<typeof useRemoteStatus>["take"];

/** The actions of the sub-area; each takes the status the host answers with. `declined`: the last "Freigeben" came back
 * without the rule (the Windows prompt was declined or closed). */
function useVpnActions(take: Take) {
  const { run, toast } = useDeckActions();
  const [declined, setDeclined] = useState(false);
  const [checking, setChecking] = useState(false);
  return {
    declined,
    checking,
    setEnabled: async (enabled: boolean) => take(await run("remote.vpn", { enabled })),
    setName: async (name: string | null) => {
      const next = await run("remote.vpn", { name });
      if (!take(next)) return false;
      toast(name ? t("Tailscale-Name übernommen.") : t("Tailscale-Name entfernt."));
      return true;
    },
    firewall: async (action: "add" | "remove") => {
      const next = await run("remote.vpn.firewall", { action });
      if (!take(next)) return;
      if (action === "add") {
        const ok = next.vpn?.firewall === "ok";
        setDeclined(!ok);
        toast(ok ? t("Firewall-Freigabe für VPN angelegt.") : t("Firewall-Freigabe für VPN nicht angelegt: Windows hat nicht zugestimmt."));
      } else if (next.vpn?.firewall !== "ok") toast(t("Firewall-Freigabe für VPN entfernt."));
    },
    check: async () => {
      setChecking(true);
      try { take(await run("remote.diagnose", { run: true })); } finally { setChecking(false); }
    },
  };
}

/** The optional MagicDNS name (folded away): the PC's name in the tailnet, which the VPN listener then accepts as well. */
function DnsName({ vpn, onSave }: { vpn: RemoteVpnStatus; onSave: (name: string | null) => Promise<boolean> }) {
  const [text, setText] = useState(vpn.name ?? "");
  useEffect(() => setText(vpn.name ?? ""), [vpn.name]);
  const [invalid, setInvalid] = useState(false);
  const noteId = useId();
  const apply = async () => {
    const trimmed = text.trim();
    if (!trimmed) { if (vpn.name) await onSave(null); setInvalid(false); return; }
    const name = validTailnetName(trimmed);
    if (!name) { setInvalid(true); return; }
    setInvalid(false);
    if (name !== vpn.name) await onSave(name);
  };
  return <details className="mode-more vpn-name">
    <summary>{t("Erweitert: Tailscale-Name (MagicDNS)")}</summary>
    <div className="remote-port">
      <label className="field">{t("Tailscale-Name des PCs")}
        <input type="text" autoComplete="off" spellCheck={false} maxLength={253} value={text} placeholder={NAME_EXAMPLE}
          aria-invalid={invalid || undefined} aria-describedby={noteId}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void apply(); } }} />
      </label>
      <button className="secondary-button" onClick={() => void apply()}>{t("Name übernehmen")}</button>
      {vpn.name && <button className="text-button" onClick={() => void onSave(null)}>{t("Name entfernen")}</button>}
    </div>
    <p id={noteId} className={invalid ? "remote-error" : "muted"} role={invalid ? "alert" : undefined}>
      {invalid ? t("Den Namen so eingeben, wie ihn die Tailscale-App beim PC zeigt; er endet auf „.ts.net“.")
        : t("Optional. Steht in der Tailscale-App beim PC. Geräte öffnen EmberDeck unterwegs dann über diesen Namen; ohne Namen über die VPN-Adresse.")}</p>
  </details>;
}

/** The guide, folded: what it is and is not, the steps with the official links, the pricing line and the limits. */
function Guide({ paired }: { paired: boolean }) {
  const open = useOpenLink();
  return <details className="mode-more vpn-guide-more">
    <summary>{t("So richtest du Tailscale ein")}</summary>
    <ol className="vpn-guide" aria-label={t("Einrichtung für unterwegs")}>
      <li><strong>{t("Tailscale auf dem PC installieren und anmelden.")}</strong>
        <div className="vpn-links"><button className="secondary-button" onClick={() => open(TAILSCALE_LINKS.windows)}>
          <ExternalLink size={16} aria-hidden="true" />{t("Tailscale für Windows")}</button></div></li>
      <li><strong>{t("Tailscale auf dem Handy installieren und mit demselben Konto anmelden.")}</strong>
        <div className="vpn-links">
          <button className="secondary-button" onClick={() => open(TAILSCALE_LINKS.android)}><ExternalLink size={16} aria-hidden="true" />{t("Für Android")}</button>
          <button className="secondary-button" onClick={() => open(TAILSCALE_LINKS.ios)}><ExternalLink size={16} aria-hidden="true" />{t("Für iPhone und iPad")}</button>
        </div></li>
      <li><strong>{t("Hier „Auch unterwegs erreichbar“ einschalten und die Firewall für VPN freigeben.")}</strong></li>
      <li><strong>{t("Fertig: Gekoppelte Geräte nutzen den Weg von selbst.")}</strong>
        <p className="muted">{t("App und Browser-Seite wechseln von selbst, ohne Nachfrage und mit demselben Symbol. Öffne EmberDeck am Gerät danach nur einmal zu Hause, damit es den Weg kennt.")}</p></li>
    </ol>
    <p className="muted vpn-price">{t("Tailscale ist für private Nutzung kostenlos – Bedingungen auf der Tailscale-Website.")}</p>
    <p className="info-box vpn-not" role="note"><strong>{t("Was es nicht ist")}</strong>{" "}
      <span>{t("Keine Portweiterleitung im Router, kein offener Zugang ins Internet und keine Cloud von EmberDeck. EmberDeck installiert und steuert Tailscale nicht; es erkennt nur dessen Netzwerkadapter.")}</span></p>
    <ul className="vpn-limits" aria-label={t("Gut zu wissen")}>
      <li>{t("Der PC muss eingeschaltet sein und EmberDeck laufen.")}</li>
      <li>{t("Am Handy muss die VPN-App verbunden bleiben. Handys erlauben nur ein VPN zur selben Zeit.")}</li>
      <li>{t("Unterwegs verbraucht EmberDeck mobile Daten, solange die Seite offen ist.")}</li>
      <li>{t("EmberDeck nutzt hier kein HTTPS. Die Verbindung verschlüsselt das VPN.")}</li>
      <li>{t("Ein Gerät darf unterwegs genau das, was es zu Hause darf. Rechte änderst du unter Handy & Tablet → Gerät → Einstellungen → Rechte.")}</li>
    </ul>
    {paired && <OpenRights />}
  </details>;
}

/** Einstellungen → Handy & Tablet → "Unterwegs (über Tailscale)" (RemoteSettings.tsx shows it unless the usage is the
 * panel alone). */
export function RemoteAccessSettings({ status, take }: { status: RemoteStatus; take: Take }) {
  const actions = useVpnActions(take);
  const statusId = useId();
  const headingId = useId();
  const vpn = status.vpn;
  const line = vpnStatusLine(status);
  const selfTest = status.diagnostics?.checks.find((c) => c.id === "vpn-self-reach");
  // The rule is for one port: nobody is asked to allow one EmberDeck cannot have.
  const noPort = !!portTaken(status, "vpn");
  const declined = !!vpn && !noPort && vpn.firewall !== "ok" && (actions.declined || (status.diagnostics?.checks ?? []).some((c) => c.id === "vpn-firewall" && c.code === "uac-declined"));

  return <section className="remote-access" aria-labelledby={headingId}>
    <h3 id={headingId}>{t("Unterwegs (über Tailscale)")}</h3>
    <p className="muted">{t("Gekoppelte Geräte erreichen EmberDeck dann auch außerhalb deines WLANs, zum Beispiel mit mobilen Daten – mit derselben Kopplung und denselben Rechten. Dafür brauchen PC und Handy die App Tailscale mit demselben Konto.")}</p>
    <Toggle label={t("Auch unterwegs erreichbar")} checked={!!vpn?.enabled} disabled={!vpn}
      onChange={(enabled) => void actions.setEnabled(enabled)}
      detail={vpn?.enabled ? t("An: Gekoppelte Geräte nutzen den Weg über Tailscale von selbst – ohne neues Koppeln.")
        : t("Aus: nur im WLAN und per Kabel. Standard.")} />
    <p id={statusId} data-firewall-missing={vpn?.enabled && vpn.firewall === "missing" || undefined} className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />{line.text}</p>
    <PortHint status={status} take={take} way="vpn" said />

    {vpn?.enabled && <ul className="vpn-checks" aria-label={t("Stand für unterwegs")}>
      <Row state={vpn.adapterFound && vpn.adapterUp ? "ok" : "fail"} label={t("Tailscale-Adapter gefunden")}
        detail={vpn.adapterFound && vpn.adapterUp ? undefined : vpn.adapterFound ? t("Tailscale ist installiert, aber nicht verbunden. Tailscale am PC öffnen und anmelden.")
          : t("Auf diesem PC ist kein Tailscale-Adapter zu finden. Tailscale installieren (siehe „So richtest du Tailscale ein“).")} />
      <Row state={vpn.address ? "ok" : "fail"} label={t("VPN-Adresse vorhanden")}
        detail={vpn.address ? t("Adresse des PCs im VPN: {address}", { address: vpn.address }) : t("Noch keine Adresse im VPN. Tailscale am PC anmelden.")} />
      <Row state={vpn.firewall === "ok" ? "ok" : vpn.firewall === "missing" ? "fail" : "off"} label={t("Firewall-Freigabe für VPN")}
        detail={noPort ? t("Die Freigabe gilt für einen Port. Erst muss einer frei sein.") : vpn.firewall === "ok" ? t("Angelegt: nur Geräte aus dem VPN, nur Port {port}, nur EmberDeck.", { port: status.port })
          : vpn.firewall === "missing" ? t("Fehlt. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für Adressen aus dem VPN.")
          : t("Unbekannt: EmberDeck konnte die Regel nicht lesen.")}>
        {declined && <p className="remote-error" role="alert">{t("Windows hat die Freigabe nicht erlaubt. Erneut „Freigeben“ wählen und die Abfrage mit „Ja“ bestätigen.")}</p>}
        {noPort ? null : vpn.firewall === "ok"
          ? <button className="text-button" onClick={() => void actions.firewall("remove")}><ShieldOff size={16} aria-hidden="true" />{t("Freigabe für VPN entfernen")}</button>
          : <button className="secondary-button" aria-label={t("Firewall für VPN freigeben")} onClick={() => void actions.firewall("add")}>
            <ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>}
      </Row>
      <Row state={vpn.listening ? "ok" : "fail"} label={t("Zugang über VPN aktiv")}
        detail={vpn.listening ? t("Gekoppelte Geräte bekommen den Weg für unterwegs automatisch.") : vpnReason(status, vpn) ?? undefined} />
      <Row state={actions.checking || selfTest?.state === "running" ? "wait" : selfTest?.state === "ok" ? "ok" : selfTest?.state === "fail" ? "fail" : "off"}
        label={t("Selbsttest über die VPN-Adresse")}
        detail={selfTest?.state === "ok" ? t("EmberDeck antwortet über seine VPN-Adresse.")
          : selfTest?.state === "fail" ? t("EmberDeck antwortet nicht über seine VPN-Adresse. Tailscale am PC neu verbinden, EmberDeck neu starten und erneut prüfen.")
          : t("Noch nicht geprüft. „Verbindung prüfen“ wählen.")} />
    </ul>}
    {vpn?.enabled && vpn.address && <p className="muted vpn-profile">{vpn.category === "domain"
      ? t("Netzwerkprofil des VPN-Adapters in Windows: {profile}. Die Freigabe für VPN gilt nur für private und öffentliche Netzwerke.", { profile: t(categoryNames.domain) })
      : t("Netzwerkprofil des VPN-Adapters in Windows: {profile}. Für unterwegs ist das in Ordnung.", { profile: t(categoryNames[vpn.category]) })}</p>}
    {vpn?.enabled && <div className="help-actions">
      <button className="secondary-button" disabled={actions.checking} onClick={() => void actions.check()}>
        {actions.checking ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <Stethoscope size={16} aria-hidden="true" />}{t("Verbindung prüfen")}</button>
      <TroubleshootButton via="vpn" />
    </div>}
    <Guide paired={status.devices.length > 0} />
    {vpn && <DnsName vpn={vpn} onSave={actions.setName} />}
  </section>;
}
