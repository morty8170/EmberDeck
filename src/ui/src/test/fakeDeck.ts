// Component tests (happy-dom): a stand-in for DeckContext with a profile that really changes. update applies the change
// (checked like the provider does, one undo step each), replace takes another profile over, and the subscribed components
// render again; run, toast and the other host actions are spies, so the WebView bridge is never reached. Fixtures are
// invented.
//
//   vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
//   import { fakeDeck } from "./test/fakeDeck";   // fakeDeck.reset({ profile }) in beforeEach
import { useSyncExternalStore } from "react";
import { vi } from "vitest";
import type { DeckActions, DeckStatus } from "../DeckContext";
import { commit, defaultProfile, redo, restartHistory, undo, validateProfile, type History } from "../profile";
import { tidyingOwn } from "../ownEntries";
import { applyQuietly, takeOver } from "../profileHistory";
import { createSnapshotStore, emptySnapshot } from "../snapshotStore";
import type { Profile, Shortcut, Snapshot } from "../types";
import { setHour12 } from "../calendarTime";

type Run = (method: string, args?: unknown) => Promise<unknown>;
type Toast = (text: string, action?: { label: string; run: () => void }) => void;

let history: History<Profile> = { past: [], present: defaultProfile(), future: [] };
let saving = "";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const emit = () => { for (const listener of listeners) listener(); };
const setHistory = (next: History<Profile>) => { history = next; emit(); };
let store = createSnapshotStore(emptySnapshot);
let recorder: "panel" | "device" | null = null;

const ownGone = new Map<string, Shortcut>();
function createActions() {
  const toast = vi.fn<Toast>();
  return {
    run: vi.fn<Run>(async () => undefined),
    toast,
    worked: vi.fn<(text: string) => void>(),
    // Every change is a step here, but one marked `history: false` stays none, as in DeckContext.
    update: vi.fn((made: (p: Profile) => void, options?: { history?: boolean }) => {
      const next = structuredClone(history.present), change = tidyingOwn(made, ownGone);
      change(next);
      try { const checked = validateProfile(next); setHistory(options?.history === false ? applyQuietly(history, checked, change, validateProfile) : commit(history, checked)); }
      catch (error) { toast((error as Error).message); }
    }),
    replace: vi.fn((profile: Profile) => {
      const before = history.present;
      try { setHistory(takeOver(history, validateProfile(profile))); }
      catch (error) { toast((error as Error).message); return false; }
      const since = history;
      return (always = false) => {
        if (!always && history !== since) return false;
        setHistory(takeOver(history, before));
        return true;
      };
    }),
    undo: vi.fn(() => setHistory(undo(history))),
    redo: vi.fn(() => setHistory(redo(history))),
    restartHistory: vi.fn(() => setHistory(restartHistory(history))),
    // Who records, as DeckContext keeps it (the history itself is not started over here, so tests can undo freely).
    setEditing: vi.fn((editing: boolean, owner: "panel" | "device" = "panel") => {
      if (editing) {
        if (recorder === "panel" && owner === "device") return false;
        recorder = owner;
      } else if (recorder === owner) recorder = null;
      return true;
    }),
    clearLoadError: vi.fn(),
    dismissToast: vi.fn(),
    fileDone: vi.fn<(file: number) => void>(),
    setSnapshot: vi.fn((snapshot: Snapshot) => store.set(snapshot)),
    patchSnapshot: vi.fn((patch: Partial<Snapshot>) => store.set({ ...store.get(), ...patch })),
  };
}
let actions = createActions();
const status: DeckStatus = { ready: true, connected: true, version: "0.0.0-test", app: null, loadError: "", initError: "" };
const inbox = { requests: [], notifications: [] };
const toastState = { message: "", messageAction: null, toasts: [] };

export const fakeDeck = {
  /** Fresh profile, live data and spies for the next test. */
  reset({ profile = defaultProfile(), snapshot = emptySnapshot }: { profile?: Profile; snapshot?: Snapshot } = {}) {
    history = { past: [], present: validateProfile(profile), future: [] };
    saving = "";
    ownGone.clear();
    store = createSnapshotStore(snapshot);
    recorder = null;
    actions = createActions();
    emit();
  },
  get profile() { return history.present; },
  get history() { return history; },
  get actions() { return actions; },
  /** Which layout editor records the history now (DeckActions.setEditing). */
  get recorder() { return recorder; },
  setSaving(text: string) { saving = text; emit(); },
};

function useHistory() { return useSyncExternalStore(subscribe, () => history); }
function useSnapshotOfStore() {
  const current = useSyncExternalStore(subscribe, () => store);
  return useSyncExternalStore(current.subscribe, current.get);
}
/** The hooks of DeckContext, reading the fake above. */
export const fakeDeckHooks = {
  useDeckActions: () => actions as unknown as DeckActions,
  useProfile: () => { const profile = useHistory().present; setHour12(profile.settings.clock24 === false); return profile; },
  useHistory,
  useSaving: () => useSyncExternalStore(subscribe, () => saving),
  useDeckStatus: () => status,
  useInbox: () => inbox,
  useToastState: () => toastState,
  useSnapshotStore: () => useSyncExternalStore(subscribe, () => store),
  useSnapshot: <T,>(selector: (snapshot: Snapshot) => T) => selector(useSnapshotOfStore()),
  useSnapshotOf: () => useSnapshotOfStore(),
  useDeck: () => {
    const state = useHistory();
    const snapshot = useSnapshotOfStore();
    const text = useSyncExternalStore(subscribe, () => saving);
    return { ...(actions as unknown as DeckActions), ...status, ...inbox, ...toastState, profile: state.present, history: state, saving: text, snapshot };
  },
};
