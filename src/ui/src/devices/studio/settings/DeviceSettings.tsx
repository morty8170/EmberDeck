// The settings of one phone or tablet: the half "Einstellungen" of the area "Handy & Tablet", beside the picture of the
// device. Five groups that say what they are set to; one is open at a time. Everything is stored on the PC: the layout
// (text size, turning, standby, pages …) in the profile, the device's own values (name, design, rights) in the device list
// (deviceLayoutEdit.ts); a connected device shows a change within a moment.
import "../../../locales/en-app-pc";
import "../../../locales/en-devices35";
import "../../../locales/en-remote-pc";
import "./deviceSettings.css";
import { useRef } from "react";
import { LayoutTemplate, Moon, Palette, ShieldCheck, Smartphone, Tablet } from "lucide-react";
import type { RemoteDeviceInfo, RemoteStatus } from "../../../commands";
import { useProfile } from "../../../DeckContext";
import { resolveDeviceLayout } from "../../../deviceLayouts";
import { t } from "../../../i18n";
import { isAppClient } from "../../appCodes";
import type { DeviceEdit } from "../../deviceLayoutEdit";
import { usualSide } from "../../layout/types";
import { RaisedNotice } from "../../RaisedNotice";
import { PhoneNoticesSwitch, RightsChoice, rightsSummary } from "../../RightsPart";
import { layoutShown } from "../../useArrangement";
import { LayoutGroup, layoutValue } from "./LayoutGroup";
import { LookGroup, lookValue } from "./LookGroup";
import { ManageGroup, manageValue } from "./ManageGroup";
import { useShownGroup, type OpenGroup, type SettingsGroup } from "./openGroup";
import { SettingsGroupCard } from "./parts";
import type { GroupProps, SettingsStage } from "./shared";
import { StandbyGroup, standbyValue } from "./StandbyGroup";

export type { OpenGroup, SettingsGroup, SettingsStage };

/** The names the tours find the groups by (data-tour), there whether a group is open or not: how a device is operated is
 * one of the choices of "Aussehen". */
const anchors: Record<SettingsGroup, string> = {
  look: "device-controls", standby: "device-standby", rights: "device-rights", layout: "device-layout", device: "device-manage",
};

/** How the device is connected and what that means for changes made here. */
function connectionLine(device: RemoteDeviceInfo, paused: boolean): string {
  if (paused) return t("Pausiert, solange Handy & Tablet aus ist.");
  if (!device.connected) return t("Gerade nicht verbunden. Änderungen kommen beim nächsten Verbinden an.");
  if (device.secure) return t("Verbunden per USB-Kabel");
  return isAppClient(device.lastClient) ? t("Verbunden im WLAN, mit der EmberDeck-App") : t("Verbunden im WLAN");
}

/** Render with `key={device.id}`: a started name or an open question belongs to this device only. */
export function DeviceSettings({ device, status, take, edit, group, onGroup, stage, stageShowsSaver = false }: {
  device: RemoteDeviceInfo;
  status: RemoteStatus;
  take: (status: RemoteStatus | undefined) => unknown;
  /** The changes for this device (useDeviceEdit, one instance for the whole area). */
  edit: DeviceEdit;
  /** The open group (useOpenGroup); null: all closed; undefined: not chosen yet, "Aussehen" is open where it has room. */
  group: OpenGroup;
  onGroup: (group: SettingsGroup | null) => void;
  /** What the picture of the device beside it shows (the studio itself fits); without one its first page. */
  stage?: SettingsStage;
  /** That picture shows the screen saver itself while "Standby" is open: no small one is drawn here. */
  stageShowsSaver?: boolean;
}) {
  const profile = useProfile();
  const shown = layoutShown(profile, device.form, edit.layout);
  const paused = status.usage === "panel" || !status.enabled;
  const layoutId = edit.layout?.id;
  const all: GroupProps = { device, status, take, edit, shown, pcShows: status.usage !== "devices",
    others: layoutId ? status.devices.filter((other) => other.id !== device.id && other.layoutId === layoutId) : [] };
  const panel = useRef<HTMLElement>(null), open = useShownGroup(panel, group), byItself = group === undefined;
  const card = (id: SettingsGroup) => ({ tour: anchors[id], open: open === id, byItself, onToggle: () => onGroup(open === id ? null : id) });
  // Whoever uses the group that opened by itself keeps it open, also in a smaller window.
  return <section ref={panel} className="device-settings" aria-label={t("Einstellungen von „{name}“", { name: device.name })} data-tour="device-settings"
    onFocus={byItself && open ? () => onGroup(open) : undefined}>
    <header className="device-settings-head">
      <h2>{device.name}</h2>
      <p>{connectionLine(device, paused)}</p>
    </header>
    <div className="device-settings-groups">
      {!!status.grantsRaised && <RaisedNotice count={status.grantsRaised} onRights={() => onGroup("rights")} />}
      <SettingsGroupCard {...card("look")} title={t("Aussehen")} value={lookValue(all)} icon={Palette}>
        <LookGroup {...all} pages={resolveDeviceLayout(profile, shown)} />
      </SettingsGroupCard>
      <SettingsGroupCard {...card("standby")} title={t("Standby")} value={standbyValue(shown)} icon={Moon}>
        <StandbyGroup {...all} stageShowsSaver={stageShowsSaver} />
      </SettingsGroupCard>
      <SettingsGroupCard {...card("rights")} title={t("Rechte")} value={rightsSummary(device)} icon={ShieldCheck}>
        <RightsChoice rights={device} label={t("Was darf dieses Gerät?")} onChange={(change) => void edit.setDevice(change)} />
        <PhoneNoticesSwitch device={device} onChange={(change) => void edit.setDevice(change)} />
      </SettingsGroupCard>
      <SettingsGroupCard {...card("layout")} title={t("Layout")} value={layoutValue({ ...all, profile })} icon={LayoutTemplate}>
        <LayoutGroup {...all} stage={stage ?? { page: 0, side: device.preferredOrientation ?? usualSide(device.form), showPage: () => undefined }} />
      </SettingsGroupCard>
      <SettingsGroupCard {...card("device")} title={t("Gerät")} value={manageValue(all)} icon={device.form === "tablet" ? Tablet : Smartphone}>
        <ManageGroup {...all} paused={paused} />
      </SettingsGroupCard>
    </div>
  </section>;
}
