// Phones and tablets as an EmberDeck screen in the settings (decisions A4): at the top of Einstellungen → Anzeige &
// Geräte the switch "EmberDeck zeigen auf" (second screen, phone & tablet, or both; takes effect at once), and the area
// Einstellungen → Handy & Tablet: on or off with what is true now, the one way into "Handy & Tablet" itself, the paired
// devices as cards (RemoteDeviceCards.tsx) and, folded away with their state, the parts that are rarely needed – the
// rights new devices start with (remote.defaults), "Per USB (Android)" (RemoteUsb.tsx), "Unterwegs (über Tailscale)"
// (RemoteAccessSettings.tsx), address and encryption, the firewall rule, port and network adapter. The host keeps all of
// it (remote.json and remote-devices.bin, never the profile); every remote.* command answers with the status after the
// change, and the "remote" event brings changes made elsewhere (devices/useRemoteStatus.ts). What belongs to one device
// is set in "Handy & Tablet" and opened there at its place (devices/studio/openAt.ts).
import "../design/firewall.css";
import "../design/remoteSettings.css";
import "../locales/en-pair35";
import "../locales/en-remote-pc";
import "../locales/en-settings35";
import "../locales/en-vpn34";
import { useEffect, useId, useState, type ReactNode } from "react";
import { BrickWallShield, Cable, ChevronDown, Earth, EyeOff, FolderDown, LockOpen, Network, QrCode, ShieldCheck, ShieldOff, TabletSmartphone, Wifi, type LucideIcon } from "lucide-react";
import { RemoteAccessSettings } from "./RemoteAccessSettings";
import { useDeckActions } from "../DeckContext";
import type { DeviceDefaults, RemoteDeviceInfo, RemoteStatus, RemoteUsageName } from "../commands";
import { openDeviceCenter, openPairing } from "../devices/openDeviceCenter";
import { RightsChoice, rightsSummary, type RightsChange } from "../devices/RightsPart";
import { canPair, firewallHint, notListeningReason, portTaken, remoteStatusLine, switchedOff } from "../devices/statusLine";
import { useRemoteStatus } from "../devices/useRemoteStatus";
import { ConfirmDialog } from "../ConfirmDialog";
import { evenRow } from "../evenRow";
import { msg, t } from "../i18n";
import { ReceivedFolder, useReceivedFolder } from "../phone/ReceivedFolder";
import { ChoiceList, Toggle } from "./controls";
import { OpenRights, RemoteDeviceCards } from "./RemoteDeviceCards";
import { RemoteUsb } from "./RemoteUsb";
import { TroubleshootButton } from "./TroubleshootButton";

type Remote = ReturnType<typeof useRemoteStatus>;

/** The three ways to use EmberDeck: what each does (shown with the choice) and what happened (said after the switch). */
const usageChoices: { value: RemoteUsageName; label: string; detail: string; done: string }[] = [
  { value: "panel", label: msg("Zweiter Bildschirm"),
    detail: msg("PC-Display nutzen. Gekoppelte Geräte bleiben gespeichert und pausieren."),
    done: msg("Zweiter Bildschirm eingestellt. Gekoppelte Geräte sind pausiert und bleiben gespeichert.") },
  { value: "devices", label: msg("Handy & Tablet"),
    detail: msg("Dein Dashboard auf Handy und Tablet. Das PC-Fenster zeigt dann „Handy & Tablet“."),
    done: msg("Handy & Tablet eingestellt. Geräte können sich gleich verbinden, das PC-Fenster zeigt jetzt „Handy & Tablet“.") },
  { value: "both", label: msg("Beides"),
    detail: msg("Dashboard am PC und auf deinen Geräten. „Handy & Tablet“ öffnet sich über dem Dashboard."),
    done: msg("Beides eingestellt. Das Dashboard am PC bleibt, Handy und Tablet können sich gleich verbinden.") },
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
    freePort: async (before: RemoteStatus) => {
      const next = await run("remote.port.free");
      if (!take(next)) return;
      if (next.port === before.port) { if (!portTaken(next)) toast(t("Port {port} ist wieder frei.", { port: next.port })); }
      else toast([t("EmberDeck benutzt jetzt Port {port}.", { port: next.port }), next.devices.length > 0 && t("Kopple deine Geräte neu.")].filter(Boolean).join(" "));
    },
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
 * line come from devices/statusLine.ts (shared with the device centre). Switched off is none: the pairing says so and
 * switches it on there, and the dashboard on the PC stays (devices/pair/turnOn.tsx). */
function pairBlock(s: RemoteStatus): string | null {
  if (canPair(s) || switchedOff(s)) return null;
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

/** The port is taken and EmberDeck may not change it by itself: a device knows it, or somebody typed it. One button for a free one, and
 * what that costs. `said`: the status line above names who has it already. */
function PortHint({ status, actions, said }: { status: RemoteStatus; actions: Actions; said: boolean }) {
  const [busy, setBusy] = useState(false), reason = portTaken(status);
  if (!reason) return null;
  const take = async () => { setBusy(true); await actions.freePort(status); setBusy(false); };
  return <div className="info-box remote-hint" role="note">
    <strong>{t("Port {port} ist nicht frei", { port: status.port })}</strong>
    <p>{[!said && notListeningReason({ ...status, reason }), t("Wird er frei, geht es von selbst weiter."),
      status.devices.length ? t("Nimmst du einen anderen, musst du deine Geräte neu koppeln.") : t("Du kannst auch einen anderen nehmen.")].filter(Boolean).join(" ")}</p>
    <button className="secondary-button" disabled={busy} onClick={() => void take()}><Network size={16} aria-hidden="true" />{t("Freien Port nehmen")}</button>
  </div>;
}

/** What stands in the way, each with what helps: a public or company network, a profile Windows does not name, a
 * missing firewall rule or a declined prompt for it, a port that is taken, a changed address. `alone`: on a page without its own "Freigeben" and
 * "Gerät koppeln" (Anzeige & Geräte) the hints bring them. Nothing while EmberDeck shows on the panel only. */
function RemoteHints({ status, actions, alone = false }: { status: RemoteStatus; actions: Actions; alone?: boolean }) {
  if (status.usage === "panel") return null;
  const domain = !status.listening && status.category === "domain";
  const isPublic = !status.listening && status.category === "public";
  // The host says "publicProfile" also when Windows names no profile: that one gets its own words, never "Öffentlich".
  const unknownProfile = !status.listening && status.reason === "publicProfile" && status.category !== "public" && status.category !== "domain";
  const declined = alone && uacDeclined(status, actions);
  return <>
    {alone && <UacDeclinedHint status={status} actions={actions} button />}
    <PortHint status={status} actions={actions} said={!alone && !status.listening && portTaken(status) === status.reason} />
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
    {alone && !declined && status.firewall === "missing" && <div data-firewall-missing className="info-box remote-hint" role="note">
      <strong>{t("Firewall-Freigabe fehlt")}</strong>
      <p>{firewallHint(status, true)}</p>
      <button className="secondary-button" onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>
    </div>}
    {!status.listening && status.reason === "addressChanged" && <div className="info-box remote-hint" role="note">
      <strong>{t("Adresse geändert")}</strong>
      <p>{t("Der Server startet von selbst wieder, sobald eine private Adresse da ist. Ist es eine neue, löschst du auf iPhone und iPad das EmberDeck-Symbol und koppelst neu; ein Android-Handy steckst du einmal per USB an. Dauerhaft hilft eine feste Adresse für den PC im Router.")}</p>
    </div>}
    {/* Back on another address (ruling R21): the same hint as in the device centre, until the next pairing. */}
    {status.listening && status.addressChangedAt && <div className="info-box remote-hint" role="note">
      <strong>{t("Adresse geändert")}</strong>
      <p>{t("Die Adresse des PCs hat sich geändert. Auf iPhone und iPad das EmberDeck-Symbol löschen und neu koppeln. Ein Android-Handy einmal per USB anstecken, dann kennt die App die neue Adresse.")}</p>
      {alone && <button className="secondary-button" onClick={openPairing}><QrCode size={16} aria-hidden="true" />{t("Gerät koppeln")}</button>}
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
    <RemoteHints status={status} actions={actions} alone />
    {status.usage !== "panel" && <button className="secondary-button" onClick={onOpenRemote}>
      <TabletSmartphone size={16} aria-hidden="true" />{t("Handy & Tablet einrichten")}</button>}
  </>;
}

/** A part that is rarely needed, closed: what it is for and how it stands right now. It opens by itself when something
 * has to be done in it (`when`), but never closes under a finger: switching Tailscale off or unplugging the phone leaves
 * it open. */
function Group({ icon: Symbol, title, about, state, when = false, missing = false, className = "", children }: {
  icon: LucideIcon; title: string; about: string; state: string; when?: boolean; missing?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(when);
  useEffect(() => { if (when) setOpen(true); }, [when]);
  return <details className={`pref-service remote-fold ${className}`} data-firewall-missing={missing || undefined} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
    <summary>
      <span className="service-icon" aria-hidden="true"><Symbol size={21} /></span>
      <span><strong>{title}</strong>{" "}<small>{about}</small></span>{" "}
      <small className="remote-fold-state">{state}</small>
      <ChevronDown size={20} aria-hidden="true" />
    </summary>
    <div className="pref-service-inner">{children}</div>
  </details>;
}

/** "Standardrechte für neue Geräte": the same choice as a device's "Rechte" in "Handy & Tablet" (devices/RightsPart.tsx),
 * for what the pairing window on the PC suggests. Read once from the host, each change saved there as a whole
 * (remote.defaults set; the host keeps it normalized) – never sent to a paired device. Nothing while it is not read. */
function DefaultsGroup({ paired }: { paired: boolean }) {
  const { run } = useDeckActions();
  const [defaults, setDefaults] = useState<DeviceDefaults | null>(null);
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
  return <Group icon={ShieldCheck} title={t("Standardrechte für neue Geräte")} className="remote-defaults" about={t("Damit startet jedes Gerät, das du koppelst.")} state={rightsSummary(defaults)}>
    <RightsChoice rights={defaults} label={t("Was darf ein neues Gerät?")} onChange={(change) => void save(change)} />
    <p className="muted">{t("Das Kopplungsfenster am PC schlägt diese Rechte vor; vor dem Zulassen kannst du sie dort noch ändern. Gekoppelte Geräte änderst du unter Handy & Tablet → Gerät → Einstellungen → Rechte.")}</p>
    {paired && <OpenRights />}
  </Group>;
}

/** "Ordner für Empfangenes": the phone sends people here when the folder takes nothing, so it is open then and says why. */
function ReceivedGroup() {
  const place = useReceivedFolder(), { folder } = place, trouble = !!folder && folder.state !== "fine" && folder.state !== "unknown";
  return <Group icon={FolderDown} title={t("Ordner für Empfangenes")} about={t("Hierhin kommen Fotos und Dateien vom Handy.")} when={trouble}
    state={trouble ? t("Nimmt nichts an") : folder?.path.split("\\").filter(Boolean).at(-1) ?? ""}>
    <ReceivedFolder place={place} titled />
  </Group>;
}

/** Port and network adapter (folded away: rarely needed). Opens by itself when the port is the reason. */
function Advanced({ status, actions }: { status: RemoteStatus; actions: Actions }) {
  const { toast } = useDeckActions();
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
  return <Group icon={Network} title={t("Erweitert: Port und Netzwerkadapter")} className="remote-advanced" about={t("Nur nötig, wenn der Port belegt ist oder der PC mehrere Netze hat.")}
    state={t("Port {port}", { port: status.port })} when={!!portTaken(status)}>
    <div className="remote-port">
      <label className="field">{t("Port")}
        <input type="text" inputMode="numeric" autoComplete="off" maxLength={5} value={port} aria-invalid={invalid || undefined} aria-describedby={noteId}
          onChange={(e) => setPort(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void apply(); } }} />
      </label>
      <button className="secondary-button" onClick={() => void apply()}>{t("Port übernehmen")}</button>
    </div>
    <p id={noteId} className={invalid ? "remote-error" : "muted"} role={invalid ? "alert" : undefined}>
      {invalid ? t("Eine Zahl von 1024 bis 65535 eingeben.") : t("Standard: 47823. Mit einem anderen Port musst du deine Geräte neu koppeln.")}</p>
    <div className="field" role="group" aria-label={t("Netzwerkadapter")}>
      <span className="field-label">{t("Netzwerkadapter")}</span>
      <p className="muted">{inUse ? t("Zurzeit: {name} ({address}).", { name: inUse.name, address: inUse.address })
        : interfaces.length ? t("Zurzeit benutzt der Server keinen Adapter.") : t("Kein Netzwerkadapter mit privater Adresse gefunden.")}</p>
      {interfaces.length > 0 && <div className="remote-adapters even-row" style={evenRow([t("Automatisch wählen"), ...interfaces.map((i) => t("{name} verwenden", { name: i.name }))])}>
        <button className="secondary-button" onClick={() => void choose(null)}>{t("Automatisch wählen")}</button>
        {interfaces.map((i) => <button key={i.id} className="secondary-button" disabled={inUse?.id === i.id} onClick={() => void choose(i.id)}>
          {t("{name} verwenden", { name: i.name })}{" "}<small>{i.address}</small></button>)}
      </div>}
    </div>
  </Group>;
}

/** The cable in a few words, and whether a phone on it still waits for something (connected over it, or paired in the
 * browser there: done, as in RemoteUsb.tsx). "An" only when a phone plugged in now would be found. */
function usbState({ usb, devices }: RemoteStatus, paused: boolean): { state: string; waits: boolean } {
  if (!usb.enabled) return { state: t("Aus"), waits: false };
  if (paused) return { state: t("Pausiert"), waits: false };
  if (devices.some((d) => d.connected && d.secure)) return { state: t("Verbunden"), waits: false };
  const onCable = usb.devices.filter((d) => d.state !== "wireless");
  if (onCable.length) return { state: onCable.some((d) => d.state === "unauthorized") ? t("Am Handy erlauben") : t("Handy erkannt"), waits: true };
  if (usb.adb === "missing") return { state: t("Noch nicht eingerichtet"), waits: false };
  const ready = usb.listening ? usb.adb === "ok" || usb.adb === "unknown" : usb.reason === null;
  return { state: ready ? t("An") : t("Noch nicht bereit"), waits: false };
}

/** Einstellungen → Handy & Tablet. */
export function RemoteSettings() {
  const remote = useRemoteStatus();
  const actions = useRemoteActions(remote.take);
  const [removing, setRemoving] = useState<RemoteDeviceInfo | "all" | null>(null);
  const status = remote.status;
  if (!status) return <ReadFailed remote={remote} />;
  const { devices, usb, vpn } = status;
  const panel = status.usage === "panel", off = !panel && !status.enabled, paused = panel || off;
  const line = remoteStatusLine(status);
  // The rule is all that is missing: the way to it stands at the top, not only in its own part below.
  const needsRule = !paused && !status.listening && status.reason === "noFirewallRule";
  const cable = usb && usbState(status, paused);
  const address = status.listening && status.address ? `${status.address}:${status.port}` : null;
  return <div className="remote-settings">
    {panel ? <>
      <p className="muted">{t("Gerade zeigt EmberDeck nur auf dem zweiten Bildschirm. Für Handy und Tablet hier umstellen:")}</p>
      <UsageChoice status={status} actions={actions} />
    </> : <>
      <Toggle label={t("Handy & Tablet")} checked={status.enabled} onChange={(enabled) => void actions.configure({ enabled })} />
      <div className="remote-status-row" data-firewall-missing={needsRule || undefined}>
        <p className={`remote-status ${line.tone}`} role="status"><span className="remote-status-dot" aria-hidden="true" />
          {off ? t("Aus: kein Zugang über das Netzwerk. Gekoppelte Geräte bleiben gespeichert.") : line.text}</p>
        {/* The firewall part below has its own "Freigeben": this one names what it allows, so the two differ for a screen reader. */}
        {needsRule && <button className="secondary-button" aria-label={t("Firewall freigeben")} onClick={() => void actions.firewall("add")}>
          <ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>}
      </div>
      {status.isolated && status.reason === "noFirewallRule" && status.firewall === "missing" && <p className="muted">{firewallHint(status, true)}</p>}
      {needsRule && <UacDeclinedHint status={status} actions={actions} button={false} />}
      <RemoteHints status={status} actions={actions} />
    </>}
    <div className="remote-actions">
      <button className="primary-button" onClick={openDeviceCenter}><TabletSmartphone size={18} aria-hidden="true" />{t("Handy & Tablet öffnen")}</button>
      {!panel && <TroubleshootButton />}
    </div>

    <RemoteDeviceCards devices={devices} paused={paused} blocked={pairBlock(status)} onRemove={setRemoving} onRemoveAll={() => setRemoving("all")} />

    <h3>{t("Weitere Einstellungen")}</h3>
    <div className="remote-groups">
      <DefaultsGroup paired={devices.length > 0} />
      {!panel && <ReceivedGroup />}
      {cable && <Group icon={Cable} title={t("Per USB (Android)")} about={t("Richtet Android-Handys per Kabel ein und verbindet sie.")} state={cable.state} when={cable.waits}>
        <RemoteUsb status={status} take={remote.take} />
      </Group>}
      {!panel && <Group icon={Earth} title={t("Unterwegs (über Tailscale)")} about={t("Gekoppelte Geräte auch außerhalb deines WLANs nutzen.")}
        state={!vpn?.enabled ? t("Aus") : paused ? t("Pausiert") : vpn.listening ? t("An") : t("Noch nicht bereit")} when={!!vpn?.enabled && !vpn.listening && status.enabled && vpn.reason !== null}>
        <RemoteAccessSettings status={status} take={remote.take} />
      </Group>}
      <Group icon={LockOpen} title={t("Adresse und Verschlüsselung")} about={t("Unverschlüsselt im WLAN – nur im eigenen Heimnetz nutzen")} state={address ?? t("Keine Adresse")}>
        <p className="remote-plain" role="note">{t("Andere im selben Netz könnten mitlesen. Nicht in Gast-, Hotel- oder Firmennetzen einschalten.")}</p>
        {address ? <div className="remote-address-box">
          <small>{t("Adresse für iPhone und iPad (Safari)")}</small>
          <p className="remote-address">{`http://${address}`}</p>
        </div> : <p className="muted">{t("Sobald Geräte sich verbinden können, steht hier die Adresse.")}</p>}
      </Group>
      {/* Marked once, around the whole part, and only while phones and tablets are used at all. */}
      <Group icon={BrickWallShield} title={t("Firewall-Freigabe")} about={t("Erlaubt Geräten im Heimnetz die Verbindung zu EmberDeck.")}
        state={status.firewall === "ok" ? t("Aktiv") : status.firewall === "missing" ? t("Fehlt") : t("Unbekannt")}
        missing={!panel && status.firewall === "missing"} when={!panel && !needsRule && uacDeclined(status, actions)}>
        {status.firewall === "ok" ? <>
          <p className="muted">{t("Angelegt: eingehende Verbindungen auf Port {port}, nur in privaten Netzwerken aus dem eigenen Subnetz.", { port: status.port })}</p>
          <button className="text-button" onClick={() => void actions.firewall("remove")}><ShieldOff size={16} aria-hidden="true" />{t("Firewall-Freigabe entfernen")}</button>
        </> : <>
          <p className="muted">{status.firewall === "missing" ? firewallHint(status, true) : t("Unbekannt: EmberDeck konnte die Regel nicht lesen.")}</p>
          {!needsRule && <UacDeclinedHint status={status} actions={actions} button={false} />}
          <button className="secondary-button" onClick={() => void actions.firewall("add")}><ShieldCheck size={16} aria-hidden="true" />{t("Freigeben")}</button>
        </>}
      </Group>
      <Advanced status={status} actions={actions} />
      {!panel && <div className="pref-service remote-start">
        <span className="service-icon" aria-hidden="true"><EyeOff size={21} /></span>
        <Toggle label={t("Unsichtbar im Infobereich starten")} checked={status.startHidden} onChange={(startHidden) => void actions.configure({ startHidden })}
          detail={t("Beim Start mit Windows ohne Panel öffnet sich kein Fenster: EmberDeck läuft im Infobereich, und Handy und Tablet verbinden sich trotzdem.")} />
      </div>}
    </div>

    {removing === "all" && <ConfirmDialog title={t("Alle {n} Geräte entfernen?", { n: devices.length })} label={t("Alle entfernen")}
      detail={t("Alle Geräte werden sofort getrennt und müssen neu gekoppelt werden. Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(null)} onConfirm={() => { setRemoving(null); void actions.removeAll(); }} />}
    {removing && removing !== "all" && <ConfirmDialog title={t("„{name}“ entfernen?", { name: removing.name })} label={t("Entfernen")}
      detail={t("Das Gerät wird sofort getrennt. Zum erneuten Verbinden muss es neu gekoppelt werden; Geräte-Layouts im Profil bleiben erhalten.")}
      onCancel={() => setRemoving(null)} onConfirm={() => { const id = removing.id; setRemoving(null); void actions.remove(id); }} />}
  </div>;
}
