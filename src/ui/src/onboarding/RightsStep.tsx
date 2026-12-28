// Setup step "Was darf das Gerät?": the rights a phone or tablet gets when it is paired (the PC's device defaults, host:
// RemoteController.Defaults.cs "remote.defaults", remote.json "deviceDefaults"). Prefilled from what the PC has – on a new
// installation that is the choice of the installer's rights page, else everything allowed – and saved with "Weiter" when
// something changed. The same simple choice as in a device's settings (devices/RightsPart.tsx), with a picture of what it
// means. A device paired earlier keeps its rights (they are changed per device in "Handy & Tablet"). A refusal (a toast
// says why) keeps the setup on this step; a PC that cannot be read is said so and the setup goes on without saving.
import "../locales/en-setup-rights";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { DeviceDefaults } from "../commands";
import { useDeckActions } from "../DeckContext";
import { isRights } from "../devices/newDeviceRights";
import { RightsChoice, rightsLevel } from "../devices/RightsPart";
import { t } from "../i18n";
import type { SetupDeviceKind } from "../types";
import { RightsArt } from "./SetupArt";

const sameRights = (a: DeviceDefaults, b: DeviceDefaults) =>
  a.tier === b.tier && a.haScripts === b.haScripts && a.pcActions === b.pcActions && a.pcControl === b.pcControl
  && a.discordControl === b.discordControl && a.agentApprovals === b.agentApprovals && a.files === b.files
  && a.scopes.length === b.scopes.length && a.scopes.every((scope) => b.scopes.includes(scope));

export function RightsStep({ kind, beforeNext }: {
  /** The device chosen before: the picture shows it. */
  kind: SetupDeviceKind | undefined;
  beforeNext: RefObject<(() => Promise<void | false>) | null>;
}) {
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
  // The step sets the defaults for new devices: the note names where those are changed later (RemoteSettings.tsx
  // DefaultsSection), not the rights of one paired device (review RC M-2).
  return <div className="setup-step rights-step"><div className="step-split">
    <div className="step-main">
      {rights && <RightsChoice rights={rights} label={t("Was darf ein neues Gerät?")} onChange={(change) => setRights((now) => (now ? { ...now, ...change } : now))} />}
      {failed
        ? <p className="setup-note" role="status">{t("Die Rechte konnten nicht gelesen werden. Das Setup geht ohne Änderung weiter; später stellst du sie unter Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“ ein.")}</p>
        : <p className="setup-note">{t("Du kannst das später ändern (Einstellungen → Handy & Tablet → „Standardrechte für neue Geräte“). Schon gekoppelte Geräte behalten ihre Rechte.")}</p>}
    </div>
    {rights && <RightsArt level={rightsLevel(rights)} kind={kind} />}
  </div></div>;
}
