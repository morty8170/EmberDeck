// How files on their way stand, in one line for the page's menu, which is there before the part that sends them (SendPart.tsx).
import { useSyncExternalStore } from "react";

let line: string | null = null;
const listeners = new Set<() => void>();
export function setSendLine(next: string | null) {
  if (next === line) return;
  line = next;
  for (const listener of [...listeners]) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Null: nothing is on its way, and nothing that the person has not seen. */
export const useSendLine = () => useSyncExternalStore(subscribe, () => line);
