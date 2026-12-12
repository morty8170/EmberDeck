// Home Assistant entities between interface and host: the live data carries only the entities widgets show (plus every
// calendar); App reports them ("ha.watch") and the pickers ask for the full list ("ha.controls").
import { useEffect, useState } from "react";
import { call, nativeAvailable } from "./bridge";
import { useSnapshot } from "./DeckContext";
import type { HaControl } from "./haControls";
import { haEntitiesInUse } from "./hostInterest";
import type { Profile } from "./types";

/** Tells the host which entities widgets show, again after every change of them and after a reload of the page. */
export function useHaWatch(profile: Profile) {
  const key = haEntitiesInUse(profile).join("\n");
  useEffect(() => {
    if (!nativeAvailable()) return;
    // Refused: the host keeps the entities it was told before and logs the failed command itself.
    void call("ha.watch", { entities: key ? key.split("\n") : [] }).catch(() => undefined);
  }, [key]);
}

/** Every controllable entity for the pickers (the live data carries only those widgets show), read again when the
 * connection state changes. Without an answer (preview, showcase) the live list stands in. */
export function useHaCatalog(): HaControl[] {
  const status = useSnapshot((s) => s.haStatus);
  const live = useSnapshot((s) => s.haControls);
  const [catalog, setCatalog] = useState<HaControl[] | null>(null);
  useEffect(() => {
    if (!nativeAvailable()) return;
    let current = true;
    // No answer: the pickers keep the live list (see above); the host logs a failed command itself.
    void call<unknown>("ha.controls").then((list) => { if (current) setCatalog(Array.isArray(list) ? list as HaControl[] : null); }).catch(() => undefined);
    return () => { current = false; };
  }, [status]);
  return catalog ?? live ?? [];
}
