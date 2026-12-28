// The person said yes to the host's question before a start, on the PC or on a phone or tablet: the panel, which owns the profile,
// takes its marks away and, with "Nicht mehr fragen" ticked, the shortcut's switch.
import { useEffect, useEffectEvent } from "react";
import { actionsOf } from "../actions/actionsOf";
import { agree } from "../actions/asking";
import { subscribe } from "../bridge";
import type { Events } from "../commands";
import { useDeckActions } from "../DeckContext";
import { hostRole } from "../transport";

export function useAgreedSteps() {
  const { update } = useDeckActions();
  // No undo step, and gone from every one kept: undoing something else never brings the question back.
  const onYes = useEffectEvent((yes: Events["agreed"]) => update((profile) => agree({ shortcuts: profile.shortcuts, actions: actionsOf(profile) }, yes), { history: false }));
  useEffect(() => hostRole() === "panel" ? subscribe("agreed", (yes) => { if (yes) onYes(yes); }) : undefined, []);
}
