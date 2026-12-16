// Setup step "Was darf das Gerät?": the rights a phone or tablet gets when it is paired (the PC's device defaults, host:
// RemoteController.Defaults.cs "remote.defaults", remote.json "deviceDefaults"). Prefilled from what the PC has – on a new
// installation that is the choice of the installer's rights page, else everything allowed – and saved with "Weiter" when
// something changed. The same rows as the installer and the device centre, in the order of the rights model. Every right
// of its own needs "Bedienen"; "Alle Datenbereiche" is its own choice. A device paired earlier keeps its rights (they
// are changed per device in the device centre). A refusal (a toast says why) keeps the setup on this step; a PC that
// cannot be read is said so and the setup goes on without saving.
import "../locales/en-setup-rights";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { DeviceDefaults } from "../commands";
import { useDeckActions } from "../DeckContext";
import { Toggle } from "../dialogs";
import { t } from "../i18n";
import { rightDetails, rightLabels } from "../remote/grants";
import { defaultScopes, scopeNames } from "../remote/scopes";

type Grant = "haScripts" | "pcActions" | "pcControl" | "discordControl" | "agentApprovals";
/** Title and detail of each right of its own, in the order of the rights model, with the words of the pairing dialog and
 * the device centre (grants.ts; the installer's page has the same rows); the tier "Programme und Shortcuts starten" sits
 * between the first and the rest. */
const grantRows: [Grant, string, string][] = (["haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals"] as const)
  .map((grant) => [grant, rightLabels[grant], rightDetails[grant]]);

const isRights = (value: unknown): value is DeviceDefaults => {
  const v = value as Partial<DeviceDefaults> | null | undefined;
  return !!v && (v.tier === "view" || v.tier === "control" || v.tier === "launch") && Array.isArray(v.scopes);
};
const sameRights = (a: DeviceDefaults, b: DeviceDefaults) =>
  a.tier === b.tier && a.haScripts === b.haScripts && a.pcActions === b.pcActions && a.pcControl === b.pcControl
  && a.discordControl === b.discordControl && a.agentApprovals === b.agentApprovals
  && a.scopes.length === b.scopes.length && a.scopes.every((scope) => b.scopes.includes(scope));

export function RightsStep({ beforeNext }: { beforeNext: RefObject<(() => Promise<void | false>) | null> }) {
  const { run } = useDeckActions();
  // `loaded`: what the PC has (the baseline of "changed"); `rights`: what is shown; `failed`: the PC could not be read.
  const [rights, setRights] = useState<DeviceDefaults | null>(null);
  const loaded = useRef<DeviceDefaults | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    void run("remote.defaults", {}).then((result) => {
      if (!active) return;
      // Anything that is not a set of rights (no answer, a host that does not know the command) counts as unreadable.
      if (isRights(result)) { loaded.current = result; setRights(result); } else setFailed(true);
    });
    return () => { active = false; };
    // Read once when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    beforeNext.current = async () => {
      if (!rights || !loaded.current || sameRights(rights, loaded.current)) return;
      const saved = await run("remote.defaults", { set: rights });
      if (!saved) return false;
      loaded.current = saved;
    };
    return () => { beforeNext.current = null; };
  });
  const view = rights?.tier === "view";
  const control = !!rights && !view;
  const change = (patch: Partial<DeviceDefaults>) => setRights((now) => (now ? { ...now, ...patch } : now));
  const allAreas = !!rights && scopeNames.every((scope) => rights.scopes.includes(scope));
  // The areas before "Alle Datenbereiche" was switched on: switched off again, exactly those come back, also areas the PC
  // had added beyond the usual ones (review RC M-2); from all areas on opening, the usual ones.
  const areasBefore = useRef<DeviceDefaults["scopes"] | null>(null);
  const switchAllAreas = (on: boolean) => {
    if (on) areasBefore.current = rights ? [...rights.scopes] : null;
    const back = areasBefore.current;
    if (!on) areasBefore.current = null;
    change({ scopes: on ? [...scopeNames] : back ? [...back] : [...defaultScopes] });
  };
  const off = !rights;
  return <div className="rights-step">
    <div className="rights-list" role="group" aria-label={t("Was darf das Gerät?")}>
      <Toggle label={t(rightLabels.control)} detail={t(rightDetails.control)} disabled={off}
        checked={control} onChange={(on) => change(on
          ? { tier: rights?.tier === "launch" ? "launch" : "control" }
          : { tier: "view", haScripts: false, pcActions: false, pcControl: false, discordControl: false, agentApprovals: false })} />
      {grantRows.slice(0, 1).map(([grant, label, detail]) =>
        <Toggle key={grant} label={t(label)} detail={t(detail)} disabled={off || view} checked={!!rights && !view && rights[grant]} onChange={(on) => change({ [grant]: on })} />)}
      <Toggle label={t(rightLabels.launch)} detail={t(rightDetails.launch)} disabled={off || view}
        checked={rights?.tier === "launch"} onChange={(on) => change({ tier: on ? "launch" : "control" })} />
      {grantRows.slice(1).map(([grant, label, detail]) =>
        <Toggle key={grant} label={t(label)} detail={t(detail)} disabled={off || view} checked={!!rights && !view && rights[grant]} onChange={(on) => change({ [grant]: on })} />)}
      <Toggle label={t("Alle Datenbereiche")} detail={t("System, Medien, Wetter, Spiele, Smart Home, KI-Agenten, Kalender, Notizen, Fotos, Mitteilungen, Discord-Sprachkanal, Steam-Freunde, Fenster")}
        disabled={off} checked={allAreas} onChange={switchAllAreas} />
    </div>
    {/* The step sets the defaults for new devices: the notes name where those are changed later (RemoteSettings.tsx
        DefaultsSection), not the rights of one paired device (review RC M-2). */}
    {failed && <p className="setup-note" role="status">{t("Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“ ein.")}</p>}
    {view && <p className="setup-note" role="note">{t("Ohne „Bedienen“ kann ein neues Gerät das Dashboard nur ansehen.")}</p>}
    {/* The pairing dialog's Wi-Fi sentence (RemotePairPrompt.cs, the installer's rights page): everything may be preselected. */}
    <p className="setup-note">{t("Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.")}</p>
    <p className="setup-note">{t("Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.")}</p>
  </div>;
}
