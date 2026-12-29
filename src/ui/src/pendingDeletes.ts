// Deleting a single notification can be taken back while its message shows (DESIGN_SYSTEM.md, "Bestätigungen"): it
// disappears at once, and the host deletes it only when that time is up without "Undo". If EmberDeck ends before,
// the notification simply stays. The banner's swipe can use the same; captures do (capture/CaptureParts.tsx).
import { useSyncExternalStore } from "react";
import { toastDuration } from "./toastQueue";

/** As long as a message with a button stays (toastQueue.ts). */
export const undoWindowMs = toastDuration({ label: "", run: () => undefined });

const pending = new Map<string, number>();
/** Deleted on the host already; hidden until the host's list no longer has them (and for the rest of the session). */
const done = new Set<string>();
const listeners = new Set<() => void>();
let hidden: ReadonlySet<string> = new Set();
const emit = () => { hidden = new Set([...pending.keys(), ...done]); listeners.forEach((listener) => listener()); };

/** Hides `id` now and runs `commit` after `ms`, unless the returned undo runs first. */
export function deleteLater(id: string, commit: () => void, ms = undoWindowMs): () => void {
  window.clearTimeout(pending.get(id));
  pending.set(id, window.setTimeout(() => { pending.delete(id); done.add(id); emit(); commit(); }, ms));
  emit();
  return () => {
    if (!pending.has(id)) return;
    window.clearTimeout(pending.get(id));
    pending.delete(id);
    emit();
  };
}

/** The host could not delete it after all: it shows again. */
export function bringBack(id: string) { if (done.delete(id)) emit(); }

/** Ids to leave out of lists right now. */
export function useHiddenDeletes(): ReadonlySet<string> {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => hidden);
}
