// "Was darf dieses Gerät?" (Android app plan, Task 5.3): first one simple choice – "Alles erlauben", "Nur ansehen" or
// "Selbst wählen" (RightsChoice) –, and under the third one the switches of the rights model in its order, with the same
// words as the pairing dialog on the PC, the installer and the setup, plus the data areas. No switch is greyed out: a right
// of its own switched on brings "Bedienen" with it, and "Bedienen" switched off is "Nur ansehen" (every right of its own
// off – the host stores them off then as well). Used for a paired device (studio/settings/DeviceSettings.tsx,
// remote.device.set), for the rights of new devices in Einstellungen → Handy & Tablet (dialogs/RemoteSettings.tsx,
// remote.defaults) and in the setup (onboarding/RightsStep.tsx).
import "./rights.css";
import "../locales/en-devices35";
import { Fragment, useState } from "react";
import type { RemoteScopeName, RemoteTierName } from "../commands";
import { ChoiceList, Toggle } from "../dialogs/controls";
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
const viewOnly: RightsChange = { tier: "view", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false };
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
function switchRight(rights: Rights, key: RightKey, on: boolean): RightsChange {
  if (key === "control") return on ? (rights.tier === "view" ? { tier: "control" } : {}) : viewOnly;
  if (key === "launch") return on ? { tier: "launch" } : rights.tier === "launch" ? { tier: "control" } : {};
  return on ? { [key]: true, ...(rights.tier === "view" ? { tier: "control" as const } : {}) } : { [key]: false };
}

/** Every right and every data area. */
const allowsAll = (rights: Rights) => rightOrder.every((key) => rightOn(rights, key)) && scopeNames.every((scope) => rights.scopes.includes(scope));

/** The answer of the simple choice these rights are. */
export type RightsLevel = "all" | "view" | "own";
export const rightsLevel = (rights: Rights): RightsLevel => (rights.tier === "view" ? "view" : allowsAll(rights) ? "all" : "own");

/** One word for the device's rights (its group "Rechte", the settings' device list, after pairing). */
export const rightsSummary = (rights: Rights) => ({ view: t("Nur ansehen"), all: t("Alles erlaubt"), own: t("Teilweise erlaubt") })[rightsLevel(rights)];

/** A right that acts on the PC is on: the note that Wi-Fi is unencrypted goes with it (threat model T31). */
const actsOnPc = (rights: Rights) => rightOn(rights, "launch") || grants.some((grant) => grant !== "haScripts" && rightOn(rights, grant));

/** The switches of the rights model, each with what it covers. */
function RightSwitches({ rights, onChange }: { rights: Rights; onChange: (change: RightsChange) => void }) {
  return <>{rightOrder.map((key) => <Fragment key={key}>
    <Toggle label={t(rightLabels[key])} detail={t(rightDetails[key])} checked={rightOn(rights, key)} onChange={(on) => onChange(switchRight(rights, key, on))} />
    {rightHints[key] && <p className="rights-hint">{t(rightHints[key]!)}</p>}
  </Fragment>)}</>;
}

/** One simple answer first; "Selbst wählen" opens what a device may do and what it may show. With "Nur ansehen" the data
 * areas stay one tap away, since a device can also be kept from showing something. `label`: the question. */
export function RightsChoice({ rights, label, onChange }: { rights: Rights; label: string; onChange: (change: RightsChange) => void }) {
  // "Selbst wählen" stays open while its switches pass through "everything" or "only looking".
  const [own, setOwn] = useState(() => rightsLevel(rights) === "own");
  const level = own ? "own" : rightsLevel(rights);
  const choose = (next: RightsLevel) => {
    setOwn(next === "own");
    if (next !== "own" && next !== rightsLevel(rights)) onChange(next === "all" ? allowAll : viewOnly);
  };
  const shown = scopeNames.filter((scope) => rights.scopes.includes(scope)).length;
  const areas = <>
    <p className="muted">{t("Was ausgeschaltet ist, verlässt den PC nicht. Das Gerät zeigt dort eine ruhige Fläche.")}</p>
    <ScopesList scopes={rights.scopes} onChange={(scopes) => onChange({ scopes })} />
  </>;
  return <div className="rights-choice">
    <ChoiceList<RightsLevel> careful label={label} value={level} onChange={choose} options={[
      { value: "all", label: t("Alles erlauben"), detail: t("Steuert den PC und zeigt alle Daten.") },
      { value: "view", label: t("Nur ansehen"), detail: t("Zeigt dein Dashboard, ändert aber nichts.") },
      { value: "own", label: t("Selbst wählen"), detail: t("Du bestimmst jeden Punkt einzeln.") },
    ]} />
    {actsOnPc(rights) && <WifiWarning />}
    {level === "own" && <>
      <div className="rights-list" role="group" aria-label={t("Das darf es tun")}>
        <h4 className="rights-title">{t("Das darf es tun")}</h4>
        <RightSwitches rights={rights} onChange={onChange} />
      </div>
      <div className="rights-list">
        <h4 className="rights-title">{t("Das darf es zeigen")}</h4>
        {areas}
      </div>
    </>}
    {level === "view" && <details className="mode-more rights-areas">
      <summary>{shown === scopeNames.length ? t("Zeigt alle Daten") : t("Zeigt {n} von {all} Datenbereichen", { n: shown, all: scopeNames.length })}</summary>
      {areas}
    </details>}
  </div>;
}

/** The data areas: what is off never leaves the PC. */
function ScopesList({ scopes, onChange }: { scopes: readonly RemoteScopeName[]; onChange: (scopes: RemoteScopeName[]) => void }) {
  return <div className="rights-scopes" role="group" aria-label={t("Datenbereiche")}>
    {scopeNames.map((scope) => <Toggle key={scope} label={t(scopeLabels[scope])} checked={scopes.includes(scope)}
      onChange={(on) => onChange(scopeNames.filter((s) => (s === scope ? on : scopes.includes(s))))} />)}
  </div>;
}
