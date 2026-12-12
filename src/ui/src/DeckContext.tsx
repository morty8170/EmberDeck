import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { call, nativeAvailable, subscribe } from "./bridge";
import { applyDelta, applyPatch, createSnapshotStore, memoSelection, pickKeys, shallowEqual, type SnapshotStore } from "./snapshotStore";
import {
  commit,
  defaultProfile,
  redo,
  undo,
  validateProfile,
  loadSavedProfile,
  loadRepairedProfile,
  type History,
} from "./profile";
import { autosaveAllowed } from "./loadState";
import { profileTooLarge } from "./sizeLimits";
import type { Notification, PendingRequest, Profile, Snapshot } from "./types";
import { firstRunProfile } from "./onboarding/state";
import { detectLanguage, isLanguage, language as activeLanguage, msg, setLanguage, t, type Language } from "./i18n";
import { isAppControlMessage, openSecuritySettings } from "./security";

// Language before the profile is there (splash, load errors): the last one used on this PC, else the Windows
// language. Kept in localStorage only as a hint; the profile setting decides.
const LANGUAGE_KEY = "emberdeck-language";
function rememberedLanguage(): Language {
  try { const saved = localStorage.getItem(LANGUAGE_KEY); if (isLanguage(saved)) return saved; } catch { /* storage unavailable */ }
  return detectLanguage();
}
function rememberLanguage(value: Language) { try { localStorage.setItem(LANGUAGE_KEY, value); } catch { /* storage unavailable */ } }

/** What the host reports about this copy (init.app); empty in the browser preview. */
export interface AppInfo { version: string; firstRun: boolean; portable: boolean; isolated: boolean; dataDir: string; perUser: boolean; cpuSensorService: boolean; touch: boolean; /** Language chosen in the setup or the Windows display language (first-run default). */ language?: string;
  /** Update mode chosen in the installer, handed over once after an installation. */ updates?: string }

/** A change that would make the profile larger than the host saves is refused right away with a clear reason
 * (otherwise every following autosave would fail). */
function checkedSize(profile: Profile): Profile {
  if (profileTooLarge(profile)) throw new Error(msg("Das Profil wäre größer als 2 MB und könnte nicht gespeichert werden. Große Shortcut-Icons, Bilder im Widget-Baukasten oder lange Notizen verkleinern."));
  return profile;
}

/** The installer's update choice ("auto" or "manual") wins over the profile once, right after an installation. */
function withInstallerChoice(profile: Profile, updates?: string): Profile {
  if (updates === "auto" || updates === "manual") { profile.settings.updateMode = updates; delete profile.settings.updateCheck; }
  return profile;
}

const emptySnapshot: Snapshot = {
  sensors: [],
  oledActive: false,
  monitors: [],
  haStatus: "Nicht eingerichtet",
  codex: { status: "Nicht verbunden", sessions: [] },
  claude: { status: "Nicht verbunden", sessions: [] },
};
/** What changes the profile or talks to the host. Stable for the whole session (never causes a render by itself). */
export interface DeckActions {
  update: (change: (p: Profile) => void) => void;
  /** Replaces the whole profile (one undo step); false when it did not pass the check (a toast says why). */
  replace: (p: Profile) => boolean;
  undo: () => void;
  redo: () => void;
  run: <T = unknown>(method: string, args?: unknown) => Promise<T | undefined>;
  /** A short message; with an action it gets a button (e.g. "Details" after a start Windows blocked) and stays longer. */
  toast: (text: string, action?: ToastAction) => void;
  setSnapshot: (s: Snapshot) => void;
  /** Replaces some top-level keys of the live data (e.g. after an answer that already carries the new state). */
  patchSnapshot: (patch: Partial<Snapshot>) => void;
  clearLoadError: () => void;
}
/** Start and connection state: changes a few times per session. */
export interface DeckStatus {
  ready: boolean;
  connected: boolean;
  /** Host version reported by "init" (empty in the browser preview). */
  version: string;
  app: AppInfo | null;
  /** The saved profile could not be read: nothing is saved automatically until it is restored or replaced. */
  loadError: string;
  /** "init" itself failed: the default profile is shown and nothing is saved until the interface is loaded again. */
  initError: string;
}
interface Inbox { requests: PendingRequest[]; notifications: Notification[] }
interface ToastState { message: string; messageAction: ToastAction | null }
type Deck = DeckActions & DeckStatus & Inbox & ToastState & {
  profile: Profile;
  history: History<Profile>;
  saving: string;
  snapshot: Snapshot;
};
export interface ToastAction { label: string; run: () => void }
// Split by how often each part changes, so a component renders only for what it reads (until 0.25 one context value
// carried everything, and every 2-second host update rendered the whole interface). The live host data is not React
// state at all but a store read by selector (useSnapshot).
const ActionsContext = createContext<DeckActions | null>(null);
const HistoryContext = createContext<History<Profile> | null>(null);
const SavingContext = createContext("");
const StatusContext = createContext<DeckStatus | null>(null);
const InboxContext = createContext<Inbox | null>(null);
const ToastContext = createContext<ToastState | null>(null);
const SnapshotContext = createContext<SnapshotStore | null>(null);
const fallbackStore = createSnapshotStore(emptySnapshot);

export const useDeckActions = () => useContext(ActionsContext)!;
export const useProfile = () => useContext(HistoryContext)!.present;
export const useHistory = () => useContext(HistoryContext)!;
export const useSaving = () => useContext(SavingContext);
export const useDeckStatus = () => useContext(StatusContext)!;
export const useInbox = () => useContext(InboxContext)!;
export const useToastState = () => useContext(ToastContext)!;
/** The live data store itself: for event handlers and effects that need the current value without rendering for it. */
export const useSnapshotStore = () => useContext(SnapshotContext) ?? fallbackStore;

/**
 * A part of the live host data. The component renders again only when the selected value changes (Object.is, or
 * `isEqual`, e.g. shallowEqual for a selector that builds a new object). Selectors may be inline functions.
 */
export function useSnapshot<T>(selector: (snapshot: Snapshot) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  const store = useSnapshotStore();
  const rendered = useRef<{ value: T } | undefined>(undefined);
  const select = useMemo(() => memoSelection(store.get, selector, isEqual, rendered.current), [store, selector, isEqual]);
  const value = useSyncExternalStore(store.subscribe, select);
  useEffect(() => { rendered.current = { value }; }, [value]);
  return value;
}
/** Only these top-level keys of the live data; the object stays the same while none of them changes. */
export function useSnapshotOf<K extends keyof Snapshot>(...keys: K[]): Pick<Snapshot, K> {
  return useSnapshot((s) => pickKeys(s, keys), shallowEqual);
}

/** Everything at once, as before 0.26: renders on every host update. Kept for existing callers; new code uses the
 * hooks above (useDeckActions, useProfile, useSnapshot …). */
export function useDeck(): Deck {
  const actions = useDeckActions();
  const history = useHistory();
  const saving = useSaving();
  const status = useDeckStatus();
  const inbox = useInbox();
  const toastState = useToastState();
  const store = useSnapshotStore();
  const snapshot = useSyncExternalStore(store.subscribe, store.get);
  return { ...actions, ...status, ...inbox, ...toastState, profile: history.present, history, saving, snapshot };
}
export function DeckProvider({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<History<Profile>>(() => ({
    past: [],
    present: defaultProfile(),
    future: [],
  }));
  const [store] = useState(() => createSnapshotStore(emptySnapshot));
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState("");
  const [message, setMessage] = useState("");
  const [messageAction, setMessageAction] = useState<ToastAction | null>(null);
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState("");
  const [app, setApp] = useState<AppInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [initError, setInitError] = useState("");
  const lastSnapshot = useRef(0);
  const toast = useCallback((text: string, action?: ToastAction) => { setMessage(text); setMessageAction(action ?? null); }, []);
  const run = useCallback(
    async <T,>(method: string, args: unknown = {}): Promise<T | undefined> => {
      try {
        return await call<T>(method, args);
      } catch (error) {
        const text = error instanceof Error ? error.message : t("Aktion fehlgeschlagen.");
        // Windows refused a start: one tap leads to what is blocked and what can be done.
        toast(text, isAppControlMessage(text) ? { label: t("Details"), run: openSecuritySettings } : undefined);
        return undefined;
      }
    },
    [toast],
  );
  useEffect(() => {
    const cleanup = [
      subscribe<Snapshot>("snapshot", (s) => {
        store.set(s);
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Partial updates pushed right after media/Discord changes (no full snapshot needed).
      subscribe<Partial<Snapshot>>("patch", (patch) => {
        store.set(applyPatch(store.get(), patch));
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Regular 2-second update with only the changed keys; null removes a key (e.g. no game running any more).
      subscribe<Record<string, unknown>>("delta", (delta) => {
        store.set(applyDelta(store.get(), delta));
        lastSnapshot.current = Date.now();
        // Data flows again after a gap: the "out of date" banner goes away (until 0.23 it stayed for good, because
        // only the very first full snapshot set the connection back).
        setConnected(true);
      }),
      subscribe<PendingRequest[]>("requests", setRequests),
      subscribe<Notification[]>("notifications", setNotifications),
    ];
    let active = true;
    const load = async () => {
      let repaired = 0;
      try {
        if (nativeAvailable()) {
          const result = await call<{
            profile: Profile | null;
            snapshot: Snapshot;
            requests: PendingRequest[];
            notifications: Notification[];
            version?: string;
            app?: AppInfo;
            /** A profile file exists but the host could not read it (no first run then). */
            profileError?: string | null;
          }>("init");
          if (!active) return;
          setApp(result.app ?? null);
          // No saved profile: a first run, which starts the setup. A profile that is there but cannot be
          // read must not be overwritten with defaults by the autosave below.
          if (result.profile) {
            try {
              // Tolerant: an unknown widget, dock entry or setting (e.g. from a newer version) is left out or reset
              // instead of making the whole profile unreadable.
              const { profile: loaded, repairs } = loadRepairedProfile(result.profile);
              if (repairs.length) {
                // The original file is kept under a name that is never rotated before the repaired one is saved.
                try { await call("profile.preserve"); }
                catch (error) {
                  if (active) setInitError(error instanceof Error ? error.message : t("Profil konnte nicht gesichert werden."));
                  if (active) setReady(true);
                  return;
                }
                if (!active) return;
                repaired = repairs.length;
              }
              setHistory({ past: [], present: withInstallerChoice(loaded, result.app?.updates), future: [] });
            } catch (error) {
              setLoadError(error instanceof Error ? error.message : t("Profil konnte nicht gelesen werden."));
            }
          } else if (result.profileError) setLoadError(result.profileError);
          else {
            // First run: the setup starts in the language chosen in the installer or used by Windows.
            const first = detectLanguage(result.app?.language);
            setLanguage(first);
            setHistory({ past: [], present: withInstallerChoice(firstRunProfile(first), result.app?.updates), future: [] });
          }
          store.set({ ...emptySnapshot, ...result.snapshot });
          setRequests(result.requests);
          setNotifications(result.notifications);
          setVersion(result.version ?? "");
          lastSnapshot.current = Date.now();
          setConnected(true);
        } else {
          const saved = localStorage.getItem("emberdeck-preview-profile");
          if (saved)
            setHistory({
              past: [],
              present: loadSavedProfile(JSON.parse(saved)),
              future: [],
            });
        }
      } catch (error) {
        // "init" failed (an error in the host, a timeout, an answer that is too large): the interface shows the default
        // profile, so the autosave must not run – it would overwrite the saved profile (and its backgrounds).
        if (active) setInitError(error instanceof Error ? error.message : t("Profil konnte nicht geladen werden."));
      }
      if (!active) return;
      setReady(true);
      if (repaired) toast(t("Profil geladen: {count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt. Das Original liegt als „profile.unreadable-…json“ im Datenordner.", { count: repaired }));
    };
    void load();
    const health = setInterval(() => {
      if (nativeAvailable() && Date.now() - lastSnapshot.current > 12_000)
        setConnected(false);
    }, 4000);
    return () => {
      active = false;
      cleanup.forEach((fn) => fn());
      clearInterval(health);
    };
  }, [toast, store]);
  useEffect(() => {
    if (!autosaveAllowed({ ready, loadError, initError })) return;
    setSaving(msg("Speichert …"));
    const timeout = setTimeout(() => {
      const save = async () => {
        try {
          validateProfile(history.present);
          if (nativeAvailable()) await call("profile.save", history.present);
          else
            localStorage.setItem(
              "emberdeck-preview-profile",
              JSON.stringify(history.present),
            );
          setSaving(msg("Gespeichert"));
        } catch (error) {
          setSaving(msg("Nicht gespeichert"));
          toast(
            error instanceof Error
              ? error.message
              : t("Speichern fehlgeschlagen."),
          );
        }
      };
      void save();
    }, 450);
    return () => clearTimeout(timeout);
  }, [history.present, ready, toast, loadError, initError]);
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => { setMessage(""); setMessageAction(null); }, messageAction ? 12000 : 7000);
    return () => clearTimeout(timeout);
  }, [message, messageAction]);
  const update = useCallback(
    (change: (p: Profile) => void) =>
      setHistory((state) => {
        const next = structuredClone(state.present);
        change(next);
        try {
          return commit(state, checkedSize(validateProfile(next)));
        } catch (error) {
          queueMicrotask(() => toast((error as Error).message));
          return state;
        }
      }),
    [toast],
  );
  const replace = useCallback(
    (p: Profile) => {
      try {
        const next = checkedSize(validateProfile(p));
        setHistory((state) => commit(state, next));
        return true;
      } catch (error) {
        toast((error as Error).message);
        return false;
      }
    },
    [toast],
  );
  // Interface language: the profile's once it is loaded (missing = German), before that the remembered one. A change
  // remounts the interface below, so every text, including memoised ones, is rendered again in the new language.
  const profileLanguage = history.present.settings.language;
  const loaded = autosaveAllowed({ ready, loadError, initError });
  const lang: Language = loaded ? profileLanguage ?? "de" : rememberedLanguage();
  if (activeLanguage() !== lang) setLanguage(lang);
  useEffect(() => { if (loaded) rememberLanguage(lang); }, [loaded, lang]);
  const undoStep = useCallback(() => setHistory(undo), []);
  const redoStep = useCallback(() => setHistory(redo), []);
  const clearLoadError = useCallback(() => setLoadError(""), []);
  const actions = useMemo<DeckActions>(() => ({
    update, replace, undo: undoStep, redo: redoStep, run, toast, clearLoadError,
    setSnapshot: (s) => store.set(s),
    patchSnapshot: (patch) => store.set(applyPatch(store.get(), patch)),
  }), [update, replace, undoStep, redoStep, run, toast, clearLoadError, store]);
  const status = useMemo<DeckStatus>(() => ({ ready, connected, version, app, loadError, initError }), [ready, connected, version, app, loadError, initError]);
  const inbox = useMemo<Inbox>(() => ({ requests, notifications }), [requests, notifications]);
  const toastState = useMemo<ToastState>(() => ({ message, messageAction }), [message, messageAction]);
  return (
    <ActionsContext.Provider value={actions}>
      <SnapshotContext.Provider value={store}>
        <StatusContext.Provider value={status}>
          <HistoryContext.Provider value={history}>
            <SavingContext.Provider value={saving}>
              <InboxContext.Provider value={inbox}>
                <ToastContext.Provider value={toastState}>
                  <Fragment key={lang}>{children}</Fragment>
                </ToastContext.Provider>
              </InboxContext.Provider>
            </SavingContext.Provider>
          </HistoryContext.Provider>
        </StatusContext.Provider>
      </SnapshotContext.Provider>
    </ActionsContext.Provider>
  );
}
