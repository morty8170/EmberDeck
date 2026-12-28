// How many steps of the app's one undo history belong to the editor that is open: it may be opened from the layout editor,
// and must never take back what was arranged there. Read from two states of the history, one right after the other.

/** The history as far as it is needed here (profile.ts; a typical phone in "Handy & Tablet" keeps one of its own). */
export interface Kept { past: readonly unknown[]; present: unknown; future: readonly unknown[]; taken?: number }
/** Steps that can go back, and steps taken back here that can come again. */
export interface OwnSteps { back: number; forth: number }

export function ownSteps(before: Kept, now: Kept, own: OwnSteps): OwnSteps {
  if (before === now) return own;
  const { past, future } = now, more = past.length - before.past.length;
  // Another profile, or the history started over: nothing in it is from here.
  if (now.taken !== before.taken || (!past.length && !future.length && before.past.length + before.future.length)) return { back: 0, forth: 0 };
  if (future.length > before.future.length) return { back: Math.max(0, own.back + more), forth: own.forth - more };
  // In a full history a new step pushes the oldest one out: as long as before, but the state from before is its last one.
  const added = more || (past.at(-1) === before.present ? 1 : 0);
  if (!added) return own;
  // Brought again: the state shown now is the one that waited there.
  const again = future.length < before.future.length && before.future[added - 1] === now.present && future.length === before.future.length - added;
  return { back: Math.min(past.length, own.back + added), forth: again ? Math.max(0, own.forth - added) : 0 };
}
