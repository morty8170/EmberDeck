// Phones and tablets as an EmberDeck screen in the settings (decisions A4): at the top of Einstellungen → Anzeige &
// Geräte the switch "EmberDeck zeigen auf" (second screen, phone & tablet, or both; takes effect at once), and the area
// Einstellungen → Handy & Tablet with the switch, the status and its reason, the address, pairing, the paired devices,
// the "Standardrechte für neue Geräte" (what the pairing dialog on the PC ticks first; remote.defaults), the firewall
// rule, "Per USB (Android)" (RemoteUsb.tsx) and port and network adapter under "Erweitert". The host keeps all of it
// (remote.json and remote-devices.bin, never the profile); every remote.* command answers with the status after the
// change, and the "remote" event brings changes made elsewhere (devices/useRemoteStatus.ts). Pairing and the device
// centre open through their window events (devices/openDeviceCenter.ts).
import "../locales/en-remote-pc";
import "../locales/en-vpn34";
import { useEffect, useId, useState } from "react";
import { Globe, LayoutGrid, QrCode, ShieldCheck, ShieldOff, Smartphone, Tablet, TabletSmartphone, Trash2, Wifi } from "lucide-react";
import { openSettingsTab } from "../IntegrationGuide";
import { useDeckActions } from "../DeckContext";
import type { DeviceDefaults, RemoteDeviceInfo, RemoteStatus, RemoteUsageName } from "../commands";
import { openDeviceCenter, openPairing } from "../devices/openDeviceCenter";
import { RightsList, rightsSummary, ScopesList, type RightsChange } from "../devices/RightsPart";
import { canPair, notListeningReason, remoteStatusLine } from "../devices/statusLine";
import { useRemoteStatus } from "../devices/useRemoteStatus";
import { ConfirmDialog } from "../ConfirmDialog";
import { locale, msg, t } from "../i18n";
import { ChoiceList, Toggle } from "./controls";
import { RemoteUsb } from "./RemoteUsb";
import { TroubleshootButton } from "./TroubleshootButton";

type Remote = ReturnType<typeof useRemoteStatus>;

/** The three ways to use EmberDeck: what each does (shown with the choice) and what happened (said after the switch). */
const usageChoices: { value: RemoteUsageName; label: string; detail: string; done: string }[] = [
  { value: "panel", label: msg("Zweiter Bildschirm"),
    detail: msg("EmberDeck läuft auf dem Monitor oder Touch-Panel neben dem PC. Handy und Tablet sind aus; gekoppelte Geräte bleiben gespeichert."),
    done: msg("Zweiter Bildschirm eingestellt. Gekoppelte Geräte sind pausiert und bleiben gespeichert.") },
  { value: "devices", label: msg("Handy & Tablet"),
    detail: msg("Der lokale Server startet, das PC-Fenster wird zur Gerätezentrale. Kein zweiter Monitor nötig."),
    done: msg("Handy & Tablet eingestellt. Der Server startet, das PC-Fenster wird zur Gerätezentrale.") },
  { value: "both", label: msg("Beides"),
    detail: msg("Das Panel bleibt wie bisher, zusätzlich startet der lokale Server für Handy und Tablet. Die Gerätezentrale öffnet sich als Dialog."),
    done: msg("Beides eingestellt. Das Panel bleibt, zusätzlich startet der Server für Handy und Tablet.") },
];

/** The actions of both places; each takes the status the host answers with. `declined`: the last "Freigeben" came back
 * without a rule although the host reported no error, i.e. the Windows prompt (UAC) was declined or closed
 * (FirewallRule.AddAsync answers false then; a netsh error comes as an error of its own). */
function useRemoteActions(take: Remote["take"]) {
  const { run, toast } = useDeckActions();
  const [declined, setDeclined] = useState(false);
  return {
    declined,
    usage: async (usage: RemoteUsageName) => {
      const next = await run("remote.usage", { usage });
      if (!take(next)) return;
      const choice = usageChoices.find((c) => c.value === usage)!;
      toast(next.usage === usage ? t(choice.done) : t("Die Nutzungsart ließ sich nicht umstellen."));
    },
    firewall: async (action: "add" | "remove") => {
      const next = await run("remote.firewall", { action });
      if (!take(next)) return;
      if (action === "add") {
        setDeclined(next.firewall !== "ok");
        toast(next.firewall === "ok" ? t("Firewall-Freigabe angelegt.") : t("Firewall-Freigabe nicht angelegt: Windows hat nicht zugestimmt."));
      }
      if (action === "remove" && next.firewall !== "ok") toast(t("Firewall-Freigabe entfernt."));
    },
    configure: async (change: { port?: number; interfaceId?: string | null; startHidden?: boolean; enabled?: boolean }) =>
      take(await run("remote.configure", change)),
    remove: async (id: string) => take(await run("remote.device.remove", { id })),
    removeAll: async () => take(await run("remote.device.removeAll")),
    openNetwork: () => void run("system.open", { name: "network" }),
  };
}
type Actions = ReturnType<typeof useRemoteActions>;

/** "EmberDeck zeigen auf": one row per way, each with what it does. */
function UsageChoice({ status, actions }: { status: RemoteStatus; actions: Actions }) {
  return <ChoiceList label={t("EmberDeck zeigen auf")} value={status.usage}
    options={usageChoices.map((c) => ({ value: c.value, label: t(c.label), detail: t(c.detail) }))}
    onChange={(usage) => { if (usage !== status.usage) void actions.usage(usage); }} />;
}

/** The status could not be read: say so (nothing guessed) and offer to read again. */
function ReadFailed({ remote, label }: { remote: Remote; label?: string }) {
  if (!remote.failed) return <p className="muted">{t("Der Stand von Handy & Tablet wird gelesen …")}</p>;
  return <div className="field">
    {label && <span className="field-label">{label}</span>}
    <div className="info-box remote-hint" role="note">
      <p>{t("Der Stand von Handy & Tablet ließ sich nicht lesen.")}</p>
      <button className="secondary-button" onClick={() => void remote.read()}>{t("Erneut lesen")}</button>
    </div>
  </div>;
}

/** Why pairing is not possible yet, next to the disabled button (null while it is possible). The reasons and the status
 * line come from devices/statusLine.ts (shared with the device centre). */
function pairBlock(s: RemoteStatus): string | null {
  if (canPair(s)) return null;
  if (s.usage === "panel") return t("Erst „Handy & Tablet“ als Nutzungsart wählen.");
  if (!s.enabled || s.reason === "off") return t("Erst Handy & Tablet einschalten.");
  if (s.reason === "noFirewallRule") return t("Erst die Firewall freigeben.");
  return notListeningReason(s) ?? t("Erst muss der Server bereit sein.");
}

/** The Windows prompt for the firewall rule was declined (just now, or as the host's diagnosis last found it) and the
 * rule is still missing: what happened and the next step. */
function uacDeclined(status: RemoteStatus, actions: Actions) {
  if (status.firewall === "ok") return false;
  return actions.declined || (status.diagnostics?.checks ?? []).some((c) => c.id === "firewall-rule" && c.code === "uac-declined");
}
function UacDeclinedHint({ status, actions, button }: { status: RemoteStatus; actions: Actions; button: boolean }) {
  if (!uacDeclined(status, actions)) return null;
  return <div className="info-box remote-hint" role="alert">
    <strong>{t("Windows hat die Firewall-Freigabe nicht erlaubt")}</strong>
    <p>{t("Die Windows-Abfrage wurde abgelehnt oder geschlossen. Erneut „Freigeben“ wählen und die Abfrage mit „Ja“ bestätigen. Ohne Administratorrechte legt ein Administrator die Freigabe an, zum Beispiel durch die Installation „für alle Benutzer“.")}</p>
    {button && <button className="secondary-button" onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Erneut freigeben")}</button>}
  </div>;
}

/** What stands in the way, each with what helps: a public or company network, a profile Windows does not name, a
 * missing firewall rule (where no other button for it is near) or a declined prompt for it, a changed address. Nothing
 * while EmberDeck shows on the panel only. */
function RemoteHints({ status, actions, firewall = false }: { status: RemoteStatus; actions: Actions; firewall?: boolean }) {
  if (status.usage === "panel") return null;
  const domain = !status.listening && status.category === "domain";
  const isPublic = !status.listening && status.category === "public";
  // The host says "publicProfile" also when Windows names no profile: that one gets its own words, never "Öffentlich".
  const unknownProfile = !status.listening && status.reason === "publicProfile" && status.category !== "public" && status.category !== "domain";
  const declined = firewall && uacDeclined(status, actions);
  return <>
    {firewall && <UacDeclinedHint status={status} actions={actions} button />}
    {unknownProfile && <div className="info-box remote-hint" role="note">
      <strong>{t("Windows nennt kein Netzwerkprofil")}</strong>
      <p>{t("EmberDeck öffnet einen Zugang nur in einem Netzwerk, das Windows als „Privat“ führt. Windows hat für dieses Netzwerk noch kein Profil genannt, etwa weil es das Netzwerk noch erkennt. Kurz warten oder das Profil in Windows unter „Eigenschaften“ des Netzwerks auf „Privat“ stellen.")}</p>
      <button className="secondary-button" onClick={actions.openNetwork}><Wifi size={16} aria-hidden="true" />{t("Netzwerk in Windows öffnen")}</button>
    </div>}
    {isPublic && <div className="info-box remote-hint" role="note">
      <strong>{t("Das Netzwerk ist in Windows „Öffentlich“")}</strong>
      <p>{t("In öffentlichen Netzen öffnet EmberDeck keinen Zugang. Ist es dein Heimnetz: in Windows unter „Eigenschaften“ des Netzwerks das Profil auf „Privat“ stellen. EmberDeck startet dann von selbst.")}</p>
      <button className="secondary-button" onClick={actions.openNetwork}><Wifi size={16} aria-hidden="true" />{t("Netzwerk in Windows öffnen")}</button>
    </div>}
    {domain && <div className="info-box remote-hint" role="note">
      <strong>{t("Firmennetz (Domäne)")}</strong>
      <p>{t("In Firmennetzen öffnet EmberDeck keinen Zugang. Handy und Tablet funktionieren nur im eigenen Heimnetz.")}</p>
    </div>}
    {firewall && !declined && status.firewall === "missing" && <div className="info-box remote-hint" role="note">
      <strong>{t("Firewall-Freigabe fehlt")}</strong>
      <p>{t("Ohne sie erreicht kein Gerät den PC. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für private Netzwerke im eigenen Subnetz.")}</p>
      <button className="secondary-button" onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>
    </div>}
    {!status.listening && status.reason === "addressChanged" && <div className="info-box remote-hint" role="note">
      <strong>{t("Adresse geändert")}</strong>
      <p>{t("Der Server startet von selbst wieder, sobald eine private Adresse da ist. Gekoppelte Geräte suchen den PC dann noch unter der alten Adresse und müssen neu gekoppelt werden; dauerhaft hilft eine feste Adresse für den PC im Router.")}</p>
    </div>}
    {/* Back on another address (ruling R21): the same hint as in the device centre, until the next pairing. */}
    {status.listening && status.addressChangedAt && <div className="info-box remote-hint" role="note">
      <strong>{t("Adresse geändert")}</strong>
      <p>{t("Die Adresse des PCs hat sich geändert. Gekoppelte Geräte finden den PC erst wieder, wenn sie neu gekoppelt werden oder den neuen QR-Code scannen.")}</p>
      <button className="secondary-button" onClick={openPairing}><QrCode size={16} aria-hidden="true" />{t("Gerät koppeln")}</button>
    </div>}
  </>;
}

/** Einstellungen → Anzeige & Geräte, at the top: where EmberDeck shows, the hints that stand in the way and the way to
 * the area "Handy & Tablet". */
export function RemoteUsageSettings({ remote, onOpenRemote }: { remote: Remote; onOpenRemote: () => void }) {
  const actions = useRemoteActions(remote.take);
  const status = remote.status;
  if (!status) return <ReadFailed remote={remote} label={t("EmberDeck zeigen auf")} />;
  return <>
    <UsageChoice status={status} actions={actions} />
    <RemoteHints status={status} actions={actions} firewall />
    {status.usage !== "panel" && <button className="secondary-button" onClick={onOpenRemote}>
      <TabletSmartphone size={16} aria-hidden="true" />{t("Handy & Tablet einrichten")}</button>}
  </>;
}

/** One paired device: name, kind, connection and rights; removing asks first (in the area). */
function DeviceRow({ device, paused, onRemove }: { device: RemoteDeviceInfo; paused: boolean; onRemove: () => void }) {
  const seen = new Date(device.lastSeen);
  const state = paused ? t("pausiert")
    : device.connected ? t("verbunden")
    : Number.isNaN(seen.getTime()) ? t("getrennt")
    : t("getrennt · zuletzt gesehen {time}", { time: seen.toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) });
  const Icon = device.form === "tablet" ? Tablet : Smartphone;
  return <li className="remote-device">
    <span className={`remote-device-icon ${device.connected && !paused ? "connected" : ""}`} aria-hidden="true"><Icon size={22} /></span>
    <span className="remote-device-text">
      <strong>{device.name}</strong>
      <small>{[device.form === "tablet" ? t("Tablet") : t("Handy"), state, rightsSummary(device)].join(" · ")}</small>
    </span>
    <button className="icon-button" aria-label={t("{name} entfernen", { name: device.name })} onClick={onRemove}><Trash2 size={18} aria-hidden="true" /></button>
  </li>;
}

/** "Standardrechte für neue Geräte": the same list as a device's "Rechte" in the device centre (devices/RightsPart.tsx),
 * for what the pairing dialog on the PC ticks first. Read once from the host, each change saved there as a whole
 * (remote.defaults set; the host keeps it normalized) – never sent to a paired device. Nothing while it is not read. */
function DefaultsSection() {
  const { run } = useDeckActions();
  const [defaults, setDefaults] = useState<DeviceDefaults | null>(null);
  const headingId = useId();
  useEffect(() => {
    let live = true;
    void run("remote.defaults", {}).then((read) => { if (live && read) setDefaults(read); });
    return () => { live = false; };
  }, [run]);
  if (!defaults) return null;
  const save = async (change: RightsChange) => {
    const before = defaults;
    const next: DeviceDefaults = { ...defaults, ...change, scopes: change.scopes ?? defaults.scopes };
    setDefaults(next);
    const saved = await run("remote.defaults", { set: next });
    if (saved) { setDefaults(saved); return; }
    // Refused (its message is out already, e.g. while the one-time raise is pending): show what the host keeps, never
    // the change as if it were saved (review M2).
    setDefaults((await run("remote.defaults", {})) ?? before);
  };
  return <section className="remote-defaults" aria-labelledby={headingId}>
    <h3 id={headingId}>{t("Standardrechte für neue Geräte")}</h3>
    <p className="muted">{t("Das Kopplungsfenster am PC hakt diese Rechte vor; dort lässt sich vor dem Zulassen noch etwas abwählen. Gekoppelte Geräte änderst du unter Geräte & Layouts → Gerät → Rechte.")}</p>
    <RightsList rights={defaults} title={t("Was darf ein neues Gerät?")} onChange={(change) => void save(change)} />
    <ScopesList scopes={defaults.scopes} onChange={(scopes) => void save({ scopes })} />
  </section>;
}

/** Port and network adapter (folded away: rarely needed). Opens by itself when the port is the reason. */
function Advanced({ status, actions }: { status: RemoteStatus; actions: Actions }) {
  const { toast } = useDeckActions();
  const portReason = status.reason === "portInUse" || status.reason === "portReserved";
  const [open, setOpen] = useState(portReason);
  useEffect(() => { if (portReason) setOpen(true); }, [portReason]);
  const [port, setPort] = useState(String(status.port));
  useEffect(() => setPort(String(status.port)), [status.port]);
  const [invalid, setInvalid] = useState(false);
  const noteId = useId();
  const apply = async () => {
    const text = port.trim(), value = Number(text);
    if (!/^\d{4,5}$/.test(text) || value < 1024 || value > 65535) { setInvalid(true); return; }
    setInvalid(false);
    if (value !== status.port && await actions.configure({ port: value })) toast(t("Port {port} übernommen.", { port: value }));
  };
  // The status names the adapters and the address in use, not whether it was chosen automatically: the list says
  // which one is in use and offers the others (an older host without the list: none).
  const interfaces = status.interfaces ?? [];
  const inUse = status.listening ? interfaces.find((i) => i.address === status.address) : undefined;
  const choose = async (interfaceId: string | null) => { if (await actions.configure({ interfaceId })) toast(t("Netzwerkadapter übernommen.")); };
  return <details className="mode-more remote-advanced" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>{t("Erweitert: Port und Netzwerkadapter")}</summary>
    <div className="remote-port">
      <label className="field">{t("Port")}
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={5} value={port} aria-invalid={invalid || undefined} aria-describedby={noteId}
          onChange={(e) => setPort(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void apply(); } }} />
      </label>
      <button className="secondary-button" onClick={() => void apply()}>{t("Port übernehmen")}</button>
    </div>
    <p id={noteId} className={invalid ? "remote-error" : "muted"} role={invalid ? "alert" : undefined}>
      {invalid ? t("Eine Zahl von 1024 bis 65535 eingeben.") : t("Standard: 47823. Geräte erreichen den PC danach unter der neuen Adresse; am einfachsten neu koppeln.")}</p>
    <div className="field" role="group" aria-label={t("Netzwerkadapter")}>
      <span className="field-label">{t("Netzwerkadapter")}</span>
      <p className="muted">{inUse ? t("Zurzeit: {name} ({address}).", { name: inUse.name, address: inUse.address })
        : interfaces.length ? t("Zurzeit benutzt der Server keinen Adapter.") : t("Kein Netzwerkadapter mit privater Adresse gefunden.")}</p>
      {interfaces.length > 0 && <div className="remote-adapters">
        <button className="secondary-button" onClick={() => void choose(null)}>{t("Automatisch wählen")}</button>
        {interfaces.map((i) => <button key={i.id} className="secondary-button" disabled={inUse?.id === i.id} onClick={() => void choose(i.id)}>
          {t("{name} verwenden", { name: i.name })}{" "}<small>{i.address}</small></button>)}
      </div>}
    </div>
  </details>;
}

/** Einstellungen → Handy & Tablet. */
export function RemoteSettings() {
  const remote = useRemoteStatus();
  const actions = useRemoteActions(remote.take);
  const [removing, setRemoving] = useState<RemoteDeviceInfo | "all" | null>(null);
  const statusId = useId();
  const blockedId = useId();
  const status = remote.status;
  if (!status) return <ReadFailed remote={remote} />;
  const paused = status.usage === "panel" || !status.enabled;
  const line = remoteStatusLine(status);
  const blocked = pairBlock(status);
  const devices = status.devices;
  return <div className="remote-settings">
    <h3>{t("Dein Dashboard auf Handy und Tablet")}</h3>
    {status.usage === "panel" ? <>
      <p className="muted">{t("Gerade zeigt EmberDeck nur auf dem zweiten Bildschirm. Für Handy und Tablet hier umstellen:")}</p>
      <UsageChoice status={status} actions={actions} />
    </> : <Toggle label={t("Handy & Tablet")} checked={status.enabled} onChange={(enabled) => void actions.configure({ enabled })}
      detail={status.enabled ? t("An: Geräte im Heimnetz dürfen sich verbinden.") : t("Aus: kein Zugang über das Netzwerk. Gekoppelte Geräte bleiben gespeichert.")} />}
    <div className="remote-status-row">
      <p id={statusId} className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />{line.text}</p>
      {status.usage !== "panel" && status.enabled && !status.listening && status.reason === "noFirewallRule" &&
        // The firewall part below has its own "Freigeben": this one names what it allows, so the two differ for a screen reader.
        <button className="secondary-button" aria-label={t("Firewall freigeben")} onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>}
    </div>
    {status.listening && status.address && <div className="remote-address-box">
      <small>{t("Adresse für den Browser des Geräts")}</small>
      <p className="remote-address">{`http://${status.address}:${status.port}`}</p>
    </div>}
    <RemoteHints status={status} actions={actions} />
    <p className="info-box remote-plain" role="note"><strong>{t("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen")}</strong>{" "}
      <span>{t("Andere im selben Netz könnten mitlesen. Nicht in Gast-, Hotel- oder Firmennetzen einschalten.")}</span></p>
    {/* From the road: the remote access over a private VPN has its own section (RemoteAccessSettings.tsx). */}
    {status.usage !== "panel" && <button className="text-button remote-to-access" onClick={() => openSettingsTab("access")}>
      <Globe size={16} aria-hidden="true" />{status.vpn?.listening ? t("Fernzugriff") : t("Von unterwegs verbinden: Fernzugriff")}</button>}
    <div className="help-actions">
      <button className="primary-button" disabled={!canPair(status)} aria-describedby={blocked ? blockedId : undefined} onClick={openPairing}>
        <QrCode size={18} aria-hidden="true" />{t("Gerät koppeln")}</button>
      {blocked && <small id={blockedId} className="remote-pair-block muted">{blocked}</small>}
      <button className="secondary-button" onClick={openDeviceCenter}><LayoutGrid size={18} aria-hidden="true" />{t("Geräte & Layouts öffnen")}</button>
      {status.usage !== "panel" && <TroubleshootButton />}
    </div>

    <div className="section-divider" />
    <h3>{t("Gekoppelte Geräte")}</h3>
    <div className="remote-devices">
      {devices.length ? <>
        {paused && <p className="muted">{devices.length === 1
          ? t("1 Gerät pausiert – es verbindet sich wieder, sobald Handy & Tablet an ist.")
          : t("{n} Geräte pausiert – sie verbinden sich wieder, sobald Handy & Tablet an ist.", { n: devices.length })}</p>}
        <ul className="remote-device-list" aria-label={t("Gekoppelte Geräte")}>
          {devices.map((device) => <DeviceRow key={device.id} device={device} paused={paused} onRemove={() => setRemoving(device)} />)}
        </ul>
        {devices.length > 1 && <button className="text-button" onClick={() => setRemoving("all")}>{t("Alle Geräte entfernen")}</button>}
      </> : <p className="muted">{t("Noch kein Gerät gekoppelt.")}</p>}
    </div>

    <div className="section-divider" />
    <DefaultsSection />

    <div className="section-divider" />
    <h3>{t("Firewall-Freigabe")}</h3>
    {status.firewall === "ok" ? <>
      <p className="muted">{t("Angelegt: eingehende Verbindungen auf Port {port}, nur in privaten Netzwerken aus dem eigenen Subnetz.", { port: status.port })}</p>
      <button className="text-button" onClick={() => void actions.firewall("remove")}><ShieldOff size={16} aria-hidden="true" />{t("Firewall-Freigabe entfernen")}</button>
    </> : <>
      <p className="muted">{status.firewall === "missing"
        ? t("Fehlt. Ohne sie erreicht kein Gerät den PC. Windows fragt einmal nach Administratorrechten; die Freigabe gilt nur für private Netzwerke im eigenen Subnetz.")
        : t("Unbekannt: EmberDeck konnte die Regel nicht lesen.")}</p>
      <UacDeclinedHint status={status} actions={actions} button={false} />
      <button className="secondary-button" onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>
    </>}
    {status.usage !== "panel" && <Toggle label={t("Unsichtbar im Infobereich starten")} checked={status.startHidden}
      onChange={(startHidden) => void actions.configure({ startHidden })}
      detail={t("Beim Start mit Windows ohne Panel öffnet sich kein Fenster: EmberDeck läuft im Infobereich, und Handy und Tablet verbinden sich trotzdem.")} />}
    {status.usb && <><div className="section-divider" /><RemoteUsb status={status} take={remote.take} /></>}
    <Advanced status={status} actions={actions} />

    {removing === "all" && <ConfirmDialog title={t("Alle {n} Geräte entfernen?", { n: devices.length })} label={t("Alle entfernen")}
      detail={t("Alle Geräte werden sofort getrennt und müssen neu gekoppelt werden. Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(null)} onConfirm={() => { setRemoving(null); void actions.removeAll(); }} />}
    {removing && removing !== "all" && <ConfirmDialog title={t("„{name}“ entfernen?", { name: removing.name })} label={t("Entfernen")}
      detail={t("Das Gerät wird sofort getrennt. Zum erneuten Verbinden muss es neu gekoppelt werden; Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(null)} onConfirm={() => { const id = removing.id; setRemoving(null); void actions.remove(id); }} />}
  </div>;
}
