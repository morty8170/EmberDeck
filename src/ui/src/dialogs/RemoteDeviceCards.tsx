// "Gekoppelte Geräte" in Einstellungen → Handy & Tablet (RemoteSettings.tsx): every phone and tablet as a card like in
// the area itself – its sign, its name and whether it is connected. A tap opens exactly that device there
// (devices/studio/openAt.ts). What is rarely needed waits behind "…": what the device may do, its settings, removing it.
// The last card is the page's one way to pair another device.
import "../locales/en-devices35";
import "../locales/en-remote-pc";
import "../locales/en-settings35";
import "./remoteDeviceMenu.css";
import { useId, useRef, useState } from "react";
import { Ellipsis, Plus, ShieldCheck, SlidersHorizontal, Trash2 } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { deviceKind, deviceKindName } from "../devices/deviceKind";
import { DeviceSign } from "../devices/DeviceSign";
import { openPairing } from "../devices/openDeviceCenter";
import { rightsSummary } from "../devices/RightsPart";
import { openStudioAt, type StudioPlace } from "../devices/studio/openAt";
import { Popover } from "../devices/studio/ui";
import { ago } from "../InfoWidgets";
import { t } from "../i18n";

/** What the card leaves out: the kind, what it may do and, while it is away, when it was last here. */
function about(device: RemoteDeviceInfo, online: boolean): string {
  const seen = Date.parse(device.lastSeen);
  return [deviceKindName(deviceKind(device)), rightsSummary(device),
    !online && seen > 0 && t("zuletzt gesehen {time}", { time: ago(seen) })].filter(Boolean).join(" · ");
}

function DeviceCard({ device, paused, onRemove }: { device: RemoteDeviceInfo; paused: boolean; onRemove: () => void }) {
  const [menu, setMenu] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const online = device.connected && !paused;
  const menuName = t("Mehr zu {name}", { name: device.name });
  const go = (place: StudioPlace) => { setMenu(false); openStudioAt({ ...place, deviceId: device.id }); };
  return <li className="remote-device" data-online={online || undefined}>
    <button type="button" className="remote-device-open" onClick={() => go({ half: "design" })}>
      <span className="remote-device-sign"><DeviceSign form={device.form} kind={deviceKind(device)} size={34} /></span>
      <span className="remote-device-text">
        <strong>{device.name}</strong>{" "}
        <small className="remote-device-state">{paused ? t("Pausiert") : device.connected ? t("Verbunden") : t("Nicht verbunden")}</small>
      </span>
    </button>
    <button ref={more} type="button" className="icon-button remote-device-more" aria-label={menuName} title={menuName} aria-haspopup="dialog" aria-expanded={menu}
      onClick={() => setMenu((open) => !open)}><Ellipsis size={20} aria-hidden="true" /></button>
    <Popover open={menu} anchor={more} label={menuName} className="device-menu" onClose={() => setMenu(false)}>
      <p className="device-menu-about"><strong>{device.name}</strong>{" "}<small>{about(device, online)}</small></p>
      <button type="button" data-autofocus onClick={() => go({ half: "settings", group: "rights" })}>
        <ShieldCheck size={19} aria-hidden="true" />{t("Rechte ändern")}</button>
      <button type="button" onClick={() => go({ half: "settings" })}>
        <SlidersHorizontal size={19} aria-hidden="true" />{t("Einstellungen öffnen")}</button>
      <button type="button" className="danger" onClick={() => { setMenu(false); onRemove(); }}>
        <Trash2 size={19} aria-hidden="true" />{t("Entfernen")}</button>
    </Popover>
  </li>;
}

/** Handy & Tablet → Gerät → Einstellungen → Rechte, for the device shown there (the others are one tap away). */
export function OpenRights() {
  return <button type="button" className="text-button" onClick={() => openStudioAt({ half: "settings", group: "rights" })}>{t("Rechte eines Geräts öffnen")}</button>;
}

/** `blocked`: why no device can be paired right now (null while one can). */
export function RemoteDeviceCards({ devices, paused, blocked, onRemove, onRemoveAll }: {
  devices: readonly RemoteDeviceInfo[]; paused: boolean; blocked: string | null; onRemove: (device: RemoteDeviceInfo) => void; onRemoveAll: () => void;
}) {
  const noteId = useId();
  return <div className="remote-devices">
    <h3>{t("Gekoppelte Geräte")}</h3>
    <p className="muted">{!devices.length ? t("Noch kein Gerät gekoppelt.")
      : !paused ? t("Tippe auf ein Gerät, um seine Seiten zu gestalten.")
      : devices.length === 1 ? t("1 Gerät pausiert – es verbindet sich wieder, sobald Handy & Tablet an ist.")
      : t("{n} Geräte pausiert – sie verbinden sich wieder, sobald Handy & Tablet an ist.", { n: devices.length })}</p>
    <ul className="remote-device-list" aria-label={t("Gekoppelte Geräte")}>
      {devices.map((device) => <DeviceCard key={device.id} device={device} paused={paused} onRemove={() => onRemove(device)} />)}
      {/* The whole card is the button; the line about it stands beside the name, so voice control finds "Gerät koppeln". */}
      <li className="remote-pair-card">
        <button type="button" disabled={!!blocked} aria-describedby={noteId} onClick={openPairing}>
          <span className="remote-pair-tile"><Plus size={22} aria-hidden="true" /></span><strong>{t("Gerät koppeln")}</strong></button>
        <small id={noteId} className="remote-pair-block">{blocked ?? t("Per QR-Code oder USB")}</small>
      </li>
    </ul>
    {devices.length > 1 && <button type="button" className="text-button" onClick={onRemoveAll}>{t("Alle Geräte entfernen")}</button>}
  </div>;
}
