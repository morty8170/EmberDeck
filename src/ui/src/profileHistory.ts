// Undo history of the profile (DeckContext): since 0.26 it holds only the steps of the layout editor. Automatic changes
// and settings are no undo steps: until 0.25 Ctrl+Z in the editor could take back a change the app had made by itself
// (which it then made again), and up to 31 whole profiles stayed in memory all the time. Another whole profile (one
// switched to, a restored backup, an import) is none either: Ctrl+Z would put the profile from before into the one in use.
import type { History } from "./profile";

/** A change that is no undo step: applied to the shown profile and to every kept step, so Undo never takes it back.
 * `check` validates a changed copy; a step the change does not fit stays as it was. */
export function applyQuietly<T>(state: History<T>, present: T, change: (value: T) => void, check: (value: T) => T): History<T> {
  if (JSON.stringify(state.present) === JSON.stringify(present)) return state;
  const apply = (value: T) => {
    try { const copy = structuredClone(value); change(copy); return check(copy); } catch { return value; }
  };
  return { ...state, past: state.past.map(apply), present, future: state.future.map(apply) };
}

/** Starts the history over (entering and leaving the layout editor): only the shown profile is kept. */
export function startOver<T>(state: History<T>): History<T> {
  return state.past.length || state.future.length ? { ...state, past: [], future: [] } : state;
}

/** Another whole profile takes the place of this one, also one that says exactly the same: the steps so far belong to the
 * one before. */
export const takeOver = <T>(state: History<T>, value: T): History<T> => ({ past: [], present: value, future: [], taken: (state.taken ?? 0) + 1 });
