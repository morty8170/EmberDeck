import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { ask } from "./askAgain";
import { call, nativeAvailable, onReconnectInit, subscribe } from "./bridge";
import type { Command, CommandArgs, CommandResult, Exact, InitResult, OptionalArgsCommand, ResultOf } from "./commands";
import { getTransport, hostRole } from "./transport";
import { deviceProfile, deviceSnapshot } from "./remote/deviceData";
import { clearRefused, markRefused, RefusalTextContext, refusalOf } from "./widgetContext";
import { saysWorked } from "./remote/workedNotice";
import { flushEvent } from "./exitFlush";
import { forgetWeather } from "./keptWeather";
import { withEntry } from "./devices/deviceEntries";
import { applyDelta, applyPatch, createSnapshotStore, emptySnapshot, memoSelection, normalizeSnapshot, pickKeys, shallowEqual, type SnapshotStore } from "./snapshotStore";
import { activeToasts, pushToast, toastDuration, type ToastAction, type ToastItem } from "./toastQueue";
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
import { autosaveAllowed, INIT_ATTEMPTS, INIT_TIMEOUT_MS, withRetries } from "./loadState";
import { profileTooLarge } from "./sizeLimits";
import type { Notification, PendingRequest, Profile, Snapshot, Shortcut } from "./types";
import { firstRunProfile, needsSetup, withInstallerChoice } from "./onboarding/state";
import type { ProfileUpdate } from "./layoutTarget";
import { applyQuietly, startOver, takeOver } from "./profileHistory";
import { endSeason, remembering, seasonNews } from "./season";
import { tidyingOwn } from "./ownEntries";
import { keepingEntries, sharingEntries } from "./sharedEntries";
import { detectLanguage, isLanguage, language as activeLanguage, msg, setLanguage, t, type Language } from "./i18n";
import { isAppControlMessage, openSecuritySettings } from "./security";
import { needsNewer } from "./newer";
import { cancelledMessages } from "./startCancelled";
import { pruneWidgetStorage } from "./widgetStorage";
import { setAppRepository } from "./appRepository";
import { addBreadcrumb } from "./report/breadcrumbs";
import { errorKeyFor } from "./report/errorKey";
import { setHour12, dayAndTime } from "./calendarTime";

// Language before the profile is there (splash, load errors): the last one used on this PC, else the Windows
// language. Kept in localStorage only as a hint; the profile setting decides.
const LANGUAGE_KEY = "emberdeck-language";
function rememberedLanguage(): Language {
  try { const saved = localStorage.getItem(LANGUAGE_KEY); if (isLanguage(saved)) return saved; } catch { /* storage unavailable */ }
  return detectLanguage();
}
function rememberLanguage(value: Language) { try { localStorage.setItem(LANGUAGE_KEY, value); } catch { /* storage unavailable */ } }

/** What the host reports about this copy (init.app); empty in the browser preview. Missing values come as null. */
export interface AppInfo { version: string; firstRun: boolean; portable: boolean; isolated: boolean; dataDir: string; perUser: boolean; cpuSensorService: boolean; touch: boolean; /** Language chosen in the setup or the Windows display language (first-run default). */ language?: string | null;
  /** Update mode chosen in the installer, handed over once after an installation. */ updates?: string | null;
  /** How EmberDeck is used ("panel", "devices", "both"), chosen in the installer and handed over once after a new
   *  installation (AppInfo.TakeInstallerUsage); null otherwise and in copies with their own data folder. */ installerUsage?: string | null;
  /** "Zum Discord-Server" was opened on the setup's thank-you page (AppInfo.TakeInstallerCommunity): no invitation again. */ installerCommunity?: boolean | null;
  /** Installed by Setup: "EmberDeck vollständig entfernen" (host command "app.uninstall") is offered. */ canUninstall?: boolean;
  /** EmberDeck's GitHub repository ("owner/name"), see appRepository.ts. */ repository?: string }

/** A change that would make the profile larger than the host saves is refused right away with a clear reason
 * (otherwise every following autosave would fail). */
function checkedSize(profile: Profile): Profile {
  if (profileTooLarge(profile)) throw new Error(msg("Das Profil wäre größer als 2 MB und könnte nicht gespeichert werden. Große Shortcut-Icons, Bilder in eigenen Widgets oder lange Notizen verkleinern."));
  return profile;
}

/** Who records the undo history: the panel's layout editor or the phone and tablet studio (devices/studio/store.ts). */
export type EditorOwner = "panel" | "device";

/** The way back to exactly the profile from before a replacement. False: something was changed since, so nothing happened;
 * `always`: also then, and what was changed is gone. */
export type TakeBack = (always?: boolean) => boolean;

/** What changes the profile or talks to the host. Stable for the whole session (never causes a render by itself). */
export interface DeckActions {
  /** Changes the profile. An undo step only in the panel's layout editor (see setEditing) or with `history: true`;
   * `history: false` keeps even an editor change out of it (automatic changes). */
  update: ProfileUpdate;
  /** A layout editor opened or closed: the undo history starts over and records only while it is open. `owner`: the
   * panel's editor (default) or the phone and tablet studio; only one records at a time. The studio can be open all the
   * time, so there only changes marked with `history: true` are steps: a setting, a hint seen or the tour's progress never
   * is one. False: refused (the studio while the panel's editor records). */
  setEditing: (editing: boolean, owner?: EditorOwner) => boolean;
  /** Another whole profile takes the place of this one (one switched to, a backup, an import, a reset). Never an undo
   * step: the history starts over, and the messages that offer to take something back go, as they are about the profile
   * from before. Gives the way back to that one; false when `p` did not pass the check (a toast says why). */
  replace: (p: Profile) => TakeBack | false;
  undo: () => void;
  redo: () => void;
  /** Forgets the undo steps so far (entering edit mode); the profile itself stays. */
  restartHistory: () => void;
  /** Calls the host (a command of commands.ts with its arguments); undefined when it failed. A failure shows a toast,
   * except with `quiet` (regular background reloads such as weather or calendar): the widget then shows the failure
   * itself, the host has logged it. */
  run: Run;
  /** A short message the person needs to read: why something did not work, what is missing, a result nothing else shows. With
   * an action it gets a button (e.g. "Details" after a start Windows blocked) and stays longer. Gives the message's number,
   * for `dismissToast`. A mere "it worked" is `worked`. */
  toast: (text: string, action?: ToastAction) => number | void;
  /** Says that a tap worked, and nothing else ("… wird gestartet"). A message like the others, but a phone or tablet can switch
   * these off (remote/workedNotice.ts): then only a screen reader still hears it. */
  worked: (text: string) => void;
  setSnapshot: (s: Snapshot) => void;
  /** Replaces some top-level keys of the live data (e.g. after an answer that already carries the new state). */
  patchSnapshot: (patch: Partial<Snapshot>) => void;
  clearLoadError: () => void;
  /** Closes one message of the toast stack (after its button was pressed). */
  dismissToast: (id: number) => void;
  /** Done with a file the host has read, by its number (ReadFile): taken over, changed, cancelled or refused. Exactly once for each,
   * after the last change that takes something of it over. What the profile holds by then is saved, and the rest no longer counts as
   * somebody else's. */
  fileDone: (file: number) => void;
}
/** `failed`: the caller shows the failure in its own place and gets its text (for a right the device does not have, with the
 * way to it) instead of a toast. */
export interface RunOptions { quiet?: boolean; failed?: (text: string) => void }
/** `call` with a toast instead of a rejection (DeckActions.run). */
export interface Run {
  <K extends OptionalArgsCommand>(method: K): Promise<CommandResult<K> | undefined>;
  <K extends Command, A extends CommandArgs<K>>(method: K, args: Exact<A, CommandArgs<K>>, options?: RunOptions): Promise<ResultOf<K, A> | undefined>;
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
/** `message`/`messageAction`: the newest message (as before 0.26); `toasts`: all shown ones (toastQueue.ts); `heard`: what a
 * tap did, for a screen reader alone (`worked` on a device that does not show it). */
interface ToastState { message: string; messageAction: ToastAction | null; toasts: ToastItem[]; heard: string }
type Deck = DeckActions & DeckStatus & Inbox & ToastState & {
  profile: Profile;
  history: History<Profile>;
  saving: string;
  snapshot: Snapshot;
};
export type { ToastAction };
// Split by how often each part changes, so a component renders only for what it reads (until 0.25 one context value
// carried everything, and every 2-second host update rendered the whole interface). The live host data is not React
// state at all but a store read by selector (useSnapshot).
const ActionsContext = createContext<DeckActions | null>(null);
/** For a part that shows a card as it would be (editor/ShortcutEditor.tsx); everything else uses the hooks below. */
export const HistoryContext = createContext<History<Profile> | null>(null);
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

/** Everything at once, as before 0.26: renders on every host update.
 * @deprecated No component uses it any more (a test keeps it that way); use the hooks above (useDeckActions,
 * useProfile, useInbox, useSnapshot …). */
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
  // A phone, a tablet or the device center's preview (hostRole, chosen by the page's entry before the interface loads):
  // the profile comes only from the host and is never edited, saved or replaced by a browser preview.
  const [device] = useState(() => hostRole() !== "panel");
  // The preview is a picture: its frame takes no tap, so whatever fails there nobody asked for. With another device it
  // starts over (`turn`), and nothing the one before left there stays.
  const [picture] = useState(() => hostRole() === "preview");
  const [turn, setTurn] = useState(0);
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
  // A failed autosave is tried again every 30 s until it works (SET-014); meanwhile the dock shows "Nicht gespeichert".
  const [saveRetry, setSaveRetry] = useState(0);
  const saveFailed = useRef(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);
  const [heard, setHeard] = useState("");
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState("");
  const [app, setApp] = useState<AppInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [initError, setInitError] = useState("");
  const lastSnapshot = useRef(0);
  // An empty text clears all messages (as before 0.26, when there was only one). `errorKey` marks an error of an action
  // the person started: the message offers "Bericht erstellen" (shell/ToastHost.tsx).
  const showToast = useCallback((text: string, action?: ToastAction, errorKey?: string) => {
    if (!text) { setToasts([]); return; }
    const now = Date.now(), id = ++toastId.current;
    setToasts((queue) => pushToast(activeToasts(queue, now), text, action ?? null, now, id, errorKey));
    return id;
  }, []);
  const toast = useCallback((text: string, action?: ToastAction) => showToast(text, action), [showToast]);
  // The same words twice end with a no-break space the second time: a live region only speaks when it changes.
  const worked = useCallback((text: string) => { if (hostRole() !== "remote" || saysWorked()) toast(text); else setHeard((before) => before === text ? `${text}\u00a0` : text); }, [toast]);
  useEffect(() => {
    if (!heard) return;
    const timeout = setTimeout(() => setHeard(""), toastDuration(null));
    return () => clearTimeout(timeout);
  }, [heard]);
  const dismissToast = useCallback((id: number) => setToasts((queue) => queue.filter((item) => item.id !== id)), []);
  // Phone, tablet: how a refused command names the way to the switch on the PC (RemoteApp provides it; null on the panel).
  const refusalText = useContext(RefusalTextContext);
  const run = useCallback(
    async (method: Command, args: unknown = {}, options?: RunOptions): Promise<unknown> => {
      try {
        // The typed overloads of Run check method and arguments at every caller; here they are passed on as they are.
        // Phone, tablet: what a card reads seldom is asked again when the link lost it (askAgain.ts).
        return await (device && !picture ? ask : call as (method: Command, args: unknown) => Promise<unknown>)(method, args);
      } catch (error) {
        // Phone, tablet: the host refused a widget's data command (not on this device's dashboard, data area off, PC
        // only). The widget gives way to a calm surface instead of a message on every reload (widgetContext.ts).
        const refusal = device && error instanceof Error ? refusalOf(error.message) : null;
        const widget = (args as { widget?: unknown } | null)?.widget;
        if (refusal && typeof widget === "string") { markRefused(widget, refusal); return undefined; }
        // A reload in the background must not put up a message every few seconds while a service is down (the widget
        // keeps its last values and says how old they are); an action the person started always answers.
        if (options?.quiet || picture) return undefined;
        // An action refused for this device names where on the PC it is switched on (R43).
        const text = refusal === "not-shared" && refusalText ? refusalText(method)
          : error instanceof Error ? error.message : t("Aktion fehlgeschlagen.");
        if (options?.failed) { options.failed(text); return undefined; }
        // An answer, not a failure: the person said no, or the shortcut is one of a later version.
        if (cancelledMessages.includes(text) || text === needsNewer) { showToast(text); return undefined; }
        // "Problem melden" remembers which action failed (the command's name, never the message).
        addBreadcrumb("host", "failed", method);
        // Windows refused a start: one tap leads to what is blocked and what can be done. Other errors offer a report,
        // except in the browser preview, where every action fails because there is no host.
        showToast(text, isAppControlMessage(text) ? { label: t("Details"), run: openSecuritySettings } : undefined,
          nativeAvailable() && !device ? errorKeyFor(method) : undefined);
        return undefined;
      }
    },
    [showToast, device, picture, refusalText],
  ) as Run;
  useEffect(() => {
    // A device gets the agents as status and counts (remote/deviceData.ts); elsewhere the state passes as it is.
    const fromHost = <T,>(value: T): T => (device ? deviceSnapshot(value) as T : value);
    const cleanup = [
      subscribe("snapshot", (s) => {
        store.set(normalizeSnapshot(fromHost(s)));
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Partial updates pushed right after media/Discord changes (no full snapshot needed).
      subscribe("patch", (patch) => {
        store.set(applyPatch(store.get(), fromHost(patch)));
        lastSnapshot.current = Date.now();
        setConnected(true);
      }),
      // Regular 2-second update with only the changed keys; null removes a key (e.g. no game running any more).
      subscribe("delta", (delta) => {
        store.set(applyDelta(store.get(), fromHost(delta)));
        lastSnapshot.current = Date.now();
        // Data flows again after a gap: the "out of date" banner goes away (until 0.23 it stayed for good, because
        // only the very first full snapshot set the connection back).
        setConnected(true);
      }),
      subscribe("requests", setRequests),
      subscribe("notifications", setNotifications),
    ];
    let active = true;
    // Phone, tablet, preview: the profile as the host projected it, never checked, repaired or migrated here (that would
    // fill what the host left out with default widgets); one that cannot be drawn at all is ignored.
    const applyDeviceProfile = (value: unknown) => {
      const profile = deviceProfile(value);
      if (!profile) return false;
      // Off on the PC, or its data area no longer for this device: the page does not keep the last weather either.
      if (!profile.settings.weather?.enabled) forgetWeather();
      setLanguage(profile.settings.language ?? "de");
      setHistory({ past: [], present: profile, future: [] });
      setLoadError("");
      return true;
    };
    const applyDeviceInit = (result: InitResult) => {
      if (!active) return;
      // A new session may bring other rights or another layout: refused widgets try again.
      clearRefused();
      setApp(result.app ?? null);
      if (!applyDeviceProfile(result.profile)) setLoadError(msg("EmberDeck ist am PC noch nicht eingerichtet."));
      store.set(normalizeSnapshot(deviceSnapshot(result.snapshot)));
      setVersion(result.version ?? "");
      lastSnapshot.current = Date.now();
      setConnected(true);
      setReady(true);
    };
    // Until the PC answers: asked again and again (the link may be down, the PC asleep); the screens around the
    // dashboard say what is going on (remote/ConnectionState.tsx). After a reconnect the bridge asks by itself.
    // A pause between attempts ends early when the link opens, so the first init follows the connection at once.
    const pause = (ms: number) => new Promise<void>((resolve) => {
      let armed = false, off = () => undefined as void;
      const done = () => { clearTimeout(timer); off(); resolve(); };
      const timer = setTimeout(done, ms);
      off = getTransport().onState((s) => { if (armed && s === "open") done(); }) as () => void;
      armed = true;
    });
    const loadDevice = async () => {
      for (let attempt = 0; active; attempt++) {
        try { applyDeviceInit(await call("init")); return; }
        catch { await pause(attempt < 3 ? 2000 : 10_000); }
      }
    };
    if (device) {
      // Another profile may bring other pages or another layout, which decide what the PC answers a card: refused ones ask again.
      cleanup.push(subscribe("profile", (profile) => { if (applyDeviceProfile(profile)) clearRefused(); }), onReconnectInit(applyDeviceInit),
        subscribe("restart", () => { clearRefused(); setToasts([]); setTurn((n) => n + 1); }));
      void loadDevice();
    }
    const load = async () => {
      let repaired = 0;
      const notices: string[] = [];
      try {
        if (nativeAvailable()) {
          const result = await withRetries(() => call("init"), INIT_ATTEMPTS, INIT_TIMEOUT_MS, msg("Der Windows-Host hat beim Start dreimal nicht rechtzeitig geantwortet."), () => active);
          if (!active) return;
          setApp(result.app ?? null);
          setAppRepository(result.app?.repository);
          // No saved profile: a first run, which starts the setup. A profile that is there but cannot be
          // read must not be overwritten with defaults by the autosave below.
          if (result.profile) {
            try {
              // Tolerant: an unknown widget, dock entry or setting (e.g. from a newer version) is left out or reset
              // instead of making the whole profile unreadable.
              const { profile: loaded, repairs } = loadRepairedProfile(result.profile);
              // The start messages below are put together now, with their values: they must come in the profile's
              // language, not in the remembered one (an imported profile, emptied WebView2 data).
              setLanguage(loaded.settings.language ?? "de");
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
              if (result.profileRecovered) notices.push(t("Profil aus der Vorversion vom {value} geladen; die nicht lesbare Datei liegt als „profile.unreadable-…json“ im Datenordner.", { value: dayAndTime(Date.parse(result.profileRecovered)) }));
              const newer = savedByNewer(loaded, result.version);
              if (newer) notices.push(t("Dieses Profil wurde mit der neueren Version {version} gespeichert. Einstellungen, die diese Version nicht kennt, können verloren gehen.", { version: newer }));
              // A theme whose season is over is gone before the dashboard is drawn for the first time (season.ts).
              const season = seasonNews(loaded);
              if (endSeason(loaded) && season) notices.push(season);
              const present = withInstallerChoice(loaded, result.app?.updates, result.app?.installerUsage, result.app?.installerCommunity);
              setHistory({ past: [], present, future: [] });
              // A new installation over a kept data folder opens no setup: the usage chosen in the installer then takes
              // effect directly (the PC keeps it in remote.json).
              const usage = result.app?.installerUsage;
              if (!needsSetup(present) && (usage === "panel" || usage === "devices" || usage === "both"))
                void call("remote.usage", { usage }).then(() => usage === "panel" ? undefined : call("remote.configure", { enabled: true }))
                  // A failure changes nothing and the host logs it; the usage stays changeable in the settings.
                  .catch(() => undefined);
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
            setHistory({ past: [], present: withInstallerChoice(firstRunProfile(first), result.app?.updates, result.app?.installerUsage, result.app?.installerCommunity), future: [] });
          }
          store.set(normalizeSnapshot(result.snapshot));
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
    if (!device) void load();
    const health = setInterval(() => {
      if (nativeAvailable() && Date.now() - lastSnapshot.current > 12_000)
        setConnected(false);
    }, 4000);
    return () => {
      active = false;
      cleanup.forEach((fn) => fn());
      clearInterval(health);
    };
  }, [toast, store, device]);
  // The newest profile and the last one saved, for a save without the autosave's delay (saveNow): right before closing
  // ("flush") and for an entry from a phone or tablet ("device.entry"), see the handlers below.
  const present = useRef(history.present);
  useLayoutEffect(() => { present.current = history.present; }, [history.present]);
  const saved = useRef<Profile | null>(null);
  const saveNow = useCallback(async () => {
    const profile = present.current;
    if (profile === saved.current) return;
    validateProfile(profile);
    await call("profile.save", profile);
    saved.current = profile;
  }, []);
  useEffect(() => {
    // A device shows the PC's profile; it is saved only on the PC.
    if (device || !autosaveAllowed({ ready, loadError, initError })) return;
    if (!saveFailed.current) setSaving(msg("Speichert …"));
    let retry: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(() => {
      const save = async () => {
        try {
          if (nativeAvailable()) await saveNow();
          else {
            validateProfile(history.present);
            localStorage.setItem(
              "emberdeck-preview-profile",
              JSON.stringify(history.present),
            );
          }
          saveFailed.current = false;
          setSaving(msg("Gespeichert"));
        } catch (error) {
          setSaving(msg("Nicht gespeichert"));
          if (!saveFailed.current) showToast(profileErrorText(error instanceof Error ? error : new Error(msg("Speichern fehlgeschlagen."))), undefined,
            nativeAvailable() ? "profile.save" : undefined);
          saveFailed.current = true;
          retry = setTimeout(() => setSaveRetry((n) => n + 1), 30_000);
        }
      };
      void save();
    }, 450);
    return () => { clearTimeout(timeout); clearTimeout(retry); };
  }, [history.present, ready, showToast, loadError, initError, saveRetry, saveNow, device]);
  useEffect(() => {
    if (!toasts.length) return;
    // Each message has its own time; the next one to run out is removed then.
    const next = Math.min(...toasts.map((item) => item.until));
    const timeout = setTimeout(() => setToasts((queue) => activeToasts(queue, Date.now())), Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(timeout);
  }, [toasts]);
  // Undo steps only while a layout editor is open (profileHistory.ts): the panel's or the phone and tablet studio, never
  // both. The panel's takes over; the studio is refused while the panel's records, and ending it never drops the panel's
  // history.
  const recording = useRef<EditorOwner | null>(null);
  // Counts what the person changes, not what the app notes by itself (`history: false`): the way back after a replacement
  // never takes something newer with it.
  const changes = useRef(0);
  const setEditing = useCallback((editing: boolean, owner: EditorOwner = "panel") => {
    if (editing) {
      if (recording.current === owner) return true;
      if (recording.current === "panel" && owner === "device") return false;
      recording.current = owner;
    } else {
      if (recording.current !== owner) return true;
      recording.current = null;
    }
    setHistory(startOver);
    return true;
  }, []);
  /** Shortcuts of one place that went with it, for whatever names them again (ownEntries.ts). */
  const ownGone = useRef(new Map<string, Shortcut>());
  const update = useCallback<ProfileUpdate>(
    (change, options) => {
      // A device never edits: everything is set up on the PC (a change here would only vanish with the next profile).
      if (device) return;
      if (options?.history !== false) changes.current++;
      // Decided when the change is made (the editor may close before React applies it).
      const record = options?.history ?? recording.current === "panel";
      setHistory((state) => {
        const next = structuredClone(state.present), whole = remembering(options?.entries ? sharingEntries(change) : tidyingOwn(keepingEntries(change, state), ownGone.current));
        whole(next);
        try {
          const checked = checkedSize(validateProfile(next));
          return record ? commit(state, checked) : applyQuietly(state, checked, whole, (p) => validateProfile(p));
        } catch (error) {
          queueMicrotask(() => toast(profileErrorText(error)));
          return state;
        }
      });
    },
    [toast, device],
  );
  const replace = useCallback(
    (p: Profile) => {
      if (device) return false;
      let next: Profile;
      try { next = checkedSize(validateProfile(p)); }
      catch (error) {
        toast(profileErrorText(error));
        return false;
      }
      const put = (value: Profile) => {
        setHistory((state) => takeOver(state, value));
        setToasts((queue) => queue.filter((item) => !item.action));
        return ++changes.current;
      };
      const before = present.current, at = put(next);
      return (always = false) => {
        if (!always && changes.current !== at && JSON.stringify(present.current) !== JSON.stringify(next)) return false;
        put(before);
        return true;
      };
    },
    [toast, device],
  );
  // Interface language: the profile's once it is loaded (missing = German), before that the remembered one. A change
  // remounts the interface below, so every text, including memoised ones, is rendered again in the new language (as does
  // another device in the preview).
  const profileLanguage = history.present.settings.language;
  const loaded = autosaveAllowed({ ready, loadError, initError });
  const lang: Language = loaded ? profileLanguage ?? "de" : rememberedLanguage();
  if (activeLanguage() !== lang) setLanguage(lang);
  setHour12(history.present.settings.clock24 === false);
  useEffect(() => { if (loaded) rememberLanguage(lang); }, [loaded, lang]);
  // A theme with a season goes once that is over (season.ts), before it is painted: the one in use, while EmberDeck runs for days
  // and after the PC slept, and one that comes with a profile switched to, a backup or an import. No undo step, and gone from
  // every kept one, so Undo never brings it back.
  useLayoutEffect(() => {
    if (device || !loaded) return;
    const check = () => {
      const season = seasonNews(present.current);
      if (season === undefined) return;
      update(endSeason, { history: false });
      if (season) toast(season);
    };
    check();
    const timer = setInterval(check, 10_000);
    return () => clearInterval(timer);
  }, [history.present, loaded, device, update, toast]);
  // Closing (quit, tray, update, Windows signing out): the host asks for what still waits ("flush") and closes once
  // the interface answers ("profile.flushed", at most 1.5 s later). Widgets with their own short delay write first,
  // synchronously, then the newest profile is saved at once instead of after the autosave delay. With autosave off
  // (a profile that could not be read) nothing is saved; the answer still comes, so closing is not held up.
  // Only the PC window closes this way; a device has nothing to save.
  useEffect(() => device ? undefined : subscribe("flush", () => {
    void (async () => {
      try {
        flushSync(() => { window.dispatchEvent(new Event(flushEvent)); });
        if (loaded) await saveNow();
      } catch { /* a failed save is shown by the autosave ("Nicht gespeichert"); closing goes on */ }
      // Unanswered, the host stops waiting after 1.5 s anyway (CloseFlush).
      await call("profile.flushed").catch(() => undefined);
    })();
  }), [loaded, saveNow, device]);
  // A task, a tick or a note from a phone or tablet (devices/deviceEntries.ts). What a card here still holds back is written
  // first, so neither takes the other's place; the entry is no undo step and goes into every one kept. Saved at once, since
  // the device's answer waits for it and the timers of a hidden window are slow.
  useEffect(() => device || !loaded ? undefined : subscribe("device.entry", (entry) => {
    flushSync(() => { window.dispatchEvent(new Event(flushEvent)); });
    flushSync(() => update(withEntry(entry), { history: false, entries: true }));
    void saveNow().catch(() => undefined /* a failed save is shown by the autosave ("Nicht gespeichert") */);
  }), [loaded, update, saveNow, device]);
  // Done with a file (fileDone). In a paint with the change before it or after it, so the newest profile holds what was taken over.
  const [doneFiles, setDoneFiles] = useState<readonly number[]>([]);
  const fileDone = useCallback((file: number) => { if (!device) setDoneFiles((files) => [...files, file]); }, [device]);
  useEffect(() => {
    if (!doneFiles.length) return;
    void (async () => {
      // With autosave off (a profile that could not be read) nothing was taken over.
      try { if (loaded) await saveNow(); }
      catch { return; /* the autosave shows it and tries again; until it works all of the file counts as somebody else's */ }
      setDoneFiles((files) => files.filter((file) => !doneFiles.includes(file)));
      for (const file of doneFiles) await call("import.dismiss", { file }).catch(() => undefined /* logged by the host; the file goes on counting as somebody else's, so it asks once too often */);
    })();
  }, [doneFiles, history.present, loaded, saveNow, saveRetry]);
  const undoStep = useCallback(() => { changes.current++; setHistory(undo); }, []);
  const restartStep = useCallback(() => setHistory(restartHistory), []);
  const redoStep = useCallback(() => { changes.current++; setHistory(redo); }, []);
  const clearLoadError = useCallback(() => setLoadError(""), []);
  const actions = useMemo<DeckActions>(() => ({
    update, setEditing, replace, undo: undoStep, redo: redoStep, restartHistory: restartStep, run, toast, worked, clearLoadError, dismissToast, fileDone,
    setSnapshot: (s) => store.set(s),
    patchSnapshot: (patch) => store.set(applyPatch(store.get(), patch)),
  }), [update, setEditing, replace, undoStep, redoStep, restartStep, run, toast, worked, clearLoadError, dismissToast, fileDone, store]);
  const status = useMemo<DeckStatus>(() => ({ ready, connected, version, app, loadError, initError }), [ready, connected, version, app, loadError, initError]);
  const inbox = useMemo<Inbox>(() => ({ requests, notifications }), [requests, notifications]);
  const toastState = useMemo<ToastState>(() => ({ message: toasts.at(-1)?.text ?? "", messageAction: toasts.at(-1)?.action ?? null, toasts, heard }), [toasts, heard]);
  return (
    <ActionsContext.Provider value={actions}>
      <SnapshotContext.Provider value={store}>
        <StatusContext.Provider value={status}>
          <HistoryContext.Provider value={history}>
            <SavingContext.Provider value={saving}>
              <InboxContext.Provider value={inbox}>
                <ToastContext.Provider value={toastState}>
                  <Fragment key={`${lang} ${turn}`}>{children}</Fragment>
                </ToastContext.Provider>
              </InboxContext.Provider>
            </SavingContext.Provider>
          </HistoryContext.Provider>
        </StatusContext.Provider>
      </SnapshotContext.Provider>
    </ActionsContext.Provider>
  );
}
