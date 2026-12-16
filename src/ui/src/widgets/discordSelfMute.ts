// The own Discord microphone flipped from a device with direct controls (DiscordDirect.tsx sets it at once; the pushed
// Discord state replaces it). VoiceGrid (Discord.tsx) reads it for the own avatar's badge and accessible name, so both
// change with the tap and not only when the PC's state arrives. A tiny store of its own: the direct part loads lazily,
// VoiceGrid is on the panel too (where nothing ever sets it).
import { useSyncExternalStore } from "react";

let flip: boolean | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => flip;

/** true/false: the own microphone was just switched (muted/on); null: show the pushed state. */
export function setSelfMuteFlip(value: boolean | null) {
  if (flip === value) return;
  flip = value;
  for (const listener of listeners) listener();
}
export const useSelfMuteFlip = () => useSyncExternalStore(subscribe, read, read);
