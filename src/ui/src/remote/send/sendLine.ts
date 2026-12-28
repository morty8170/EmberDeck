// How files on their way stand, in one line for the page's menu, which is there before the part that sends them (SendPart.tsx).
import { useSyncExternalStore } from "react";

let line: string | null = null, inHand = false;
const listeners = new Set<() => void>();
/** `waiting`: files that have not arrived are in this page's hands (it alone has them; loaded anew, they are gone). */
export function setSendLine(next: string | null, waiting: boolean) {
  inHand = waiting;
  if (next === line) return;
  line = next;
  for (const listener of [...listeners]) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const filesInHand = () => inHand;
/** Null: nothing is on its way, and nothing that the person has not seen. */
export const useSendLine = () => useSyncExternalStore(subscribe, () => line);
