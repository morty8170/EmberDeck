// The own Discord microphone flipped from a device with direct controls (DiscordDirect.tsx sets it at once). VoiceGrid
// (Discord.tsx) and every switch over the own avatar (the card, the "+N" sheet) read it, so the badge, the accessible
// name and aria-pressed change with the tap and not only when the PC's state arrives – all from one source. A flip
// remembers the pushed state it was made from (its basis): it shows while the pushed state is still that one, and is
// spent as soon as the pushed state changes (the PC confirmed or someone switched at the PC). Mounting or unmounting a
// switch never resets it. A tiny store of its own: the direct part loads lazily, VoiceGrid is on the panel too (where
// nothing ever sets it).
import { useSyncExternalStore } from "react";

export interface SelfMuteFlip { value: boolean; basis: boolean }

let flip: SelfMuteFlip | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => flip;

/** A new flip (muted/on, made from the pushed state `basis`), or null: show the pushed state (refused, or spent). */
export function setSelfMuteFlip(next: SelfMuteFlip | null) {
  if (flip === next || (flip && next && flip.value === next.value && flip.basis === next.basis)) return;
  flip = next;
  for (const listener of listeners) listener();
}
export const useSelfMuteFlip = (): SelfMuteFlip | null => useSyncExternalStore(subscribe, read, read);

/** What the own microphone shows: the flip while the pushed state is still its basis, else the pushed state. */
export const shownSelfMute = (current: SelfMuteFlip | null, pushed: boolean): boolean =>
  current && current.basis === pushed ? current.value : pushed;
