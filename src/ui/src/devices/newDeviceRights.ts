// What a phone or tablet paired now may see and do ("remote.defaults", the rights for new devices): the typical device that
// stands in while none is paired shows exactly that. Until the PC has said it, and when it cannot, everything – the first
// thing a new user sees is a phone that works, not one full of locks.
import { useEffect, useState } from "react";
import type { DeviceDefaults } from "../commands";
import { useDeckActions } from "../DeckContext";
import type { PreviewRights, PreviewScope } from "../preview/previewHost";
import { scopeNames } from "../remote/scopes";

/** What a device may see (its data areas) and do. */
export interface DeviceGrants { scopes: readonly PreviewScope[]; rights: PreviewRights }
export const everythingGranted: DeviceGrants = {
  scopes: scopeNames,
  rights: { name: "", tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true },
};

/** An answer of "remote.defaults" that is a set of rights (a host that does not know the command answers something else). */
export const isRights = (value: unknown): value is DeviceDefaults => {
  const v = value as Partial<DeviceDefaults> | null | undefined;
  return !!v && (v.tier === "view" || v.tier === "control" || v.tier === "launch") && Array.isArray(v.scopes);
};

/** Read while they are `needed`, and again with every new `status` (the host sends one after a change of the defaults). */
export function useNewDeviceRights(needed: boolean, status: unknown): DeviceGrants {
  const { run } = useDeckActions();
  const [grants, setGrants] = useState(everythingGranted);
  useEffect(() => {
    if (!needed) return;
    let live = true;
    void run("remote.defaults", {}, { quiet: true }).then((answer) => {
      if (!live) return;
      const next = isRights(answer) ? { scopes: answer.scopes, rights: { ...answer, name: "" } } : everythingGranted;
      // The same rights stay the same object: nothing is drawn again for them.
      setGrants((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    });
    return () => { live = false; };
  }, [needed, status, run]);
  return grants;
}
