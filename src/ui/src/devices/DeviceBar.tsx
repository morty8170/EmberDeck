// The device centre's bar (decision A5): every paired device with its symbol, a connection dot and whether its layout
// is automatic or customised, "Gerät koppeln", and "Vorschau ohne Gerät" with typical phones and tablets to plan before
// a device is paired. Two radio groups share one choice: the device or the size the preview shows.
import "../locales/en-app-pc";
import "../locales/en-remote-pc";
import type { ReactNode } from "react";
import { Plus, Smartphone, Tablet } from "lucide-react";
import type { RemoteDeviceInfo } from "../commands";
import { t } from "../i18n";
import { deviceSizeIds, deviceSizeLabel, deviceSizes, type DeviceSizeId } from "../preview/deviceSizes";
import { useRadioGroup } from "../radioGroup";
import type { Profile } from "../types";
import "./appBadge.css";
import { isAppClient } from "./appCodes";
import { layoutOfDevice } from "./deviceLayoutEdit";
import { formLabel } from "./labels";
import { openPairing } from "./openDeviceCenter";

export type CenterChoice = { kind: "device"; id: string } | { kind: "size"; id: DeviceSizeId };

/** "Automatisch" follows the PC's Start dashboard (hidden widgets included); "Angepasst" has its own pages. */
export const layoutBadge = (profile: Profile, device: RemoteDeviceInfo) =>
  layoutOfDevice(profile, device)?.mode === "custom" ? t("Angepasst") : t("Automatisch");

export function DeviceBar({ id, devices, profile, choice, onChoose, paused, note, hint }: {
  /** For the device centre's "Geräte" while a layout is edited (it opens and closes the bar). */
  id?: string;
  /** The paired devices; null while the status is not known. */
  devices: readonly RemoteDeviceInfo[] | null;
  profile: Profile;
  choice: CenterChoice;
  onChoose: (choice: CenterChoice) => void;
  /** Handy & Tablet is off: the devices are paused (no connection dot). */
  paused: boolean;
  /** Shown instead of the devices while their status is unknown (reading, or it failed with its button). */
  note?: ReactNode;
  /** A line under the bar: why the devices cannot connect right now (CenterHints.tsx). */
  hint?: ReactNode;
}) {
  const list = devices ?? [];
  const deviceRadios = useRadioGroup(list.map((d) => d.id), choice.kind === "device" ? choice.id : undefined);
  const sizeRadios = useRadioGroup(deviceSizeIds, choice.kind === "size" ? choice.id : undefined);
  // data-tour: the tour's chapter "Handy & Tablet" (onboarding/tourChapters.ts) starts here.
  return <nav id={id} className="device-bar" aria-label={t("Geräte & Layouts")} data-tour="device-bar">
    {note ?? (list.length
      ? <div className="device-bar-group" role="radiogroup" aria-label={t("Geräte")} onKeyDown={deviceRadios.onKeyDown}>
        {list.map((device, index) => {
          const Icon = device.form === "tablet" ? Tablet : Smartphone;
          const live = device.connected && !paused;
          const state = paused ? t("pausiert") : device.connected ? t("verbunden") : t("getrennt");
          const badge = layoutBadge(profile, device);
          const checked = choice.kind === "device" && choice.id === device.id;
          // The Android app (the device said so in its hello, RemoteDeviceInfo.lastClient): a small "App" badge.
          const app = isAppClient(device.lastClient);
          return <button key={device.id} role="radio" aria-checked={checked} tabIndex={deviceRadios.tabIndex(index)}
            className={`device-chip${checked ? " active" : ""}`} aria-label={[device.name, formLabel(device.form), app ? t("App") : null, state, badge].filter(Boolean).join(", ")}
            onClick={() => onChoose({ kind: "device", id: device.id })}>
            <span className={`device-chip-icon dot${live ? " connected" : ""}`} aria-hidden="true"><Icon size={20} /></span>
            <span className="device-chip-text"><strong>{device.name}</strong><small>{badge}{app && <span className="device-chip-app" aria-hidden="true">{t("App")}</span>}</small></span>
          </button>;
        })}
      </div>
      : <p className="device-bar-empty">{t("Noch kein Gerät gekoppelt.")}</p>)}
    <button className="secondary-button device-bar-pair" onClick={openPairing}><Plus size={18} aria-hidden="true" />{t("Gerät koppeln")}</button>
    <div className="device-bar-group device-bar-sizes" role="radiogroup" aria-label={t("Vorschau ohne Gerät")} onKeyDown={sizeRadios.onKeyDown}>
      <span className="device-bar-label" aria-hidden="true">{t("Vorschau ohne Gerät")}</span>
      {deviceSizeIds.map((id, index) => {
        const checked = choice.kind === "size" && choice.id === id;
        const size = deviceSizes[id];
        // The size itself in the name and the tooltip; once chosen it stands under the preview (one row for all seven).
        const dimensions = `${size.width} × ${size.height}`;
        return <button key={id} role="radio" aria-checked={checked} tabIndex={sizeRadios.tabIndex(index)}
          className={`device-size${checked ? " active" : ""}`} aria-label={`${deviceSizeLabel(id)}, ${dimensions}`} title={dimensions}
          onClick={() => onChoose({ kind: "size", id })}>
          {deviceSizeLabel(id)}
        </button>;
      })}
    </div>
    {hint}
  </nav>;
}
