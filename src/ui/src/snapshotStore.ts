// Live data from the host (sensors, media, Discord …) outside React state: components read only the part they show
// (useSnapshot in DeckContext.tsx), so a 2-second update that changes the clock time or one sensor renders only the
// components whose part changed instead of the whole interface (until 0.25 every update rendered every widget and
// every open dialog). Testable without React.
import type { Snapshot } from "./types";

export interface SnapshotStore {
  get(): Snapshot;
  set(next: Snapshot): void;
  subscribe(listener: () => void): () => void;
}

/** A listener that throws must not keep the others from the new data; its error is reported on its own (by default
 * thrown again outside the loop, where the window's error handler logs it). */
const rethrowLater = (error: unknown) => { setTimeout(() => { throw error; }); };

export function createSnapshotStore(initial: Snapshot, onError: (error: unknown) => void = rethrowLater): SnapshotStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(next) {
      if (next === current) return;
      current = next;
      for (const listener of [...listeners]) {
        try { listener(); } catch (error) { onError(error); }
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Partial update ("patch", right after media or Discord changes): the given keys replace the old ones. */
export function applyPatch(snapshot: Snapshot, patch: Partial<Snapshot>): Snapshot {
  return { ...snapshot, ...patch };
}

/** Regular 2-second update with only the changed keys; null removes a key (e.g. no game running any more). Keys that
 * are not in the update keep their old value (and object), which is what lets a component skip the update. */
export function applyDelta(snapshot: Snapshot, delta: Record<string, unknown>): Snapshot {
  const next: Record<string, unknown> = { ...snapshot };
  for (const [key, value] of Object.entries(delta)) {
    // The lists every view reads stay lists (empty) instead of disappearing.
    if (value === null) { if (key === "sensors" || key === "monitors") next[key] = []; else delete next[key]; }
    else next[key] = value;
  }
  return next as unknown as Snapshot;
}

/** Same keys with the same values (Object.is): for selections that build a new object or list on every update. */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a) as (keyof T)[];
  const kb = Object.keys(b) as (keyof T)[];
  if (ka.length !== kb.length) return false;
  return ka.every((key) => Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key]));
}

/** The given top-level keys only; equal (shallowEqual) as long as none of them changed. */
export function pickKeys<K extends keyof Snapshot>(snapshot: Snapshot, keys: readonly K[]): Pick<Snapshot, K> {
  const out = {} as Pick<Snapshot, K>;
  for (const key of keys) out[key] = snapshot[key];
  return out;
}

/**
 * A selection that keeps its previous value while the selector's result is equal: what useSnapshot hands to
 * useSyncExternalStore, so a component re-renders only when its part of the snapshot changed. `previous` is the value
 * the component rendered last (kept across new selector functions, which inline selectors create on every render).
 */
export function memoSelection<T>(
  get: () => Snapshot,
  selector: (snapshot: Snapshot) => T,
  isEqual: (a: T, b: T) => boolean,
  previous?: { value: T },
): () => T {
  let memo: { snapshot: Snapshot; value: T } | null = null;
  return () => {
    const snapshot = get();
    if (memo && Object.is(memo.snapshot, snapshot)) return memo.value;
    const next = selector(snapshot);
    const last = memo ?? previous;
    const value = last && isEqual(last.value, next) ? last.value : next;
    memo = { snapshot, value };
    return value;
  };
}
