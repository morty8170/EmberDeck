// "Was darf dieses Gerät?" as one list (Android app plan, Task 5.3): the switches of the rights model in its order, with
// the same words as the pairing dialog on the PC, the installer and the setup, plus the data areas; on top "Alles
// erlauben" and "Nur ansehen". No switch is greyed out: a right of its own switched on brings "Bedienen" with it, and
// "Bedienen" switched off is "Nur ansehen" (every right of its own off – the host stores them off then as well). Used for
// a paired device in the device centre (DevicePanel.tsx, remote.device.set) and for the rights of new devices in
// Einstellungen → Handy & Tablet (dialogs/RemoteSettings.tsx, remote.defaults).
import "./rights.css";
import { Fragment } from "react";
import type { RemoteScopeName, RemoteTierName } from "../commands";
import { Toggle } from "../dialogs/controls";
import { t } from "../i18n";
import { rightDetails, rightHints, rightLabels, rightOrder, scopeLabels, type RightKey } from "../remote/grants";
import { scopeNames } from "../remote/scopes";
import { WifiWarning } from "./UsbSection";

/** What a device may do (a paired device's entry, or the defaults for new ones). */
export interface Rights {
  tier: RemoteTierName; scopes: readonly RemoteScopeName[]; haScripts: boolean; pcActions: boolean;
  pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean;
}
/** A change of the rights (the fields of remote.device.set and of DeviceDefaults). */
export interface RightsChange {
  tier?: RemoteTierName; scopes?: RemoteScopeName[]; haScripts?: boolean; pcActions?: boolean; pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean;
}

type Grant = "haScripts" | "pcActions" | "pcControl" | "discordControl" | "agentApprovals";
const grants: readonly Grant[] = ["haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals"];

/** "Nur ansehen": the tier and every right of its own off; what the device may see stays. */
export const viewOnly: RightsChange = { tier: "view", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false };
/** "Alles erlauben": every right and every data area. */
export const allowAll: RightsChange = { tier: "launch", scopes: [...scopeNames], haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true };

/** Whether a switch is on: "Bedienen" from that tier on, "Programme und Shortcuts starten" for its tier, a right of its
 * own only from "Bedienen" on. */
export function rightOn(rights: Rights, key: RightKey): boolean {
  if (key === "control") return rights.tier !== "view";
  if (key === "launch") return rights.tier === "launch";
  return rights.tier !== "view" && rights[key] === true;
}

/** The change one switch makes. "Bedienen" off is "Nur ansehen"; "Programme und Shortcuts starten" off goes back to
 * "Bedienen"; a right of its own on brings "Bedienen" with it. */
export function switchRight(rights: Rights, key: RightKey, on: boolean): RightsChange {
  if (key === "control") return on ? (rights.tier === "view" ? { tier: "control" } : {}) : viewOnly;
  if (key === "launch") return on ? { tier: "launch" } : rights.tier === "launch" ? { tier: "control" } : {};
  return on ? { [key]: true, ...(rights.tier === "view" ? { tier: "control" as const } : {}) } : { [key]: false };
}

/** Every right and every data area. */
export const allowsAll = (rights: Rights) => rightOrder.every((key) => rightOn(rights, key)) && scopeNames.every((scope) => rights.scopes.includes(scope));

/** One word for the device's rights (the device centre's head line, the settings' device list). */
export const rightsSummary = (rights: Rights) =>
  rights.tier === "view" ? t("Nur ansehen") : allowsAll(rights) ? t("Alles erlaubt") : t("Teilweise erlaubt");

/** A right that acts on the PC is on: the note that Wi-Fi is unencrypted goes with it (threat model T31). */
const actsOnPc = (rights: Rights) => rightOn(rights, "launch") || grants.some((grant) => grant !== "haScripts" && rightOn(rights, grant));

/** The switches with "Alles erlauben" and "Nur ansehen" on top. `title`: the list's heading and group name. */
export function RightsList({ rights, title, onChange }: { rights: Rights; title: string; onChange: (change: RightsChange) => void }) {
  return <div className="rights-list" role="group" aria-label={title}>
    <h4 className="rights-title">{title}</h4>
    <div className="rights-quick">
      <button className="secondary-button" onClick={() => onChange(allowAll)}>{t("Alles erlauben")}</button>
      <button className="secondary-button" onClick={() => onChange(viewOnly)}>{t("Nur ansehen")}</button>
    </div>
    {rightOrder.map((key) => <Fragment key={key}>
      <Toggle label={t(rightLabels[key])} detail={t(rightDetails[key])} checked={rightOn(rights, key)} onChange={(on) => onChange(switchRight(rights, key, on))} />
      {rightHints[key] && <p className="rights-hint">{t(rightHints[key]!)}</p>}
    </Fragment>)}
    {actsOnPc(rights) && <WifiWarning />}
  </div>;
}

/** The data areas: what is off never leaves the PC. `notes`: a line under an area. */
export function ScopesList({ scopes, notes = {}, onChange }: {
  scopes: readonly RemoteScopeName[]; notes?: Partial<Record<RemoteScopeName, string>>; onChange: (scopes: RemoteScopeName[]) => void;
}) {
  return <div className="rights-scopes" role="group" aria-label={t("Datenbereiche")}>
    {scopeNames.map((scope) => <Toggle key={scope} label={t(scopeLabels[scope])} checked={scopes.includes(scope)} detail={notes[scope] ? t(notes[scope]!) : undefined}
      onChange={(on) => onChange(scopeNames.filter((s) => (s === scope ? on : scopes.includes(s))))} />)}
  </div>;
}
