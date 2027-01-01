// The way to one conversation of the KI-Center from anywhere on the PC (a card, a task on the Development page). The wish
// waits for the window, so it also reaches one that is only just opening. Nothing here loads the KI-Center itself.
import { useEffectEvent, useLayoutEffect } from "react";
import type { AgentName } from "../agentStatus";

export interface CenterPlace {
  agent: AgentName;
  /** The conversation. Without one: what waits or runs of this agent, else a new task. */
  session?: string;
  /** A new task in any case. */
  fresh?: boolean;
  /** A new task that begins with this sentence, ready to be changed. */
  text?: string;
}
const wishEvent = "emberdeck:ki-center-place";
let waiting: CenterPlace | null = null;

/** Whoever opens the window next (or has it open) comes to this place. */
export function wishCenterAt(place: CenterPlace) {
  waiting = place;
  window.dispatchEvent(new Event(wishEvent));
}
/** The wish the window opens with; it stays until `dropCenterWish`, so a window that is drawn twice finds it twice. */
export const centerWish = () => waiting;
export const dropCenterWish = () => { waiting = null; };
/** For the open window: every later wish. */
export function useCenterWish(take: (place: CenterPlace) => void) {
  const onWish = useEffectEvent(() => { const place = waiting; dropCenterWish(); if (place) take(place); });
  useLayoutEffect(() => {
    window.addEventListener(wishEvent, onWish);
    return () => window.removeEventListener(wishEvent, onWish);
  }, []);
}
