import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  Bell,
  ShieldAlert,
  Bot,
  Check,
  Code2,
  Gamepad2,
  LayoutDashboard,
  Activity,
  Zap,
  Minimize2,
  Moon,
  Music2,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Settings2,
  Trash2,
  Undo2,
  Volume2,
  X,
} from "lucide-react";
import { useDeckActions, useDeckStatus, useHistory, useInbox, useSaving, useSnapshot, useSnapshotOf, useSnapshotStore, useToastState } from "./DeckContext";
import { call, nativeAvailable, subscribe } from "./bridge";
import { setHotkeyStatus } from "./hotkeys";
import { useOrientation, WidgetGrid } from "./Grid";
import { useEditSession } from "./editSession";
import { Dialog, SettingsDialog, WidgetLibrary, WidgetSettings, backgroundPreviewEvent, type BackgroundPreview } from "./dialogs";
import {Wallpaper, useImageColor} from "./Wallpaper";
import {startDecorThrottle, type DecorThrottle} from "./decorThrottle";
import {useDecorAutoPause, useDemand, usePageVisible} from "./featureHooks";
import {measureGlassQuality} from "./glass";
import {appearanceFor} from "./themes";
import {paletteVars, resolveDecor} from "./themePacks";
import {inkOnAccent, readableAccent} from "./color";
import {Mascots, Particles, useTouchFeedback} from "./ThemeArt";
import {BrandMark, Splash, rememberSplashChoices, shouldShowSplash} from "./Splash";
import {MediaAppIcon, MediaIsland} from "./NowPlaying";
import {particlePreviewEvent} from "./ThemeSettings";
import {Setup} from "./onboarding/Setup";
import {Tour, type TourRun} from "./onboarding/Tour";
import {HelpPanel} from "./onboarding/HelpPanel";
import {chapterById, chaptersFor, firstTour, type TourAction, type TourChapter} from "./onboarding/tourChapters";
import {isNewsChapter, newsTour} from "./onboarding/newsTour";
import {needsSetup, showWhatsNew} from "./onboarding/state";
import {communityDone, communityLater, communityOfferDue, communityProgress} from "./onboarding/community";
import {releaseFor} from "./onboarding/whatsNew";
import {AutoUpdateCard, UpdateScreen, autoUpdateNote, autoUpdateReady, autoUpdateWaitingUntil, updateAvailable, updateFailed, updateModeOf} from "./onboarding/Updates";
import { autoUpdatePresentSeconds } from "./onboarding/updatePolicy";
import {InitErrorDialog, LoadErrorDialog} from "./onboarding/Recovery";
import {WidgetBoundary} from "./ErrorBoundary";
import "./onboarding/setup.css";
import {GlassSurface} from "./GlassSurface";
import {MediaWidget, ShortcutsWidget} from "./widgets";
import {ModePage} from "./ModePages";
import {
  AgentCenter,
  AudioDialog,
  DiscordDialog,
  NotificationCenterDialog,
  RequestDialog,
  StreamReturnButton,
} from "./AgentDialogs";
import { micMuteCalls, microphones, mixerSelection } from "./mixer";
import { useAudioProfileForMode } from "./AudioProfilesPanel";
import { useTimerAlarms } from "./timerAlarm";
import { dockLabels, dockPowerItems, modeLabels, modes, type Mode, type Widget } from "./types";
import { powerActions, usePowerTiles } from "./PowerWidget";
import { detectMode, nextMode, type ModeState } from "./modes";
import { hasTimeTrigger } from "./modeTriggers";
import { discordForAutoMode } from "./hostInterest";
import { useHaWatch } from "./haInterest";
import { oledNoticeVisible, oledTarget, standbyOledAllowed } from "./oled";
import { useDockIconsOnly } from "./dockFit";
import { autoTextScale, uid } from "./profile";
import { NotificationBanner, deleteWithUndo } from "./NotificationBanner"; import { DiscordLogo } from "./DeckIcons";
import { locale, t, takeReopen } from "./i18n";
import { openSettingsEvent } from "./IntegrationGuide";
import { GuidePage, openGuideEvent, type GuidePageTopic } from "./GuidePage";
import { HintCard } from "./HintCard";
import { QuitDialog } from "./QuitDialog";

const modeIcons = {
  standard: LayoutDashboard,
  gaming: Gamepad2,
  development: Code2,
  media: Music2,
  discord: DiscordLogo,
  standby: Moon,
};
type Panel =
  | "claude"
  | "shortcuts"
  | "views"
  | "hardware"
  | "media"
  | "settings"
  | "library"
  | "agents"
  | "notifications"
  | "audio"
  | "discord"
  | "discord-stream"
  | null;
// Render boundaries: these take stable props from App and read their live data themselves, so App rendering again
// (a profile change, a dialog) does not render the whole grid, and a host update does not render App at all.
const StableWidgetGrid = memo(WidgetGrid);
const StableModePage = memo(ModePage);
const StableMediaIsland = memo(MediaIsland);
const StableWallpaper = memo(Wallpaper);

/** The short messages at the bottom (DeckContext toast, up to three, the same one with a counter); renders on its own
 * when a message comes or goes. */
function ToastHost() {
  const { toasts } = useToastState();
  const { dismissToast } = useDeckActions();
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status">
      {toasts.map((item) => (
        <div key={item.id} className={`toast glass ${item.action ? "with-action" : ""}`}>
          <span>{t(item.text)}{item.count > 1 && <small className="toast-count"> ×{item.count}</small>}</span>
          {item.action && <button className="toast-action" onClick={() => { item.action!.run(); dismissToast(item.id); }}>{item.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** Sensor status dialog (menu "Sensorstatus"): reads the sensors itself, so only it follows the 2-second updates. */
function HardwareDialog({ onClose }: { onClose: () => void }) {
  useDemand("sensors");
  const snapshot = useSnapshotOf("sensorsAt", "cpuTemperatureIssue", "sensors", "sensorError");
  return <Dialog icon={<Activity size={24}/>} title={t("Sensorstatus")} onClose={onClose}>{snapshot.sensorError&&<p className="info-box warn" role="status">{t(snapshot.sensorError)}</p>}<h3>{t("CPU-Temperatur")}</h3>{snapshot.sensorsAt&&<p className="muted">{t("Letzter Sensorabruf:")}{" "}{new Date(snapshot.sensorsAt).toLocaleTimeString(locale())}</p>}<p className="info-box">{snapshot.cpuTemperatureIssue?t(snapshot.cpuTemperatureIssue):t("Erkannte Werte werden regelmäßig aktualisiert. Nicht verfügbare Sensoren liefern keinen Ersatzwert.")}</p><div className="hardware-detail-list">{snapshot.sensors.filter(s=>s.kind==="Temperature"&&/\/(intelcpu|amdcpu)\//.test(s.id)).map(s=><div key={s.id}><span>{t(s.name)}</span><strong>{s.value==null?t("Nicht verfügbar"):`${s.value.toLocaleString(locale(),{maximumFractionDigits:0})} °C`}</strong></div>)}</div></Dialog>;
}

export default function App() {
  const { update, undo, redo, run, toast, replace, setEditing: setEditingHistory } = useDeckActions();
  const history = useHistory();
  const profile = history.present;
  const saving = useSaving();
  const { requests, notifications } = useInbox();
  const { ready, connected, version, loadError, initError } = useDeckStatus();
  // Live host data: App reads only the few values it shows or decides on; the widgets read their own parts. Handlers
  // and effects that need more read the store at that moment instead of rendering App on every update.
  const store = useSnapshotStore();
  const gameRunning = useSnapshot((s) => !!s.game);
  const updateState = useSnapshot((s) => s.update);
  const oledActive = useSnapshot((s) => s.oledActive);
  // Timer widgets report when they run out whatever view or page is shown (timerAlarm.ts).
  useTimerAlarms();
  // Loading failed (unreadable profile or a failed start): no setup, tour or automatic profile change on top.
  const blocked = !!loadError || !!initError;
  const [modeState, setModeState] = useState<ModeState>({
    current: "standard",
    candidate: "standard",
    since: Date.now(),
  });
  const [manualActivity, setManualActivity] = useState<Mode | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  // Undo and Redo belong to the layout editor: its history starts when it opens and is dropped when it closes.
  useEffect(() => { setEditingHistory(editing); }, [editing, setEditingHistory]);
  // After a language change the interface is mounted again; the settings section it was made in stays open.
  const [reopen] = useState(takeReopen);
  const [panel, setPanel] = useState<Panel>(reopen ? "settings" : null);
  // Settings opened on a given section (tour, help links); the dialog is re-created when it changes.
  const [settingsTab, setSettingsTab] = useState(reopen ?? "");
  const [tourRun, setTourRun] = useState<TourRun | null>(null);
  // Small card top right: the tour offer after the setup, or what's new once after an update.
  const [hint, setHint] = useState<"tour" | "news" | null>(null);
  const [widgetId, setWidgetId] = useState("");
  const [requestKey, setRequestKey] = useState("");
  const dismissed = useRef(new Set<string>());
  const seenNotifications = useRef<Set<string> | null>(null);
  // Live preview from the background sliders in the settings (not saved until release).
  const [backgroundPreview, setBackgroundPreview] = useState<BackgroundPreview>(null);
  // Startup animation: once per app start; it waits for the dashboard and then dissolves into it.
  const [splash, setSplash] = useState(shouldShowSplash);
  // After a particle change in the settings the chosen particles fly over the settings for a moment
  // (no pointer events, nothing behind them changes). A new change restarts the preview.
  const [particlePreview, setParticlePreview] = useState(0);
  useEffect(() => {
    let timer = 0;
    const show = () => { setParticlePreview(Date.now()); window.clearTimeout(timer); timer = window.setTimeout(() => setParticlePreview(0), 3000); };
    window.addEventListener(particlePreviewEvent, show);
    return () => { window.removeEventListener(particlePreviewEvent, show); window.clearTimeout(timer); };
  }, []);
  useEffect(() => { if (ready) rememberSplashChoices(profile.settings.splash !== false, profile.settings.reducedMotion); }, [ready, profile.settings.splash, profile.settings.reducedMotion]);
  // Text grows with the window's pixel size (see autoTextScale); the user's font size multiplies on top.
  const [textScale, setTextScale] = useState(() => autoTextScale(window.innerWidth, window.innerHeight));
  const orientation = useOrientation(profile.settings.orientation);
  // PC actions in the menu bar (optional entries) ask first like the tiles do.
  const { start: startPower, dialog: powerDialog } = usePowerTiles();
  // "EmberDeck beenden" in the settings asks first (QuitDialog.tsx).
  const [quitAsk, setQuitAsk] = useState(false);
  // The large mixer shows the app choice of the mixer widget it was opened from (from the menu bar: the first one).
  const [audioFrom, setAudioFrom] = useState<string | null>(null);
  const startPowerRef = useRef(startPower);
  startPowerRef.current = startPower;
  useEffect(() => {
    const update = () => setTextScale(autoTextScale(window.innerWidth, window.innerHeight));
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  useEffect(() => {
    const listener = (event: Event) => setBackgroundPreview((event as CustomEvent<BackgroundPreview>).detail);
    window.addEventListener(backgroundPreviewEvent, listener);
    return () => window.removeEventListener(backgroundPreviewEvent, listener);
  }, []);
  const wallpaper = useRef<HTMLDivElement>(null);
  const [popup, setPopup] = useState<(typeof notifications)[number] | null>(
    null,
  );
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swallowTap = useRef(0);
  // Direction of the last page change, so the new page slides in from the matching side.
  const [pageSwipe, setPageSwipe] = useState<"next" | "prev" | undefined>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Editing session: undo begins with it, and "Verwerfen" restores the Start pages from its beginning (editSession.ts).
  const session = useEditSession(editing);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const edge = useRef<{ from: "top" | "bottom"; y: number } | null>(null);
  const mode = modeState.current;
  // Standby burn-in care: shift the content by a few pixels every minute and dim at night.
  const [standbyTick, setStandbyTick] = useState(() => new Date());
  useEffect(() => {
    // Minute tick: standby pixel shift, night dimming and the evening profile.
    if (mode !== "standby" && !profile.settings.evening?.enabled) return;
    setStandbyTick(new Date());
    const timer = setInterval(() => setStandbyTick(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [mode, profile.settings.evening?.enabled]);
  const standbyShift = mode === "standby" && !profile.settings.reducedMotion
    ? ({ "--shift-x": `${((standbyTick.getMinutes() * 7) % 13) - 6}px`, "--shift-y": `${((standbyTick.getMinutes() * 5) % 9) - 4}px` } as CSSProperties)
    : undefined;
  const nightDim = mode === "standby" && (standbyTick.getHours() >= 22 || standbyTick.getHours() < 7);
  // Background motion is CSS animation stepped at 24 frames per second (decorThrottle.ts): at the display's rate every
  // frame repainted and re-blurred the whole dashboard behind the glass cards (measured with 0.23 on a 3440 × 1440
  // window: renderer ~75 % and GPU ~75 % of a core; stepped ~18 % each). Paused while gaming, in standby and with
  // reduced motion, and by itself on battery and after a few minutes without input at the PC (useDecorAutoPause); while
  // paused or hidden the stepping stops completely.
  const decorAutoPause = useDecorAutoPause();
  const pageVisible = usePageVisible();
  const wallpaperPaused = mode === "gaming" || mode === "standby" || gameRunning || profile.settings.reducedMotion || decorAutoPause;
  const decorThrottle = useRef<DecorThrottle | null>(null);
  const decorPaused = useRef(wallpaperPaused);
  decorPaused.current = wallpaperPaused;
  useEffect(() => {
    const throttle = startDecorThrottle(24);
    throttle.setPaused(decorPaused.current);
    decorThrottle.current = throttle;
    return () => { decorThrottle.current = null; throttle.stop(); };
  }, []);
  useEffect(() => { decorThrottle.current?.setPaused(wallpaperPaused); }, [wallpaperPaused]);
  // Glass quality (glass.ts): a PC that keeps a low frame rate with the refraction gets simple glass, measured once
  // a few seconds after the start (not with opaque cards, which have no glass to lower).
  const opaqueCards = profile.settings.reducedTransparency;
  useEffect(() => {
    if (!ready || opaqueCards) return;
    const timer = window.setTimeout(() => void measureGlassQuality(), 6000);
    return () => window.clearTimeout(timer);
  }, [ready, opaqueCards]);
  const pages = profile.layouts[mode];
  const safePageIndex = Math.min(pageIndex, pages.length - 1);
  const page = pages[safePageIndex];
  // Stable handlers for the memoised grid and view pages (new functions on every render would render them again).
  const pageId = page.id;
  const onLayout = useCallback((widgets: Widget[]) => update((p) => { p.layouts[mode].find((x) => x.id === pageId)!.widgets = widgets; }), [update, mode, pageId]);
  const onOpenWidget = useCallback((widget: Widget) => {
    const kind = widget.kind;
    if (kind === "agents" && widget.config.agent === "claude") return setPanel("claude");
    setAudioFrom(kind === "mixer" ? widget.id : null);
    const panels = { media: "media", sensors: "hardware", mixer: "audio", shortcuts: "shortcuts",
      discord: "discord", agents: "agents", notifications: "notifications", limits: "agents", audiodevices: "audio",
      volume: "audio", controls: "audio" } as const;
    if (kind in panels) setPanel(panels[kind as keyof typeof panels]);
  }, []);
  const onOpenPanel = useCallback((next: string) => setPanel(next as Panel), []);
  // Menu bar: names only while all of them fit (dockFit.ts).
  const dockRef = useRef<HTMLDivElement>(null);
  const dockCompact = useDockIconsOnly(dockRef, `${editing}|${pages.length}|${profile.settings.dockItems.join()}|${profile.settings.language}|${profile.settings.fontScale}|${profile.settings.uiScale}`);
  const goToPage = (index: number) => {
    const next = Math.max(0, Math.min(pages.length - 1, index));
    if (next === safePageIndex) return;
    setPageSwipe(next > safePageIndex ? "next" : "prev");
    setPageIndex(next);
  };
  const addPage = () => {
    if (pages.length >= 12) return;
    update((p) => { p.layouts[mode].push({ id: uid(), name: t("Seite {v}", { v: p.layouts[mode].length + 1 }), widgets: [] }); });
    setPageSwipe("next"); setPageIndex(pages.length);
  };
  const removePage = () => {
    if (pages.length < 2) return;
    const index = safePageIndex;
    update((p) => { p.layouts[mode].splice(index, 1); });
    setConfirmRemove(false); setPageSwipe("prev"); setPageIndex(Math.max(0, index - 1));
  };
  const widget = page.widgets.find((w) => w.id === widgetId);
  const activeRequest = requests.find((r) => r.key === requestKey);
  const pending = requests.filter((r) => !r.stale).length;
  // The automatic Discord view needs the voice state, so the host keeps checking it while that rule can apply.
  useDemand("discord", discordForAutoMode(profile.settings));
  // Home Assistant: the host sends only the entities widgets show (and the calendars).
  useHaWatch(profile);
  useEffect(() => {
    if (editing) return;
    if (!profile.settings.autoMode) { if (manualActivity !== null) setManualActivity(null); return; }
    // On every host update, without rendering App for it (nextMode returns the same state while nothing changes).
    const evaluate = () => {
      const snapshot = store.get();
      const activity = detectMode(snapshot, profile.settings);
      if (manualActivity === activity) return;
      if (manualActivity !== null) setManualActivity(null);
      setModeState(state => nextMode(state, snapshot, profile.settings, Date.now()));
    };
    evaluate();
    // A view's own time window starts and ends without a host update: check again every half minute while one is set.
    const timer = hasTimeTrigger(profile.settings.modeRules?.triggers) ? window.setInterval(evaluate, 30_000) : undefined;
    const unsubscribe = store.subscribe(evaluate);
    return () => { unsubscribe(); if (timer !== undefined) window.clearInterval(timer); };
  }, [store, profile.settings, editing, manualActivity]);
  useEffect(() => {
    setPageIndex(0); setPageSwipe(undefined);
  }, [mode]);
  // Standby option "Auch OLED-Schutz einschalten": once per standby phase, and only while nothing plays or runs full
  // screen (oled.ts). Any input ends it (exitOnInput), which also ends the idle time and so the standby phase.
  const standbyOled = useRef(false);
  useEffect(() => {
    if (mode !== "standby") { standbyOled.current = false; return; }
    const check = () => {
      const snapshot = store.get();
      if (standbyOled.current || !standbyOledAllowed(mode, snapshot, profile.settings)) return;
      const { target, tile } = oledTarget(profile, snapshot);
      if (!target) return;
      standbyOled.current = true;
      void run("oled.toggle", { id: target.id, key: tile?.config.hotkey ?? 79, exitOnInput: true });
    };
    check();
    return store.subscribe(check);
  }, [mode, store, profile, run]);
  useEffect(() => {
    const next = requests.find(
      (request) => !request.stale && !dismissed.current.has(request.key),
    );
    if (next && !requestKey) setRequestKey(next.key);
    if (requestKey && !requests.some((r) => r.key === requestKey))
      setRequestKey("");
  }, [requests, requestKey]);
  useEffect(() => {
    if (!ready) return;
    // Only ids never seen before count as new; deleting the newest entry must not
    // re-announce the next older one.
    if (seenNotifications.current === null) {
      seenNotifications.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const seen = seenNotifications.current;
    const item = notifications.find((n) => !seen.has(n.id));
    notifications.forEach((n) => seen.add(n.id));
    if (!item) return;
    if (
      // Urgent household alerts from Home Assistant break through "Nicht stören".
      (profile.settings.dnd && !(item.source === "Home Assistant" && item.priority === "high") && item.source !== "Timer") ||
      (item.source !== "Timer" && !profile.settings.notificationSources.includes(item.source))
    )
      return;
    setPopup(item);
    if (profile.settings.sound) void run("notification.sound");
  }, [notifications, ready, profile.settings, run]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select")
      )
        return;
      if (editing && event.ctrlKey && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
      if (editing && event.ctrlKey && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      }
      if (event.key === "Escape" && !panel && !widgetId && !requestKey)
        setEditing(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editing, undo, redo, panel, widgetId, requestKey]);
  const selectMode = (value: Mode) => {
    setModeState({ current: value, candidate: value, since: Date.now() });
    setManualActivity(detectMode(store.get(), profile.settings));
    setEditing(false);
  };
  /* ---------- first run, tour, what's new, updates ---------- */
  const setupOpen = ready && !blocked && needsSetup(profile);
  // Updates, never over the setup, the tour, another card or edit mode. Mode "auto": countdown, then the host
  // installs (not while a game runs; "Später" waits 6 hours; after a failed attempt only the notice, and a version whose
  // update did not arrive is never tried again by itself). Mode "manual" (and copies that cannot update themselves): notice once per version until "Später".
  const updateMode = updateModeOf(profile.settings);
  const [updateLater, setUpdateLater] = useState(0);
  const calm = !setupOpen && !tourRun && hint === null && !editing;
  // Mode "auto" also waits until a release is 24 hours old, skips a version whose update failed and, for all users,
  // starts only while someone is at the PC (autoUpdateReady); the notice then says why it waits. Only whether someone
  // used the PC in the last two minutes is read: the idle seconds themselves would render App on every host update.
  const present = useSnapshot((s) => s.activity ? s.activity.idleSeconds < autoUpdatePresentSeconds : undefined);
  const autoUpdate = calm && autoUpdateReady(updateState, { mode: updateMode, game: gameRunning, laterUntil: updateLater, idleSeconds: present === undefined ? undefined : present ? 0 : autoUpdatePresentSeconds, now: Date.now() });
  const updateNotice = calm && !autoUpdate && updateMode !== "off" && updateAvailable(updateState)
    && (updateMode === "manual" || !updateState.canInstall || !!updateState.error || updateFailed(updateState) || autoUpdateWaitingUntil(updateState, updateMode, Date.now()) !== null)
    && updateState.latest !== profile.settings.updateSkip;
  // "automatic": the host checks for a game once more right before the installer starts.
  const installUpdate = useCallback(() => void run("update.install", { automatic: true }), [run]);
  useEffect(() => {
    if (ready && !blocked && !setupOpen && !tourRun && hint === null && showWhatsNew(profile, version) && releaseFor(version)) setHint("news");
    // Only when the app is ready or the version is known; later profile edits must not re-open it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, version, setupOpen]);
  // Re-running the setup: the profile as it is now is saved as a profile slot first (and kept in memory, so
  // "Abbrechen" can restore it). If saving the slot fails, the setup does not open.
  const rerunBackup = useRef<typeof profile | null>(null);
  const startRerun = async () => {
    setPanel(null); setSettingsTab("");
    const backup = structuredClone(profile);
    if (backup.settings.onboarding) backup.settings.onboarding = { ...backup.settings.onboarding, step: undefined, rerun: undefined, apply: undefined, setup: backup.settings.onboarding.setup ?? "done" };
    const saved = await run("profiles.create", { name: t("Vor der Einrichtung {value}", { value: new Date().toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) }), profile: backup, auto: true });
    if (!saved) return;
    rerunBackup.current = backup;
    update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "welcome", path: "custom", rerun: true, apply: undefined }; });
  };
  const cancelRerun = () => {
    const backup = rerunBackup.current;
    rerunBackup.current = null;
    if (backup) { replace(backup); toast(t("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.")); }
    else update((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: "done", step: undefined, rerun: undefined, apply: undefined }; });
  };
  const markSeen = () => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, seenVersion: version }; });
  // Invitation to the community server (onboarding/community.ts): once, days after the setup, never to a member, and
  // never in a session that already showed the setup, the tour or what's new; at the earliest two minutes after start.
  const community = profile.settings.onboarding?.community;
  const discordMember = useSnapshot((s) => s.discord?.community);
  const [startedAt] = useState(Date.now);
  const [busySession, setBusySession] = useState(false);
  useEffect(() => { if (setupOpen || tourRun || hint !== null) setBusySession(true); }, [setupOpen, tourRun, hint]);
  useEffect(() => {
    if (!ready || blocked || setupOpen || editing) return;
    const next = communityProgress(community, Date.now(), discordMember);
    if (next) update((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: next }; }, { history: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, blocked, setupOpen, editing, community?.since, community?.done, discordMember]);
  const now = Date.now();
  const communityNotice = calm && !autoUpdate && !updateNotice && !busySession && now - startedAt > 120_000
    && communityOfferDue(profile.settings.onboarding, now, discordMember);
  const setCommunity = (change: typeof communityDone) => update((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: change(p.settings.onboarding?.community) }; });
  // The quiet answer of each hint card (its first button, also Escape inside the card, HintCard.tsx).
  const declineTour = () => { setHint(null); update((p) => { p.settings.onboarding = { ...p.settings.onboarding, tour: { done: p.settings.onboarding?.tour?.done ?? [], dismissed: true } }; }); toast(t("Die Tour findest du unter Einstellungen → Hilfe & Info.")); };
  const closeNews = () => { setHint(null); markSeen(); };
  const skipUpdate = () => update((p) => { p.settings.updateSkip = updateState?.latest ?? undefined; });
  const communityLaterStep = () => { const last = community?.later !== undefined; setCommunity((c) => communityLater(c, Date.now())); if (!last) toast(t("EmberDeck fragt in zwei Wochen noch ein letztes Mal.")); };
  const openSettings = (tab: string) => { setSettingsTab(tab); setPanel("settings"); };
  // Widgets and dialogs ask for a settings section (e.g. the Home Assistant guide) through a window event.
  useEffect(() => {
    const open = (e: Event) => { const tab = (e as CustomEvent<unknown>).detail; if (typeof tab === "string") openSettings(tab); };
    window.addEventListener(openSettingsEvent, open);
    return () => window.removeEventListener(openSettingsEvent, open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Guide pages for the optional integrations (Discord, Home Assistant, SteamGridDB), opened from anywhere.
  const [guide, setGuide] = useState<GuidePageTopic | null>(null);
  useEffect(() => {
    const open = (e: Event) => { const topic = (e as CustomEvent<unknown>).detail; if (topic === "discord" || topic === "ha" || topic === "steamgriddb") setGuide(topic); };
    window.addEventListener(openGuideEvent, open);
    return () => window.removeEventListener(openGuideEvent, open);
  }, []);
  const tourAction = useCallback((action: TourAction) => {
    if (action === "start") { setPanel(null); if (mode !== "standard") selectMode("standard"); }
    if (action === "edit") { setPanel(null); if (mode !== "standard") selectMode("standard"); setEditing(true); }
    if (action === "leave-edit") setEditing(false);
    if (action === "settings") openSettings("");
    if (action === "settings-themes") openSettings("themes");
    if (action === "settings-help") { setEditing(false); openSettings("help"); }
    if (action === "settings-integrations") { setEditing(false); openSettings("integrations"); }
    if (action === "close-dialogs") { setPanel(null); setSettingsTab(""); }
    if (action === "views") setPanel("views");
    if (action === "mode-discord" || action === "mode-media") { setPanel(null); setSettingsTab(""); setEditing(false); selectMode(action === "mode-discord" ? "discord" : "media"); }
    if (action === "start") setEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  const startTour = (ids?: string[]) => {
    const all = chaptersFor(profile, store.get());
    const list = ids ? ids.map(chapterById).filter((c): c is NonNullable<typeof c> => !!c) : all;
    if (!list.length) return;
    const resume = profile.settings.onboarding?.tour?.resume;
    const at = !ids || !resume ? 0 : Math.max(0, list.findIndex((c) => c.id === resume.chapter));
    setPanel(null); setSettingsTab(""); setHint(null); setEditing(false);
    setTourRun({ chapters: list, chapter: at, step: resume && list[at]?.id === resume.chapter ? Math.min(resume.step, list[at].steps.length - 1) : 0 });
  };
  // What's new as a tour (onboarding/newsTour.ts): from the version seen last up to this one, or this version alone.
  const newsChapter = version ? newsTour(profile.settings.onboarding?.seenVersion, version) : null;
  const startNewsTour = (chapter: TourChapter) => {
    setPanel(null); setSettingsTab(""); setHint(null); setEditing(false);
    setTourRun({ chapters: [chapter], chapter: 0, step: 0 });
  };
  const saveTour = (doneIds: string[], resume?: { chapter: string; step: number }) => update((p) => {
    const tour = p.settings.onboarding?.tour ?? { done: [] };
    p.settings.onboarding = { ...p.settings.onboarding, tour: { done: [...new Set([...tour.done, ...doneIds])].slice(-30), dismissed: tour.dismissed, resume } };
  });
  // The what's-new tour leaves the regular tour's progress alone: its chapter "news-<version>" is no chapter name of
  // the regular tour, and saving it would make the stored onboarding state invalid (which then drops all of it).
  const isNewsRun = (run: TourRun | null) => !!run?.chapters.length && run.chapters.every((c) => isNewsChapter(c.id));
  // Global hotkeys: the host registers the bindings and reports each press; what happens is decided here.
  const hotkeySettings = profile.settings.hotkeys;
  const hotkeyKey = JSON.stringify(hotkeySettings?.enabled ? hotkeySettings.bindings : {});
  useEffect(() => {
    if (!ready || !nativeAvailable()) return;
    // A refusal is logged by the host ("command"); the shortcut settings then keep the last status they know.
    void call<Record<string, string>>("hotkeys.set", { bindings: JSON.parse(hotkeyKey) }).then(setHotkeyStatus).catch(() => undefined);
  }, [ready, hotkeyKey]);
  const onHotkey = useRef<(action: string) => void>(() => undefined);
  onHotkey.current = (action) => {
    const snapshot = store.get();
    const send = (method: string, args?: unknown) => void run(method, args);
    const views: Record<string, Mode> = { viewStandard: "standard", viewGaming: "gaming", viewMedia: "media", viewDiscord: "discord", viewDevelopment: "development", viewStandby: "standby" };
    if (views[action]) return selectMode(views[action]);
    switch (action) {
      case "micMute": {
        // Default and call microphone together (mixer.ts), like the tile.
        const mics = microphones(snapshot.audio?.devices);
        if (mics.devices.length) for (const args of micMuteCalls(mics.devices, !mics.muted)) send("audio.set", args);
        else toast(t("Kein Mikrofon gefunden."));
        return;
      }
      case "dnd": return update((p) => { p.settings.dnd = !p.settings.dnd; });
      case "oled": {
        // Same target as the OLED tile: the configured monitor, otherwise the only other one.
        const { target, tile } = oledTarget(profile, snapshot);
        if (!snapshot.oledActive && !target) return toast(t("OLED-Schutz: kein Zielmonitor."));
        return send("oled.toggle", { id: target?.id, key: tile?.config.hotkey ?? 79, exitOnInput: tile?.config.exitOnInput ?? false });
      }
      case "mediaToggle": return send("media.control", { action: "toggle" });
      case "mediaNext": return send("media.control", { action: "next" });
      case "mediaPrevious": return send("media.control", { action: "previous" });
      case "discordMute": return send("discord.action", { action: "mute" });
      case "discordDeafen": return send("discord.action", { action: "deafen" });
      case "nextView": return selectMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
      case "toggleWindow": return send("window.toggle");
      case "lock": return send("power.action", { action: "lock" });
      case "displayOff": return send("power.action", { action: "displayoff" });
      case "sleepTimer":
        if (snapshot.sleepTimer?.active) { send("sleep.cancel"); toast(t("Sleep-Timer beendet.")); }
        else void run("sleep.start", { mode: "time", minutes: 30, fade: 60 }).then((r) => { if (r) toast(t("Die Musik stoppt in {n} Minuten.", { n: 30 })); });
        return;
      case "powerPlanNext":
        void run<{ active: string | null; plans: { id: string; name: string }[] }>("power.plans").then((state) => {
          if (!state?.plans.length) return toast(t("Keine Energiepläne"));
          const next = state.plans[(state.plans.findIndex((p) => p.id === state.active) + 1) % state.plans.length];
          void run("power.setPlan", { id: next.id }).then((r) => { if (r) toast(t("Energiesparplan: {name}", { name: next.name })); });
        });
        return;
    }
  };
  useEffect(() => subscribe<{ action: string }>("hotkey", ({ action }) => onHotkey.current(action)), []);
  // Buttons from the widget builder and long presses run the same actions as the hotkeys.
  useEffect(() => {
    // A tap on the deck locks only after the confirmation (the global hotkey stays immediate, like Win+L).
    const listener = (event: Event) => {
      const action = (event as CustomEvent<string>).detail;
      if (action === "lock") startPowerRef.current("lock"); else onHotkey.current(action);
    };
    window.addEventListener("emberdeck:action", listener);
    return () => window.removeEventListener("emberdeck:action", listener);
  }, []);
  useAudioProfileForMode(mode);
  // Panel brightness per view (DDC/CI), set once when the view changes.
  const brightnessKey = useRef("");
  const dashboardMonitor = useSnapshot((s) => s.monitors.find((m) => m.deviceName === s.dashboardDeviceName)?.id);
  const viewBrightness = profile.settings.viewBrightness?.[mode];
  useEffect(() => {
    if (!ready || viewBrightness === undefined || !dashboardMonitor || !nativeAvailable()) return;
    const key = `${mode}:${viewBrightness}:${dashboardMonitor}`;
    if (brightnessKey.current === key) return;
    brightnessKey.current = key;
    void call("display.brightness", { id: dashboardMonitor, value: viewBrightness })
      .catch(() => toast(t("Das Display nimmt keine Helligkeit per DDC/CI an.")));
  }, [ready, mode, viewBrightness, dashboardMonitor, toast]);
  const closeRequest = () => {
    if (requestKey) dismissed.current.add(requestKey);
    setRequestKey("");
  };
  // The view's own theme if it has one, otherwise the normal settings; slider previews apply on top.
  const look = appearanceFor(profile.settings, mode);
  const wall = { ...look, ...backgroundPreview?.values };
  // Evening profile: dim the wallpaper inside the configured hours (not while previewing a slider).
  const evening = profile.settings.evening;
  const hour = standbyTick.getHours();
  const inEvening = !!evening?.enabled && !backgroundPreview && (evening.from <= evening.to ? hour >= evening.from && hour < evening.to : hour >= evening.from || hour < evening.to);
  if (inEvening) wall.backgroundBrightness = wall.backgroundBrightness * evening!.brightness;
  // Automatic accent: the album cover while music plays, otherwise the running game's artwork.
  const accentArt = useSnapshot((s) => (s.media?.available && s.media.playing ? s.media.cover : null) ?? s.game?.artwork ?? null);
  const dynamicColor = useImageColor(profile.settings.autoAccent ? accentArt : null);
  // The style: palette (light/dark), scene, mascot, particles and feedback, with the person's adjustments.
  const decor = resolveDecor(look.style, look.decor);
  const scheme = decor.scheme;
  const palette = decor.pack.palettes[scheme];
  // A light theme needs a darker accent, a dark one a brighter accent; an own choice is adjusted, not replaced.
  const accent = readableAccent(dynamicColor ?? look.accent, scheme);
  // Classic motifs mix the accent into the style's base colours (Ember dark: the original values).
  const wallBase = palette?.wall ?? ["#b1b8c5", "#293345", "#17202e", "#0b111c"];
  const paletteKey = JSON.stringify(paletteVars(decor.pack, scheme));
  const colors = profile.settings.colors;
  const own = colors?.enabled ? colors : undefined;
  useLayoutEffect(() => {
    // Before paint and on the root element, so every layer (dialogs, banners, the boot screen) follows the theme.
    const root = document.documentElement;
    for (const name of [...root.style].filter((n) => n.startsWith("--tc-"))) root.style.removeProperty(name);
    for (const [name, value] of Object.entries(JSON.parse(paletteKey) as Record<string, string>)) root.style.setProperty(name, value);
    // Theme editor: an own tint and colour strength for the whole interface replace the theme's.
    if (colors?.enabled && colors.hue !== undefined) root.style.setProperty("--tc-nh", String(colors.hue));
    if (colors?.enabled && colors.chroma !== undefined) root.style.setProperty("--tc-nc", String(colors.chroma));
    root.style.colorScheme = scheme;
    root.dataset.scheme = scheme;
  }, [paletteKey, scheme, colors?.enabled, colors?.hue, colors?.chroma]);
  const fxLayer = useRef<HTMLDivElement>(null);
  useTouchFeedback(fxLayer, profile.settings.reducedMotion ? "off" : decor.feedback, decor.pack.glyph);
  const font = (name?: string) => name ? `"${name}", "Segoe UI Variable", "Segoe UI", sans-serif` : undefined;
  const theme = {
    "--accent": accent,
    // Labels on the accent (badges) stay readable when a light theme darkens it (WCAG AA, color.ts).
    "--accent-ink": inkOnAccent(accent),
    "--wall-a": `color-mix(in srgb, ${accent} ${(wall.backgroundTint*100).toFixed(1)}%, ${wallBase[0]})`,
    "--wall-b": `color-mix(in srgb, ${accent} 28%, ${wallBase[1]})`,
    "--wall-c": `color-mix(in srgb, ${accent} 12%, ${wallBase[2]})`,
    "--wall-base": wallBase[3],
    // Dimming darkens dark themes and lightens light ones.
    "--wall-dim-color": scheme === "light" ? wallBase[3] : "#000",
    "--wall-brightness": wall.backgroundBrightness,
    "--wall-dim": wall.backgroundDim,
    "--wall-blur": `${wall.backgroundBlur ?? 0}px`,
    // Blurred pictures get soft, see-through edges; a slight zoom keeps them outside the screen.
    "--wall-zoom": (wall.backgroundBlur ?? 0) > 0 ? 1.08 : 1,
    // 1.06: all text a touch larger than before 0.19.1 (feedback from small panels); the user's size multiplies on top.
    "--font-scale": Math.round(profile.settings.fontScale * textScale * 1.06 * 1000) / 1000,
    "--card-radius": `${look.radius}px`,
    "--card-gap": `${look.gap}px`,
    "--glass-opacity": look.transparency,
    "--font-family": font(look.fontFamily),
    "--clock-font": font(look.clockFont),
    ...(own?.card ? { "--user-card": own.card } : {}),
    ...(own?.window ? { "--user-window": own.window } : {}),
    ...(own?.particles ? { "--user-particles": own.particles } : {}),
  } as CSSProperties;
  const lastCover = useSnapshot((s) => s.media?.cover ?? s.mediaLast?.cover ?? null);
  const mediaCover = profile.settings.dynamicBackground && mode === "media" ? lastCover : null;
  const splashLayer = splash && <Splash ready={ready} enabled={!ready || profile.settings.splash !== false} onDone={() => setSplash(false)} />;
  if (!ready)
    return (<>
      <main className="boot">
        <BrandMark size={38} />
        <strong>EmberDeck</strong>
        <span>{t("Dein Dashboard wird vorbereitet …")}</span>
      </main>
      {splashLayer}
    </>);
  return (<>
    <div
      className={`app ${editing ? "is-editing" : ""} ${profile.settings.reducedTransparency ? "reduce-transparency" : ""} ${profile.settings.reducedMotion ? "reduce-motion" : ""} ${backgroundPreview?.hideUi ? "previewing-background" : ""} ${wallpaperPaused ? "fx-paused" : ""} ${gameRunning ? "game-running" : ""}`}
      style={theme}
      data-cards={look.cardStyle ?? "glass"}
      data-card-color={own?.card ? "" : undefined}
      data-window-color={own?.window ? "" : undefined}
      data-particle-color={own?.particles ? "" : undefined}
      data-style={decor.pack.id}
      data-scheme={scheme}
      data-decor={decor.cardDecor ? "on" : "off"}
      data-motion={decor.motion}
      // No automatic on-screen keyboard when a text field is touched: typing happens on the real keyboard.
      // Touch on the panel must not leave the mouse cursor here: the host moves it back to where the
      // real mouse was (see TouchCursorGuard).
      onPointerUpCapture={(event) => {
        // Fire and forget; nothing to show if it fails (the host logs a failed command itself).
        if (event.pointerType === "touch" && nativeAvailable()) void call("cursor.touch").catch(() => undefined);
      }}
      // Edge gestures: down from the top edge opens notifications, up from the dock opens the views. On the
      // root element, because a swipe from the very edge starts in the app's outer padding, outside the
      // workspace (Windows hands edge swipes to the full-screen window, see EdgeGestures in the host).
      onTouchStart={(event) => {
        const y = event.touches[0].clientY;
        edge.current = editing || panel || event.touches.length > 1 ? null : y <= 56 ? { from: "top", y } : y >= window.innerHeight - 110 ? { from: "bottom", y } : null;
      }}
      onTouchEnd={(event) => {
        const start = edge.current; edge.current = null;
        if (!start) return;
        const dy = event.changedTouches[0].clientY - start.y;
        if (start.from === "top" && dy > 60) setPanel("notifications");
        if (start.from === "bottom" && dy < -60) setPanel("views");
      }}
    >
      <div ref={wallpaper} className={`dashboard-wallpaper wall-motion ${wallpaperPaused ? "paused" : ""} ${mediaCover ? "has-cover" : ""}`}><StableWallpaper values={wall} paused={wallpaperPaused} hidden={!pageVisible} cover={mediaCover} scheme={scheme}/></div>
      <div className={`workspace ${nightDim ? "night-dim" : ""}`} data-view={mode} style={standbyShift} inert={setupOpen || undefined}>
        <div className="window-grip" title={t("Fenster verschieben")} onPointerDown={event => { if (event.button === 0 && event.pointerType === "mouse") void run("window.drag"); }} />
        {!connected && (
          <div className="connection-banner" role="status">
            {nativeAvailable()
              ? t("Windows-Daten sind veraltet. Verbindung wird geprüft.")
              : t("Browser-Vorschau · Windows-Host nicht verbunden. Keine Live-Daten.")}
          </div>
        )}
        <main
          className="dashboard"
          data-swipe={pageSwipe}
          // Swipe left/right between the pages of the Start view. It may start on a widget (most of a widget
          // is buttons); only controls that move sideways themselves are left alone. A recognised swipe
          // swallows the tap that would otherwise follow on the widget under the finger.
          onTouchStart={(event) => {
            if (editing || pages.length < 2 || event.touches.length > 1 ||
              (event.target instanceof Element && event.target.closest("input,select,textarea,[role=slider],.np-track,.ui-resizable-handle,.gaming-library-list,.np-strip-list,.scroll-x")))
              { touch.current = null; return; }
            touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          }}
          onTouchEnd={(event) => {
            if (!touch.current) return;
            const dx = event.changedTouches[0].clientX - touch.current.x,
              dy = event.changedTouches[0].clientY - touch.current.y;
            touch.current = null;
            if (Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * .6) return;
            swallowTap.current = Date.now();
            goToPage(safePageIndex + (dx < 0 ? 1 : -1));
          }}
          onClickCapture={(event) => {
            if (Date.now() - swallowTap.current < 450) { event.preventDefault(); event.stopPropagation(); swallowTap.current = 0; }
          }}
        >
          {mode !== "standard" && !editing ? <WidgetBoundary key={mode}><StableModePage mode={mode} onOpen={onOpenPanel} /></WidgetBoundary> : <>
          <StableWidgetGrid
            // A new raster (landscape 12 × 6 ↔ portrait 6 × 12) needs a fresh GridStack instance: reusing the old
            // one with the other column count ends in an endless collision loop inside GridStack.
            key={`${mode}:${page.id}:${orientation}`}
            page={page}
            editing={editing}
            gap={profile.settings.gap}
            columns={profile.settings.columns}
            orientation={orientation}
            onLayout={onLayout}
            onConfigure={setWidgetId}
            onOpenWidget={onOpenWidget}
          />
          {page.widgets.length === 0 && (
            <div className="empty-dashboard">
              <LayoutDashboard size={42} strokeWidth={1} />
              <h2>{t("Dein Platz für alles Wichtige.")}</h2>
              <p>{t("Füge Widgets hinzu und mach dieses Deck zu deinem.")}</p>
              <button
                className="primary-button"
                onClick={() => {
                  setEditing(true);
                  setPanel("library");
                }}
              >
                <Plus size={18} />
                {t("Erstes Widget hinzufügen")}</button>
              {pages.length > 1 && <button className="secondary-button" onClick={removePage}><Trash2 size={18} />{t("Seite löschen")}</button>}
            </div>
          )}
          </>}
        </main>
        {/* With more than one page: small dots between the dashboard and the dock (in the space of the dock's
            margin, so nothing moves). The current page is a short line. Swiping is the main way to switch. */}
        {pages.length>1&&(mode==="standard"||editing)&&<div className="page-dots" role="group" aria-label={t("Seiten")}>
          {pages.map((item,index)=><button key={item.id} className={index===safePageIndex?"active":""} aria-label={t("Seite {v}: {name}", { v: index+1, name: item.name })} aria-current={index===safePageIndex?"page":undefined} onClick={()=>goToPage(index)}/>)}
        </div>}
          <GlassSurface ref={dockRef} className={`top-actions deck-dock glass-container${dockCompact ? " icons-only" : ""}`} role="navigation" aria-label={t("Hauptaktionen")} data-tour="dock">
            {editing ? <>
              <span className={`save-status ${saving==="Nicht gespeichert"?"error":""}`}>{t(saving)}</span>
              <button className="touch-action" aria-label={t("Rückgängig")} disabled={!history.past.length} onClick={undo}><Undo2 size={22}/></button>
              <button className="touch-action" aria-label={t("Wiederholen")} disabled={!history.future.length} onClick={redo}><Redo2 size={22}/></button>
              {/* Back to the Start pages as they were when editing began (second tap within 3.5 s confirms). */}
              <button className={`touch-action ${confirmDiscard?"danger-action":""}`} aria-label={confirmDiscard?t("Alle Änderungen wirklich verwerfen"):t("Alle Änderungen dieser Bearbeitung verwerfen")}
                disabled={!session.changed} onClick={()=>{ if (!confirmDiscard) { setConfirmDiscard(true); window.setTimeout(()=>setConfirmDiscard(false),3500); return; } setConfirmDiscard(false); session.discard(); }}>
                <RotateCcw size={22}/><span>{confirmDiscard?t("Wirklich?"):t("Verwerfen")}</span></button>
              <button className="touch-action" data-tour="add-widget" aria-label={t("Widget hinzufügen")} onClick={()=>setPanel("library")}><Plus size={23}/><span>Widget</span></button>
              <button className="touch-action" aria-label={t("Seite hinzufügen")} disabled={pages.length>=12} onClick={addPage}><LayoutDashboard size={22}/><span>{t("Seite")}</span></button>
              {pages.length>1&&<button className={`touch-action ${confirmRemove?"danger-action":""}`} aria-label={confirmRemove?t("Seite wirklich löschen"):t("Seite löschen")}
                onClick={()=>{ if (page.widgets.length && !confirmRemove) { setConfirmRemove(true); window.setTimeout(()=>setConfirmRemove(false),3500); return; } removePage(); }}>
                <Trash2 size={22}/><span>{confirmRemove?t("Wirklich?"):t("Löschen")}</span></button>}
              <button className="touch-action primary-action" aria-label={t("Fertig")} onClick={()=>setEditing(false)}><Check size={23}/><span>{t("Fertig")}</span></button>
            </> : profile.settings.dockItems.map(item => {
              const icons = { views: LayoutDashboard, audio: Volume2, agents: Bot, notifications: Bell,
                settings: Settings2, media: Music2, discord: DiscordLogo, hardware: Activity, shortcuts: Gamepad2,
                lock: powerActions.lock.icon, sleep: powerActions.sleep.icon, restart: powerActions.restart.icon, shutdown: powerActions.shutdown.icon };
              const Icon = icons[item];
              const power = (dockPowerItems as readonly string[]).includes(item);
              return <button key={item} className={`touch-action${power ? ` dock-power power-${item}` : ""}`} aria-label={dockLabels[item]}
                aria-expanded={power ? undefined : panel === item} onClick={() => power ? startPower(item as typeof dockPowerItems[number]) : setPanel(item as Panel)}>
                <Icon size={23}/><span>{dockLabels[item]}</span>
                {item === "agents" && pending > 0 && <span className="badge">{pending}</span>}
                {item === "notifications" && notifications.some(n => !n.read) && <span className="unread-dot"/>}
                {/* Saving fails (full disk, rights): stays visible until a save works again, not only while editing. */}
                {item === "settings" && saving === "Nicht gespeichert" && <span className="badge save-failed" role="status" title={t("Nicht gespeichert")} aria-label={t("Nicht gespeichert")}>!</span>}
              </button>;
            })}
          </GlassSurface>
      </div>
      {/* Audio island: top centre on Start and Gaming. Not on Media and Standby (they show the player themselves), not
          on Development and Discord Stream (their card titles sit right under it), not while editing, and not on a
          Start page that already shows a media widget (it would only cover that widget's own controls). */}
      {profile.settings.audioIsland !== false && !["media", "standby", "development", "discord"].includes(mode) && !editing &&!(mode === "standard" && page.widgets.some((w) => w.kind === "media")) && <StableMediaIsland />}
      {/* Theme decoration over the dashboard (no pointer events), below every dialog. */}
      <div className="theme-front" aria-hidden="true">
        {!profile.settings.reducedMotion && <Particles type={decor.particles} amount={decor.amount} scheme={scheme} />}
        {decor.mascot && <Mascots style={decor.pack.id} />}
      </div>
      <div ref={fxLayer} className="fx-layer" data-style={decor.pack.id} aria-hidden="true" />
      {panel==="views"&&<Dialog icon={<LayoutDashboard size={24}/>} title={t("Ansicht wählen")} subtitle={t("Deine Auswahl gilt bis sich deine Aktivität ändert.")} onClose={()=>setPanel(null)}><div className="view-choices">{modes.map(value=>{const Icon=modeIcons[value];return <button key={value} className={mode===value?"selected":""} onClick={()=>{selectMode(value);setPanel(null);}}><Icon size={30}/><span>{value==="standard"?t("Start"):modeLabels[value]}</span></button>;})}</div></Dialog>}
      {panel === "shortcuts" && <Dialog icon={<Zap size={24}/>} title={t("Alle Shortcuts")} onClose={() => setPanel(null)}><ShortcutsWidget expanded /></Dialog>}
      {panel==="hardware"&&<HardwareDialog onClose={()=>setPanel(null)} />}
      {panel==="media"&&<Dialog icon={<MediaAppIcon/>} title={t("Mediensteuerung")} onClose={()=>setPanel(null)}><MediaWidget expanded/></Dialog>}
      {panel === "settings" && (
        <SettingsDialog key={settingsTab} mode={mode} initialTab={settingsTab} onClose={() => { setPanel(null); setSettingsTab(""); }}
          help={<HelpPanel onOpenTab={(tab) => setSettingsTab(tab)} onStartTour={startTour}
            onNewsTour={() => { const chapter = newsTour(undefined, version); if (chapter) startNewsTour(chapter); }}
            onRerunSetup={() => void startRerun()} />}
          actions={
            <div className="settings-actions">
              <button onClick={() => { setPanel(null); if (mode !== "standard") selectMode("standard"); setEditing(true); }}><Pencil/>{t("Layout anpassen")}</button>
              <button onClick={() => setPanel("hardware")}><Activity/>{t("Sensorstatus")}</button>
              <button onClick={() => void run("window.minimize")}><Minimize2/>{t("Minimieren")}</button>
              <button onClick={() => setQuitAsk(true)}><X/>{t("EmberDeck beenden")}</button>
            </div>
          } />
      )}
      {panel === "library" && (
        <WidgetLibrary
          mode={mode}
          pageId={page.id}
          onClose={() => setPanel(null)}
          onPage={(index) => goToPage(index)}
        />
      )}
      {(panel === "agents" || panel === "claude") && <AgentCenter initialProvider={panel === "claude" ? "claude" : "codex"} onClose={() => setPanel(null)} />}
      {panel === "audio" && <AudioDialog onClose={() => { setPanel(null); setAudioFrom(null); }}
        selection={mixerSelection(Object.values(profile.layouts).flat().flatMap((pg) => pg.widgets), page.widgets, audioFrom)} />}
      {panel === "discord" && <DiscordDialog onClose={() => setPanel(null)} />}
      {panel === "discord-stream" && <DiscordDialog stream onClose={() => setPanel(null)} />}
      <StreamReturnButton />
      {panel === "notifications" && (
        <NotificationCenterDialog
          onClose={() => setPanel(null)}
          onRequest={setRequestKey}
        />
      )}
      {widget && (
        <WidgetSettings
          mode={mode}
          pageId={page.id}
          widget={widget}
          onClose={() => setWidgetId("")}
          onPage={(index) => goToPage(index)}
        />
      )}
      {activeRequest && (
        <RequestDialog
          key={activeRequest.key}
          request={activeRequest}
          onClose={closeRequest}
        />
      )}
      {pending > 0 && !activeRequest && (
        // A closed approval stays one tap away: a large pill at the top until it is answered.
        <button
          className="pending-float"
          onClick={() => setRequestKey(requests.find((r) => !r.stale)!.key)}
        >
          <ShieldAlert size={22} />
          <span><strong>{pending === 1 ? t("Freigabe wartet") : t("{pending} Freigaben warten", { pending: pending })}</strong>
            <small>{[...new Set(requests.filter((r) => !r.stale).map((r) => r.agent))].join(" · ")} {" "}{t("· Tippen zum Öffnen")}</small></span>
        </button>
      )}
      {particlePreview > 0 && !profile.settings.reducedMotion && decor.particles !== "none" && (
        <div key={particlePreview} className="particle-preview" aria-hidden="true">
          <Particles type={decor.particles} amount={decor.amount} scheme={scheme} />
        </div>
      )}
      <ToastHost />
      {popup && (
        <NotificationBanner
          key={popup.id}
          item={popup}
          seconds={profile.settings.popupSeconds}
          onHide={() => setPopup((current) => (current?.id === popup.id ? null : current))}
          onDelete={() => {
            setPopup((current) => (current?.id === popup.id ? null : current));
            deleteWithUndo(() => void run("notifications.delete", { id: popup.id }), toast);
          }}
          onOpen={() => {
            setPopup(null);
            setPanel("notifications");
          }}
        />
      )}
      {hint === "tour" && !tourRun && <HintCard label={t("Tour anbieten")} onDismiss={declineTour}>
        <h2>{t("Kurze Tour gefällig?")}</h2>
        <p>{t("In einer Minute zeigt EmberDeck dir Menüleiste, Seiten und das Bearbeiten von Widgets direkt auf dem Dashboard. Abbrechen geht jederzeit.")}</p>
        <div className="hint-card-actions">
          <button className="secondary-button" onClick={declineTour}>{t("Nein, danke")}</button>
          <button className="primary-button" onClick={() => startTour(firstTour)}>{t("Tour starten")}</button>
        </div>
      </HintCard>}
      {hint === "news" && !tourRun && !setupOpen && <HintCard label={t("Neu in Version {version}", { version: version })} onDismiss={closeNews}>
        <h2>{t("Neu in EmberDeck")}{" "}{version}</h2>
        <ul>{releaseFor(version)?.items.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul>
        {/* Versions that changed menus or added something to find offer a short, optional tour; fix releases do not. */}
        {newsChapter && <p className="muted">{t("Eine kurze Tour zeigt dir direkt auf dem Dashboard, wo das Neue zu finden ist.")}</p>}
        <div className="hint-card-actions">
          <button className="secondary-button" onClick={closeNews}>{t("Schließen")}</button>
          {newsChapter
            ? <>
              <button className="secondary-button" onClick={() => { setHint(null); markSeen(); openSettings("help"); }}>{t("Alle Neuerungen")}</button>
              <button className="primary-button" onClick={() => { setHint(null); markSeen(); startNewsTour(newsChapter); }}>{t("Neuheiten zeigen")}</button>
            </>
            : <button className="primary-button" onClick={() => { setHint(null); markSeen(); openSettings("help"); }}>{t("Mehr ansehen")}</button>}
        </div>
      </HintCard>}
      {autoUpdate && <AutoUpdateCard latest={updateState!.latest!} onInstall={installUpdate}
        onLater={() => { setUpdateLater(Date.now() + 6 * 3600_000); toast(t("Das Update wartet. EmberDeck fragt in 6 Stunden wieder.")); }} />}
      <UpdateScreen />
      {powerDialog}
      {quitAsk && <QuitDialog onClose={() => setQuitAsk(false)} />}
      {guide && <GuidePage topic={guide} onClose={() => setGuide(null)} />}
      {/* While OLED protection blacks out another monitor and no OLED tile is on screen, the way back is here. */}
      {oledNoticeVisible({ active: oledActive, editing, overlayOpen: panel !== null || !!widget || !!guide, mode,
        widgets: page.widgets, gamingQuick: profile.settings.pages?.gamingQuick ?? true }) && <div className="oled-banner" role="status">
        <span>{t("OLED-Schutz aktiv: Der andere Bildschirm ist schwarz.")}</span>
        <button className="secondary-button" onClick={() => void run("oled.toggle", {})}>{t("OLED-Schutz beenden")}</button>
      </div>}
      {updateNotice && <HintCard label={t("Update verfügbar")} onDismiss={skipUpdate}>
        <h2>{t("Update verfügbar")}</h2>
        <p>{t("EmberDeck {latest} ist da. Deine Einstellungen und Dashboards bleiben beim Aktualisieren erhalten.", { latest: updateState!.latest ?? "" })}</p>
        {autoUpdateNote(updateState, updateMode, Date.now(), gameRunning) && <p className="muted">{autoUpdateNote(updateState, updateMode, Date.now(), gameRunning)}</p>}
        <div className="hint-card-actions">
          <button className="secondary-button" onClick={skipUpdate}>{t("Später")}</button>
          <button className="secondary-button" onClick={() => openSettings("help")}>{t("Details")}</button>
          {updateState!.canInstall
            ? <button className="primary-button" onClick={() => void run("update.install")}>{t("Jetzt aktualisieren")}</button>
            : <button className="primary-button" onClick={() => void run("update.page")}>{t("Auf GitHub ansehen")}</button>}
        </div>
      </HintCard>}
      {communityNotice && <HintCard label={t("EmberDeck-Community auf Discord")} onDismiss={communityLaterStep}>
        <h2><DiscordLogo size={20} />{t("Komm in die EmberDeck-Community")}</h2>
        <p>{t("Auf dem EmberDeck-Server bei Discord stellst du Fragen, teilst Ideen, meldest Fehler und erfährst von neuen Versionen. Der Link bleibt unter Einstellungen → Hilfe & Info.")}</p>
        <div className="hint-card-actions">
          <button className="secondary-button" onClick={communityLaterStep}>
            {community?.later !== undefined ? t("Nein, danke") : t("Später")}</button>
          <button className="secondary-button" onClick={() => setCommunity(communityDone)}>{t("Bin schon dabei")}</button>
          <button className="primary-button" onClick={() => { setCommunity(communityDone); void run("system.open", { name: "community" }); }}>{t("Zum Discord-Server")}</button>
        </div>
      </HintCard>}
      {tourRun && <Tour run={tourRun} onAction={tourAction} onMove={setTourRun}
        onPause={(at, doneIds) => { setTourRun(null); tourAction("leave-edit"); tourAction("close-dialogs"); if (!isNewsRun(at)) saveTour(doneIds, { chapter: at.chapters[at.chapter].id, step: at.step }); toast(t("Tour pausiert. Weiter geht es unter Einstellungen → Hilfe & Info.")); }}
        onEnd={(doneIds) => { const news = isNewsRun(tourRun); setTourRun(null); tourAction("leave-edit"); tourAction("close-dialogs"); if (!news) saveTour(doneIds); if (doneIds.length && !news) toast(t("Tour beendet. Weitere Bereiche erklärt dir Einstellungen → Hilfe & Info.")); }} />}
      {setupOpen && <Setup onCancelRerun={cancelRerun} onFinish={(offerTour) => { rerunBackup.current = null; setPanel(null); setEditing(false); if (offerTour) setHint("tour"); }} />}
      {loadError && <LoadErrorDialog reason={loadError} />}
      {initError && !loadError && <InitErrorDialog reason={initError} />}
    </div>
    {splashLayer}
  </>);
}
