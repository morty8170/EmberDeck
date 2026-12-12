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
  restartHistory,
  undo,
  validateProfile,
  loadSavedProfile,
  loadRepairedProfile,
  profileErrorText,
  savedByNewer,
  type History,
} from "./profile";
import { autosaveAllowed } from "./loadState";
import { profileTooLarge } from "./sizeLimits";
import type { Notification, PendingRequest, Profile, Snapshot } from "./types";
import { firstRunProfile } from "./onboarding/state";
import { detectLanguage, isLanguage, language as activeLanguage, locale, msg, setLanguage, t, type Language } from "./i18n";
import { isAppControlMessage, openSecuritySettings } from "./security";
import { pruneWidgetStorage } from "./widgetStorage";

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
interface Deck {
  profile: Profile;
  update: (change: (p: Profile) => void) => void;
  /** Replaces the whole profile (one undo step); false when it did not pass the check (a toast says why). */
  replace: (p: Profile) => boolean;
  snapshot: Snapshot;
  requests: PendingRequest[];
  notifications: Notification[];
  ready: boolean;
  saving: string;
  history: History<Profile>;
  undo: () => void;
  redo: () => void;
  /** Forgets the undo steps so far (entering edit mode); the profile itself stays. */
  restartHistory: () => void;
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
  /** "init" itself failed: the default profile is shown and nothing is saved until the interface is loaded again. */
  initError: string;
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
  // A failed autosave is tried again every 30 s until it works (SET-014); meanwhile the dock shows "Nicht gespeichert".
  const [saveRetry, setSaveRetry] = useState(0);
  const saveFailed = useRef(false);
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
            // The lists every view reads stay lists (empty) instead of disappearing.
            if (value === null) { if (key === "sensors" || key === "monitors") next[key] = []; else delete next[key]; }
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
      let repaired = 0;
      const notices: string[] = [];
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
            /** profile.json could not be read and the previous version (saved at this time) was loaded instead. */
            profileRecovered?: string | null;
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
              if (result.profileRecovered) notices.push(t("Profil aus der Vorversion vom {value} geladen; die nicht lesbare Datei liegt als „profile.unreadable-…json“ im Datenordner.", { value: new Date(result.profileRecovered).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }));
              const newer = savedByNewer(loaded, result.version);
              if (newer) notices.push(t("Dieses Profil wurde mit der neueren Version {version} gespeichert. Einstellungen, die diese Version nicht kennt, können verloren gehen.", { version: newer }));
              const present = withInstallerChoice(loaded, result.app?.updates);
              setHistory({ past: [], present, future: [] });
              // State of deleted widgets and old alert marks; a blocked storage must not count as an unreadable profile.
              try { pruneWidgetStorage(present, localStorage); } catch { /* storage unavailable */ }
            } catch (error) {
              setLoadError(error instanceof Error ? profileErrorText(error) : t("Profil konnte nicht gelesen werden."));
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
        // "init" failed (an error in the host, a timeout, an answer that is too large): the interface shows the default
        // profile, so the autosave must not run – it would overwrite the saved profile (and its backgrounds).
        if (active) setInitError(error instanceof Error ? error.message : t("Profil konnte nicht geladen werden."));
      }
      if (!active) return;
      setReady(true);
      if (repaired) notices.push(t("Profil geladen: {count} ungültige Einträge wurden ausgelassen oder auf den Standard gesetzt. Das Original liegt als „profile.unreadable-…json“ im Datenordner.", { count: repaired }));
      if (notices.length) toast(notices.join(" "));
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
    if (!autosaveAllowed({ ready, loadError, initError })) return;
    if (!saveFailed.current) setSaving(msg("Speichert …"));
    let retry: ReturnType<typeof setTimeout> | undefined;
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
          saveFailed.current = false;
          setSaving(msg("Gespeichert"));
        } catch (error) {
          setSaving(msg("Nicht gespeichert"));
          if (!saveFailed.current) toast(profileErrorText(error instanceof Error ? error : new Error(msg("Speichern fehlgeschlagen."))));
          saveFailed.current = true;
          retry = setTimeout(() => setSaveRetry((n) => n + 1), 30_000);
        }
      };
      void save();
    }, 450);
    return () => { clearTimeout(timeout); clearTimeout(retry); };
  }, [history.present, ready, toast, loadError, initError, saveRetry]);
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
          queueMicrotask(() => toast(profileErrorText(error)));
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
        toast(profileErrorText(error));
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
        restartHistory: () => setHistory(restartHistory),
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
        initError,
      }}
    >
      <Fragment key={lang}>{children}</Fragment>
    </DeckContext.Provider>
  );
}
