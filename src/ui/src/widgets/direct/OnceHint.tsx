// A one-time hint for a direct control (lane L9a, rule 5): "Tippe auf dich, um dein Mikrofon stummzuschalten." – calm,
// at the bottom of the widget's card, the first time the control is there, then never again on this device.
//
// - Only on a phone or tablet (role "remote"). Never on the PC's panel (its controls are the normal ones) and never in
//   the device centre's preview (a picture of the device; it may not write the panel's storage, localWrites.ts).
// - Remembered per hint id in this device's local storage (`emberdeck.remote.hint.<id>`, its own origin; the cable and
//   the Wi-Fi address are two origins, so a hint may show once per way). It goes when its close button is tapped
//   („Hinweis schließen“, 44 px) or when the widget calls dismissHint(id) after the gesture was used. Storage that is
//   missing or throws (private mode) never breaks it: then it is closed for this visit only.
// - It lies over the card (position absolute) and moves nothing; taps go through it to the content, only its close
//   button takes them. Fades in only without "reduce motion".
//
// API
//   <OnceHint id="discord-self" text={…} anchor?={ref} />   anchor: an element inside the card; the hint is drawn into
//                                                           the card (.grid-stack-item-content), else where it stands
//   dismissHint(id)    the gesture was used: never show it again (also hides a shown one)
//   hintSeen(id)       whether it was closed or used on this device
//   hintKey(id)        its storage key
import { useLayoutEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { t } from "../../i18n";
import { hostRole } from "../../transport";
import "./onceHint.css";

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

export function OnceHint({ id, text, anchor }: { id: string; text: string; anchor?: RefObject<HTMLElement | null> }) {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  const [card, setCard] = useState<HTMLElement | null>(null);
  const device = hostRole() === "remote";
  useLayoutEffect(() => {
    if (!anchor) return;
    setCard(anchor.current?.closest<HTMLElement>(".grid-stack-item-content") ?? null);
  }, [anchor]);
  if (!device || hintSeen(id)) return null;
  const hint = <div className="once-hint" role="note">
    <span className="once-hint-text">{text}</span>
    <button type="button" className="once-hint-close" aria-label={t("Hinweis schließen")} onClick={() => dismissHint(id)}><X size={16} aria-hidden="true" /></button>
  </div>;
  if (anchor) return card ? createPortal(hint, card) : null;
  return hint;
}
