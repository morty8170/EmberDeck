// One-time hints for direct controls (lane L9a, rule 5; fix round 1): "Tippe auf dich, um dein Mikrofon
// stummzuschalten." – the first time a direct control is there, then never again on this device. A hint never covers the
// content or the controls it explains: there is no overlay. The widget asks useOnceHint(id) whether it is due and puts
// the in-flow HintChip into a slot it already has – normally its head line's subline or count, which the chip replaces
// while it is shown. The chip itself is the way to close it (a button, at least 44 px high through the head line, its
// visible words and the full sentence as its name, the sentence as its tooltip; the visible text may end with "…").
//
// - Only on a phone or tablet (role "remote"). Never on the PC's panel (its controls are the normal ones) and never in
//   the device centre's preview (a picture of the device; it may not write the panel's storage, localWrites.ts).
// - Remembered per hint id in this device's local storage (`emberdeck.remote.hint.<id>`, its own origin; the cable and
//   the Wi-Fi address are two origins, so a hint may show once per way). It goes when the chip is tapped or when the
//   widget calls dismissHint(id) after the gesture was used. Storage that is missing or throws (private mode) never
//   breaks it: then it is closed for this visit only.
//
// API
//   const hint = useOnceHint("discord-self", direct && allowed);     // { visible, dismiss }
//   {hint.visible ? <HintChip text={hintText} onDismiss={hint.dismiss} /> : <span className="count">8</span>}
//   dismissHint(id)    the gesture was used: never show it again (also hides a shown chip)
//   hintSeen(id)       whether it was closed or used on this device
//   hintKey(id)        its storage key
import { useCallback, useSyncExternalStore, type SyntheticEvent } from "react";
import { Info } from "lucide-react";
import { hostRole } from "../../transport";
import "./hintChip.css";

export const hintKey = (id: string) => `emberdeck.remote.hint.${id}`;

/** Hints closed in this visit (also when storage failed), and who wants to know. */
const closed = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getVersion = () => version;

export function hintSeen(id: string): boolean {
  if (closed.has(id)) return true;
  try { return localStorage.getItem(hintKey(id)) === "1"; } catch { return false; }
}

export function dismissHint(id: string): void {
  if (hostRole() !== "remote") return;
  closed.add(id);
  try { localStorage.setItem(hintKey(id), "1"); } catch { /* storage unavailable: closed for this visit */ }
  version++;
  for (const listener of listeners) listener();
}

/** Tests only: forgets the hints closed in this visit (storage stays as the test left it). */
export function forgetHintsForTests() { closed.clear(); version++; }

/** Whether the hint `id` is due here: on a phone or tablet, while `enabled` (the widget shows the direct control and
 * may use it), until it was closed or used on this device. */
export function useOnceHint(id: string, enabled = true): { visible: boolean; dismiss: () => void } {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const dismiss = useCallback(() => dismissHint(id), [id]);
  return { visible: enabled && hostRole() === "remote" && !hintSeen(id), dismiss };
}

/** The hint in the widget's own slot: a button that closes it, named by its short words and the whole sentence (the
 * visible text must be part of the name, or voice control does not find it). It is its own control
 * also inside a gesture surface (a title line that is a tap or long-press surface): its press, hold and tap end at the
 * chip and never tap or hold the surface around it. */
export function HintChip({ text, short = text, onDismiss }: { text: string; short?: string; onDismiss: () => void }) {
  const own = (event: SyntheticEvent) => event.stopPropagation();
  return <button type="button" className="hint-chip" aria-label={text.includes(short) ? text : `${short}. ${text}`} title={text}
    onClick={(event) => { event.stopPropagation(); onDismiss(); }} onPointerDown={own}
    onContextMenu={(event) => { event.stopPropagation(); event.preventDefault(); }}>
    <span className="hint-chip-pill"><Info size={14} aria-hidden="true" /><span className="hint-chip-text">{short}</span></span>
  </button>;
}
