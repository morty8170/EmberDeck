// The person said yes to the host's question before a start, on the PC or on a phone or tablet: the panel, which owns the profile,
// takes its marks away and, with "Nicht mehr fragen" ticked, turns off the switch of the shortcut or button that asked.
import { useEffect, useEffectEvent } from "react";
import { buttonsOf } from "../actions/actionsOf";
import { subscribe } from "../bridge";
import type { Events } from "../commands";
import { useDeckActions } from "../DeckContext";
import { notOnPhone } from "../notOnPhone";
import { hostRole } from "../transport";

/** Seldom needed, so it comes with the first yes. */
const agreeing = notOnPhone("shell/agreeing.ts", () => import("./agreeing"));

export function useAgreedSteps() {
  const { update } = useDeckActions();
  // No undo step, and gone from every one kept: undoing something else never brings the question back.
  const onYes = useEffectEvent((yes: Events["agreed"], { agree }: Awaited<ReturnType<typeof agreeing>>) => update((profile) => agree({ shortcuts: profile.shortcuts, buttons: buttonsOf(profile) }, yes), { history: false }));
  // Should the part not load, the marks stay and the host asks once more: never the other way round.
  useEffect(() => hostRole() === "panel" ? subscribe("agreed", (yes) => { if (yes) void agreeing().then((rules) => onYes(yes, rules)).catch(() => undefined); }) : undefined, []);
}
