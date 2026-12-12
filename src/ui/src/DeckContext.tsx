import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { call, nativeAvailable, subscribe } from "./bridge";
import {
  commit,
  defaultProfile,
  redo,
  undo,
  validateProfile,
  loadSavedProfile,
  droppedFromNewerVersion,
  type History,
} from "./profile";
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
  /** Update mode chosen in the installer, handed over once after an installation. */ updates?: string;
  /** Installed by Setup: "EmberDeck vollständig entfernen" (host command "app.uninstall") is offered. */ canUninstall?: boolean }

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
interface Deck {
  profile: Profile;
  update: (change: (p: Profile) => void) => void;
  replace: (p: Profile) => void;
  snapshot: Snapshot;
  requests: PendingRequest[];
  notifications: Notification[];
  ready: boolean;
  saving: string;
  history: History<Profile>;
  undo: () => void;
  redo: () => void;
  run: <T = unknown>(method: string, args?: unknown) => Promise<T | undefined>;
  /** A short message; with an action it gets a button (e.g. "Details" after a start Windows blocked) and stays longer. */
  toast: (text: string, action?: ToastAction) => void;
  message: string;
  messageAction: ToastAction | null;
  connected: boolean;
  setSnapshot: (s: Snapshot) => void;
  /** Host version reported by "init" (empty in the browser preview). */
  version: string;
  app: AppInfo | null;
  /** The saved profile could not be read: nothing is saved automatically until it is restored or replaced. */
  loadError: string;
  clearLoadError: () => void;
}
export interface ToastAction { label: string; run: () => void }
const DeckContext = createContext<Deck | null>(null);
export const useDeck = () => useContext(DeckContext)!;
export function DeckProvider({ children }: { children: ReactNode }) {
  const [history, setHistory] = useState<History<Profile>>(() => ({
    past: [],
    present: defaultProfile(),
    future: [],
  }));
  const [snapshot, setSnapshot] = useState(emptySnapshot);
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
        setSnapshot(s);
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Partial updates pushed right after media/Discord changes (no full snapshot needed).
      subscribe<Partial<Snapshot>>("patch", (patch) => {
        setSnapshot((s) => ({ ...s, ...patch }));
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Regular 2-second update with only the changed keys; null removes a key (e.g. no game running any more).
      subscribe<Record<string, unknown>>("delta", (delta) => {
        setSnapshot((s) => {
          const next: Record<string, unknown> = { ...s };
          for (const [key, value] of Object.entries(delta)) {
            if (value === null) delete next[key];
            else next[key] = value;
          }
          return next as unknown as Snapshot;
        });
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
              const loaded = loadSavedProfile(result.profile);
              // Parts from a newer version (after a downgrade) were left out: keep the file as it was before the next
              // save overwrites it, and say so.
              if (droppedFromNewerVersion(loaded).length) {
                const kept = await call<{ file: string | null }>("profile.preserve").catch(() => null);
                if (kept?.file) toast(t("Einige Teile deines Profils stammen aus einer neueren EmberDeck-Version und werden hier ausgelassen. Die Originaldatei ist gesichert ({file}).", { file: kept.file }));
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
          setSnapshot({ ...emptySnapshot, ...result.snapshot });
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
        toast(
          error instanceof Error
            ? error.message
            : t("Profil konnte nicht geladen werden."),
        );
      }
      if (active) setReady(true);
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
  }, [toast]);
  useEffect(() => {
    if (!ready || loadError) return;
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
  }, [history.present, ready, toast, loadError]);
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
          return commit(state, validateProfile(next));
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
        const next = validateProfile(p);
        setHistory((state) => commit(state, next));
      } catch (error) {
        toast((error as Error).message);
      }
    },
    [toast],
  );
  // Interface language: the profile's once it is loaded (missing = German), before that the remembered one. A change
  // remounts the interface below, so every text, including memoised ones, is rendered again in the new language.
  const profileLanguage = history.present.settings.language;
  const lang: Language = ready && !loadError ? profileLanguage ?? "de" : rememberedLanguage();
  if (activeLanguage() !== lang) setLanguage(lang);
  useEffect(() => { if (ready && !loadError) rememberLanguage(lang); }, [ready, loadError, lang]);
  return (
    <DeckContext.Provider
      value={{
        profile: history.present,
        update,
        replace,
        snapshot,
        requests,
        notifications,
        ready,
        saving,
        history,
        undo: () => setHistory(undo),
        redo: () => setHistory(redo),
        run,
        toast,
        message,
        messageAction,
        connected,
        setSnapshot,
        version,
        app,
        loadError,
        clearLoadError: () => setLoadError(""),
      }}
    >
      <Fragment key={lang}>{children}</Fragment>
    </DeckContext.Provider>
  );
}
