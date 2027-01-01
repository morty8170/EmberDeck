import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { LayoutDashboard, Plus, Trash2 } from "lucide-react";
import { useDeckActions, useDeckStatus, useInbox, useProfile, useSnapshot } from "./DeckContext";
import { call, nativeAvailable } from "./bridge";
import { preloadEditor, useOrientation, WidgetGrid } from "./Grid";
import { useEditSession } from "./editSession";
import { pageColumns } from "./gridUnit";
import { changePage, panelTarget, withShortcutsCard, withWidgetConfig, type LayoutTarget } from "./layoutTarget";
import { ConfirmDialog } from "./ConfirmDialog";
import { widgetCatalog } from "./profile";
import { defaultFontScale, deviceFontScale, deviceIslandOn, resolveDeviceLayout, shownDeviceLayout } from "./deviceLayouts";
import { viewportForm, type DeviceInfo } from "./remote/device";
import { DeviceModePage } from "./remote/DeviceViews";
import { layoutOrientation } from "./remote/orientation";
import { LazyDeviceCenter, LazyPairDialog } from "./devices/lazy";
import { openStudioAt } from "./devices/studio/openAt";
import { useDeviceCenter } from "./devices/useDeviceCenter";
import { openPairing } from "./devices/openDeviceCenter";
import { wishStudioAt } from "./devices/studio/openAt";
import { wishCenterAt } from "./agents/centerPlace";
import type { RemoteStatus } from "./commands";
import { EditTargetDialog } from "./shell/EditTargetDialog";
import { editTarget, type EditTarget } from "./shell/editTarget";
import { hostRole } from "./transport";
import { WidgetSettings } from "./dialogs";
import {Wallpaper} from "./Wallpaper";
import {usePageVisible} from "./featureHooks";
import {Mascots, Particles, useTouchFeedback} from "./ThemeArt";
import {BrandMark, Splash, rememberSplashChoices, shouldShowSplash} from "./Splash";
import {MediaIsland} from "./NowPlaying";
import { lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";
import {firstTourFor, studioPlaces, type TourAction} from "./onboarding/tourChapters";
import {newsTour} from "./onboarding/newsTour";
import {needsSetup} from "./onboarding/state";
import {AutoUpdateCard, UpdateScreen} from "./onboarding/Updates";
import {InitErrorDialog, LoadErrorDialog} from "./onboarding/Recovery";
import {WidgetBoundary} from "./ErrorBoundary";
import "./onboarding/setup.css";
import { RequestDialog, StreamReturnButton } from "./AgentDialogs";
import { useAudioProfileForMode } from "./AudioProfilesPanel";
import { useTimerAlarms } from "./timerAlarm";
import { modes, type Mode, type Page, type Widget, type WidgetKind } from "./types";
import { usePowerTiles } from "./PowerWidget";
import { useHaWatch } from "./haInterest";
import { oledNoticeVisible } from "./oled";
import { leaveLayersEvent } from "./overlayStack";
import { NotificationBanner, deleteWithUndo } from "./NotificationBanner";
import { t, takeReopen } from "./i18n";
import { GuidePages } from "./guidePages";
import { QuitDialog } from "./QuitDialog";
import { type Panel } from "./shell/panels";
import { openHardwareDetail } from "./widgets/hardware/detailTarget";
import { PanelDialogs } from "./shell/PanelDialogs";
import { settingsStart } from "./dialogs/settingsPlace";
import { ToastHost } from "./shell/ToastHost";
import { ClipAsk } from "./capture/ClipAsk";
import { useCaptureTrouble } from "./capture/shotAnswer";
import { TimerAlarmBanner } from "./TimerAlarmBanner";
import { overWallpaper } from "./shell/theme";
import { useThemeVars } from "./shell/useThemeVars";
import { useNativeLook } from "./shell/nativeLook";
import { ownBackground } from "./themes";
import { useEditorKeys, useHotkeys } from "./shell/useHotkeys";
import { nightDim, standbyDrift, standbyShift } from "./shell/display";
import { editStandbyEvent, standbyIsDark, standbyOf } from "./standby/standbyDesign";
import { classicPage } from "./standby/standbyTemplates";
import { standbyPages, standbyTarget } from "./standby/standbyTarget";
import type { StandbyNav } from "./standby/standbyNav";
import { thereAt } from "./hostClock";
// The PC's Standby – its page "Klassisch", the notice and way back over the others, its own background (black, gradient,
// photos, the album cover) – loaded the first time it shows, on the PC only.
import { PanelStandby, StandbyBackdrop, StandbyFoot, StandbyPhotoHint, StandbyStage } from "./standby/lazyStandby";
import { useGlassQuality, useStandbyClock, useStandbyOled, useTextScale, useViewBrightness } from "./shell/useDisplay";
import { useNotificationPopup, useReadNotices, useRemoteOpen, useRequestQueue } from "./shell/useHostEvents";
import { useAgreedSteps } from "./shell/useAgreedSteps";
import { useThemeStep } from "./shell/useThemeStep";
import { useAgentsRequest, useBackgroundPreview, useGuideRequest, useOpenRequest, useParticlePreview, useSettingsRequest, useWidgetSettingsRequest, useWindowEvent } from "./shell/useWindowEvents";
import { useAutoMode } from "./shell/useAutoMode";
import { useWallpaperPause } from "./shell/useWallpaperPause";
import { useCommunityOffer, useRemoteOffer, useUpdateOffer } from "./shell/useOffers";
import { CommunityCard, RemoteOfferCard, TourOfferCard, UpdateNoticeCard } from "./shell/HintCards";
import { ClaudeLimitsCard, useClaudeLimitsNotice } from "./shell/ClaudeLimitsNotice";
import { isNewsRun } from "./shell/tourRuns";
import { useSetupRerun, useTour } from "./shell/useTour";
import { useUsagePrompt } from "./usage/useUsagePrompt";
import { dotInSight, usePages } from "./shell/usePages";
import { editorKind, editWidgetEvent, type EditRequest } from "./editor/entrances";
import { LazyPanelEditor, LazyPanelShortcuts } from "./editor/lazyEditor";
import { useEdgeSwipe, usePageSwipe } from "./shell/useSwipes";
import { Dock } from "./shell/Dock";
import type { DockAsks } from "./shell/RequestNotice";
import { WindowGrip } from "./shell/WindowGrip";

// Render boundaries: these take stable props from App and read their live data themselves, so App rendering again
// (a profile change, a dialog) does not render the whole grid, and a host update does not render App at all.
const StableWidgetGrid = memo(WidgetGrid);
/** The fixed pages of the PC, fetched soon after the start so that changing to one is instant (ms). */
const PAGES_AFTER_MS = 1500;
const ModePage = lazyPart(notOnPhone("ModePages.tsx", () => import("./ModePages").then((m) => m.ModePage)));
const StableModePage = memo(ModePage);
const StableMediaIsland = memo(MediaIsland);
// A tablet's own audio island (remote/DeviceIsland.tsx), loaded there only, so the panel's start stays as it
// was. It is optional: while it loads, or should its file be missing, an empty slot keeps the strip's row (remote.css), so
// the cards do not jump when it arrives.
const StableDeviceIsland = memo(lazyPart(() => import("./remote/DeviceIsland").then((m) => m.DeviceIsland), { frame: () => <span className="device-island-slot" aria-hidden="true" hidden /> }));
const StableWallpaper = memo(Wallpaper);
/** The ground of the media view: loaded with it. */
const CoverRoom = lazyPart(() => import("./media/MediaRoom").then((m) => m.CoverRoom), { frame: () => null });

// Parts most starts never show load when they are first needed (lazyPart.tsx), which keeps the start bundle within
// its budget (bundleBudget.ts). "Handy & Tablet" and the pairing dialog do the same in devices/lazy.tsx.
// The setup (first run, or run again from the help): its layer covers the dashboard from the first moment and shows
// itself only for a slow load or a missing file. The PC's only: it refuses on a phone (notOnPhone.ts).
const Setup = lazyPart(notOnPhone("onboarding/Setup.tsx", () => import("./onboarding/Setup").then((m) => m.Setup)), {
  frame: (content, state) => <div className={`setup setup-pending ${state}`} role="dialog" aria-modal="true"
    aria-busy={state !== "failed"} aria-label={t("Einrichtung von EmberDeck")}>{content}</div>,
  failedActions: () => <SetupGiveUp />,
});
// The one-time question about the anonymous usage numbers (usage/ConsentDialog.tsx): only when the host says it is due,
// on the PC only. While it loads nothing shows; it draws its own dialog frame.
// A phone's notification as a message on the deck, and the sheet with their whole texts: only here on the PC.
const PhoneDesk = lazyPart(notOnPhone("phone/PhoneDesk.tsx", () => import("./phone/PhoneDesk").then((m) => m.PhoneDesk)));
const ConsentDialog = lazyPart(notOnPhone("usage/ConsentDialog.tsx", () => import("./usage/ConsentDialog").then((m) => m.ConsentDialog)));
// "Neu in EmberDeck" once after an update: the large card over the deck (onboarding/NewsSpotlight.tsx), the PC only.
/** The tour's card and spotlight, once a tour is started or continued. */
const Tour = lazyPart(notOnPhone("onboarding/Tour.tsx", () => import("./onboarding/Tour").then((m) => m.Tour)));
const NewsSpotlight = lazyPart(notOnPhone("onboarding/NewsSpotlight.tsx", () => import("./onboarding/NewsSpotlight").then((m) => m.NewsSpotlight)));
// Where a request that waits is said (shell/RequestNotice.tsx): the PC's alone. Should its file be missing, the number on "KI-Center"
// still says it, and that window has the request.
const RequestNotice = lazyPart(notOnPhone("shell/RequestNotice.tsx", () => import("./shell/RequestNotice").then((m) => m.RequestNotice)), { frame: () => null });
/** The Standby grid outside the editor never writes (normal use cannot move a widget). */
const noLayout = () => undefined;

/** The setup's file is missing: besides "Erneut versuchen" the way out, so the dashboard is never locked by it (also
 * over restarts). A first run is put off ("Später einrichten", it stays under Einstellungen → Hilfe & Info), a re-run is
 * cancelled; nothing of the setup ran, so nothing else needs to go back. */
function SetupGiveUp() {
  const { update } = useDeckActions();
  const rerun = !!useProfile().settings.onboarding?.rerun;
  return <button className="secondary-button" onClick={() => update((p) => {
    const o = p.settings.onboarding;
    p.settings.onboarding = { ...o, setup: o?.rerun ? "done" : "skipped", step: undefined, rerun: undefined, path: undefined, apply: undefined, usage: undefined, devicePreset: undefined,
      remoteDevice: undefined, remoteVia: undefined, pairedDevice: undefined, rerunBefore: undefined };
  })}>{rerun ? t("Abbrechen") : t("Später einrichten")}</button>;
}

/** What a phone's device sheet may change (remote/DeviceSheet.tsx): the page and the view shown. */
export interface DeviceNav {
  pages: Page[];
  pageIndex: number;
  goToPage: (index: number) => void;
  mode: Mode;
  selectMode: (mode: Mode) => void;
  /** The views this device may show (only Start without automatic views). */
  views: readonly Mode[];
}
/** A device's pages never change on the device itself (a write would be an edit). */
const ignoreWrite = () => undefined;
const emptyPage: Page = { id: "empty", name: "", widgets: [] };

/**
 * The dashboard. On a phone, a tablet or in the live preview of one (hostRole "remote"/"preview") it is the same
 * dashboard with the pages of the device's layout (resolveDeviceLayout) and nothing that sets up, edits or acts on the
 * PC: no setup, tour, update or hint cards, no recovery dialogs, no layout editor, no menu bar or PC dialogs (set up on
 * the PC, decisions A6/E13). `sheet` draws the device sheet over it (remote/RemoteApp.tsx). `stage`: the PC's phone and
 * tablet studio shows this page of the Start view on its stage and keeps it there; it arranges the cards itself, over it.
 */
export default function App({ sheet, deviceForm, stage = null }: { deviceForm?: DeviceInfo["form"]; sheet?: (nav: DeviceNav) => ReactNode; stage?: number | null } = {}) {
  const { run, toast, update, setEditing: setEditingHistory } = useDeckActions();
  const profile = useProfile();
  const { requests, notifications } = useInbox();
  const { ready, connected, version, loadError, initError } = useDeckStatus();
  // Chosen by the page's entry before the interface loaded; it does not change while the page runs.
  const [role] = useState(hostRole), device = role !== "panel";
  const form = viewportForm(window.innerWidth, window.innerHeight);
  const deviceLayout = device ? shownDeviceLayout(profile, form) : null;
  // Use the actual device even with an imported layout. A preview follows its own viewport.
  const islandOn = deviceIslandOn(deviceLayout, profile.settings.audioIsland, device ? deviceForm ?? form : undefined);
  // Live host data: App reads only the few values it shows or decides on; the widgets read their own parts. Handlers
  // and effects that need more read the store at that moment instead of rendering App on every update.
  const gameRunning = useSnapshot((s) => !!s.game);
  const oledActive = useSnapshot((s) => s.oledActive);
  // Timer widgets report when they run out whatever view or page is shown (timerAlarm.ts).
  useTimerAlarms();
  useThemeStep();
  useAgreedSteps();
  // Loading failed (unreadable profile or a failed start): no setup, tour or automatic profile change on top.
  const blocked = !!loadError || !!initError;
  const [editing, setEditing] = useState(false);
  // What the panel's layout editor edits: the Start pages, or the Standby page ("Anpassen" in Einstellungen → Feste
  // Seiten → Standby, never from the Standby view itself). Back to Start whenever the editor closes.
  const [editView, setEditView] = useState<"standard" | "standby">("standard");
  // Undo and Redo belong to the layout editor: its history starts when it opens and is dropped when it closes.
  // A widget in an editor of its own (editor/, "Widget bearbeiten"): its steps are kept the same way. Opened out of the
  // layout editor the history goes on, and the editor counts its own (ownSteps.ts).
  const [work, setWork] = useState<EditRequest | null>(null), arranging = editing || !!work;
  useEffect(() => { setEditingHistory(arranging); }, [arranging, setEditingHistory]);
  // On the studio's stage: the Start view on the page it asks for, whatever the automatic views would do now.
  const onStage = device && stage !== null;
  // The view shown and the automatic change between views, also by time window (shell/useAutoMode.ts). A device layout
  // can turn the automatic views off for its device: only Start is left then, also on a device that stands on another one
  // (the PC no longer answers their cards, RemoteDashboard.Views.cs).
  const autoViews = deviceLayout?.autoViews !== false;
  const viewSettings = useMemo(() => autoViews ? profile.settings : { ...profile.settings, autoMode: false }, [profile.settings, autoViews]);
  const { mode: ownMode, selectMode: showMode, keepView } = useAutoMode(viewSettings, arranging || onStage);
  const mode: Mode = onStage || !autoViews ? "standard" : ownMode;
  // After a language change the interface is mounted again; the settings section it was made in stays open.
  const [reopen] = useState(takeReopen);
  // The open dialog, with the group of the shortcuts card whose "Alle" opened it. Every other way to a dialog – menu bar,
  // hotkeys, from one dialog to the next, closing – goes through setPanel, which knows no group: it never outlives its dialog.
  // The same for `fromStudio`: settings that a link in the dialog "Handy & Tablet" opened, which stays open below them.
  const [{ panel, card: openedFrom, fromStudio }, setOpenPanel] = useState<{ panel: Panel; card?: Widget["config"]; fromStudio?: boolean }>({ panel: reopen ? "settings" : null });
  const setPanel = useCallback((next: Panel) => setOpenPanel((open) => open.panel === next && !open.card ? open : { panel: next }), []);
  // Settings opened on a given section (tour, help links); the dialog is re-created when it changes.
  const [settingsTab, setSettingsTab] = useState(reopen ?? "");
  const [widgetId, setWidgetId] = useState("");
  const [removeCandidate, askRemoveWidget] = useState<Widget | null>(null);
  // "Handy & Tablet" (devices/useDeviceCenter.ts): the window's main view with the usage "devices", else a dialog; its
  // window events and the pairing work from anywhere on the PC.
  // Opening it as a dialog ends the layout editor first: it arranges pages too, and only one may record the history
  // (DeckActions.setEditing).
  const center = useDeviceCenter({ active: !device, openDialog: () => { setEditing(false); setPanel("devices"); },
    showMain: () => { setPanel(null); setWidgetId(""); setEditing(false); } });
  // Setup, tour, what's new, updates and the hint cards belong to the PC; a device never shows them.
  const setupOpen = !device && ready && !blocked && needsSetup(profile);
  // Under the setup "Handy & Tablet" never shows (the setup's step "So sieht es aus" has the one live preview): not as the
  // main view, not as a dialog, and no pairing dialog beside the setup's own pairing step.
  const centerMain = center.main && !editing && !setupOpen;
  // The usage became "devices" while the dialog "Handy & Tablet" was open: the main view takes over in the same render
  // (one preview at a time), and the dialog's state is cleared after it, also that of one below the settings.
  const shownPanel: Panel = (center.main || setupOpen) && panel === "devices" ? null : panel;
  useEffect(() => {
    if (center.main || setupOpen) setOpenPanel((open) => open.panel === "devices" ? { panel: null } : open.fromStudio ? { ...open, fromStudio: false } : open);
  }, [center.main, setupOpen, panel]);
  const closePairing = center.closePairing;
  useEffect(() => { if (setupOpen && center.pairing) closePairing(); }, [setupOpen, center.pairing, closePairing]);
  // Live preview from the background sliders in the settings (shell/useWindowEvents.ts).
  const backgroundPreview = useBackgroundPreview();
  // Startup animation: once per app start; it waits for the dashboard and then dissolves into it.
  const [splash, setSplash] = useState(shouldShowSplash);
  // Particles fly over the settings for a moment after a particle change (shell/useWindowEvents.ts).
  const particlePreview = useParticlePreview();
  useEffect(() => { if (ready) rememberSplashChoices(profile.settings.splash !== false, profile.settings.reducedMotion); }, [ready, profile.settings.splash, profile.settings.reducedMotion]);
  // Text grows with the window's pixel size; the user's font size multiplies on top (shell/useDisplay.ts), on a device
  // also the layout's text size.
  const textScale = useTextScale() * (deviceLayout ? deviceFontScale(deviceLayout) : 1);
  // A device follows its layout's orientation ("Automatisch" without a choice), never the panel's (remote/orientation.ts).
  const orientation = useOrientation(deviceLayout ? layoutOrientation(deviceLayout) : profile.settings.orientation);
  // A device draws every column of a page's raster: a page made in the 6-column setting looks the same in twelve.
  const columns = deviceLayout ? 24 : profile.settings.columns;
  // PC actions in the menu bar (optional entries) ask first like the tiles do.
  const { start: startPower, dialog: powerDialog } = usePowerTiles();
  // "EmberDeck beenden" in the settings asks first (QuitDialog.tsx).
  const [quitAsk, setQuitAsk] = useState(false);
  // The large mixer shows the app choice of the mixer widget it was opened from (from the menu bar: the first one).
  const [audioFrom, setAudioFrom] = useState<string | null>(null);
  const wallpaper = useRef<HTMLDivElement>(null);
  // The layout editor works on a layout target (layoutTarget.ts): here the panel, in the raster the grid shows. The
  // pages and dialogs use the view shown; the editing session and the settings search mean the Start pages.
  const gridRaster = { portrait: orientation === "portrait", columns };
  const startTarget = panelTarget(profile, update, gridRaster, profile.settings.gap);
  // A device shows the pages of its layout (the Start dashboard without hidden widgets, or its own pages), read only.
  const devicePages = useMemo(() => {
    if (!device) return null;
    const pages = resolveDeviceLayout(profile, shownDeviceLayout(profile, form));
    return pages.length ? pages : [emptyPage];
  }, [device, profile, form]);
  // The Standby view (0.34, standby/): "Klassisch" is a fixed page, one huge thing on black (PanelStandby.tsx, on a device
  // remote/DeviceStandby.tsx); any other template, or the editor open on it, shows the Standby page (layouts.standby, one fine
  // page) in the grid.
  const standby = standbyOf(profile.settings);
  const standbyView = !device && mode === "standby", deviceStandby = device && mode === "standby";
  const standbyEditing = editing && editView === "standby";
  const standbyGrid = standbyView && (standby.template !== "classic" || editing);
  const standbyShown = useMemo(() => standbyPages(profile.layouts.standby), [profile.layouts.standby]);
  const standbyLayout = standbyTarget(profile, update, orientation === "portrait", profile.settings.gap, standbyShown);
  const target: LayoutTarget = devicePages
    ? { pages: devicePages, raster: gridRaster, gap: profile.settings.gap, label: deviceLayout?.name ?? "", write: ignoreWrite }
    : mode === "standby" ? standbyLayout : panelTarget(profile, update, gridRaster, profile.settings.gap, mode);
  // Editing session: undo begins with it, and "Verwerfen" restores the pages of its beginning (editSession.ts): the Start
  // pages, or the Standby page while that is edited.
  const session = useEditSession(editing, standbyEditing ? standbyLayout : startTarget);
  // The way into the editor leads through the settings: its parts are there when it opens.
  useEffect(() => { if (!device && panel === "settings") preloadEditor(); }, [device, panel]);
  useEffect(() => { if (device) return; const timer = window.setTimeout(() => ModePage.preload(), PAGES_AFTER_MS); return () => window.clearTimeout(timer); }, [device]);
  // Standby burn-in care: shift the content by a few pixels every minute and turn everything to ember tones at night
  // (shell/display.ts, standby/standbyParts.css); with the Standby's own choice the whole content also drifts slowly. Not while
  // its page is edited (the editor needs it still and bright). A device does the shift itself for every view (remote/Standby.tsx).
  const standbyTick = useStandbyClock(mode, !!profile.settings.evening?.enabled);
  const careMode: Mode = arranging ? "standard" : mode;
  const shift = device ? undefined : standbyShift(standbyTick, careMode);
  const dimmed = nightDim(new Date(thereAt(standbyTick.getTime())), careMode);
  const drift = standbyView && !arranging && standby.drift ? standbyDrift(standbyTick) : undefined;
  // An own background of the Standby view (black, gradient, photos) covers the theme's; the album cover lies over either.
  const standbyBackdrop = standbyView && (standby.background !== "theme" || standby.cover);
  // The media view has a ground of its own as well (media/MediaRoom.tsx), on a device too.
  const mediaRoom = mode === "media" && !arranging && !centerMain;
  const wallpaperCovered = centerMain || mediaRoom || deviceStandby || (standbyView && standby.background !== "theme");
  // On black or photos the Standby keeps the theme's dark colors, also with a light theme (no dark text on black).
  const standbyDark = deviceStandby || (standbyView && standbyIsDark(standby));
  // Background motion stepped at 24 frames per second, paused while gaming, in standby, with reduced motion, on
  // battery and without input (shell/useWallpaperPause.ts).
  const wallpaperPaused = useWallpaperPause(mode, gameRunning, profile.settings.reducedMotion);
  const pageVisible = usePageVisible();
  // The pages of the view shown, page changes and the editor's page buttons (shell/usePages.ts).
  const { pages, page, pageIndex: safePageIndex, pageSwipe, onLayout, goToPage, goToInsertedPage, addPage, removePage, askRemovePage, confirmRemove } = usePages(profile, mode, target, onStage ? stage : null);
  // Standby leads back to the view, and on Start to the page, that was shown before it, and to the card one of its lines names.
  const [beforeStandby, setBeforeStandby] = useState<{ mode: Mode; page: number }>({ mode: "standard", page: 0 });
  if (mode !== "standby" && (beforeStandby.mode !== mode || beforeStandby.page !== safePageIndex)) setBeforeStandby({ mode, page: safePageIndex });
  const wantedPage = useRef(0);
  const showWantedPage = useEffectEvent(() => { if (mode === "standard" && wantedPage.current) goToPage(wantedPage.current); wantedPage.current = 0; });
  useEffect(() => { showWantedPage(); }, [mode]);
  // A device starts on its layout's start page once the profile is there.
  const showStartPage = useEffectEvent(() => { if (deviceLayout?.startPage) goToPage(deviceLayout.startPage); });
  useEffect(() => { if (device && ready && !onStage) showStartPage(); }, [device, ready, onStage]);
  // Swipes between the pages of the Start view and from the screen edges (shell/useSwipes.ts).
  const pageSwipeHandlers = usePageSwipe(!arranging && !centerMain && pages.length >= 2, (direction) => goToPage(safePageIndex + direction));
  // A device has no PC dialogs to open: its sheet opens with a long press on the rim (remote/RemoteApp.tsx). "Handy &
  // Tablet" as the main view has its own bars: no notifications or views from the screen edges over it.
  const edgeSwipe = useEdgeSwipe(arranging || !!panel || device || centerMain, setPanel);
  // Stable handlers for the memoised grid and view pages (new functions on every render would render them again).
  const onOpenWidget = useCallback((widget: Widget) => {
    if (device) return;
    const kind = widget.kind;
    if (kind === "agents" && widget.config.agent === "claude") return setPanel("claude");
    // The network card opens the network's detail view with the speed test (widgets/hardware/).
    if (kind === "network") return openHardwareDetail({ section: "network" });
    setAudioFrom(kind === "mixer" ? widget.id : null);
    if (kind === "shortcuts" || kind === "media") return setOpenPanel({ panel: kind, card: widget.config });
    const panels = { sensors: "hardware", mixer: "audio",
      discord: "discord", agents: "agents", notifications: "notifications", limits: "agents", audiodevices: "audio",
      volume: "audio", controls: "audio" } as const;
    if (kind in panels) setPanel(panels[kind as keyof typeof panels]);
  }, [device, setPanel]);
  const onOpenPanel = useCallback((next: string) => { if (!device) setPanel(next as Panel); }, [device, setPanel]);
  // The card being configured: normally on the page shown; from the settings search it can be on another Start page.
  const widgetPage = page.widgets.some((w) => w.id === widgetId) ? page : pages.find((pg) => pg.widgets.some((w) => w.id === widgetId));
  const widget = widgetPage?.widgets.find((w) => w.id === widgetId);
  const removal = editing && removeCandidate ? page.widgets.find((w) => w.id === removeCandidate.id) : undefined;
  useEffect(() => {
    if (removeCandidate && !removal) askRemoveWidget(null);
  }, [removeCandidate, removal]);
  // Label of the option the settings search led to (marked once in the card's settings).
  const [widgetFocus, setWidgetFocus] = useState("");
  // Home Assistant: the host sends only the entities widgets show (and the calendars).
  useHaWatch(profile);
  // Standby option "Auch OLED-Schutz einschalten", once per standby phase (shell/useDisplay.ts); never with the usage
  // "devices" (no panel, the window is "Handy & Tablet" on the main monitor).
  useStandbyOled(mode, profile, !center.main);
  // Approval requests of the AI agents and banners for new notifications (shell/useHostEvents.ts).
  // Standby names who waits and opens the request at a tap, instead of a bright dialog that stands there for hours.
  const standbyOpen = standbyView && !editing && !centerMain && shownPanel === null;
  const standbyAsks = standbyOpen && (standby.template !== "classic" || (profile.settings.pages?.standbyStatus ?? true));
  const { requestKey, setRequestKey, closeRequest, activeRequest, pending } = useRequestQueue(requests, standbyAsks);
  const [asks, setAsks] = useState<DockAsks | null>(null);
  const [guide, setGuide] = useGuideRequest();
  // And it says in its own line what a banner says elsewhere: nothing lies on its clock, as long as nothing lies on the line.
  const [phoneSheet, setPhoneSheet] = useState(false), standbySays = standbyOpen && !activeRequest && !widgetId && !work && !guide && !phoneSheet;
  const [popup, setPopup] = useNotificationPopup(ready, notifications, profile.settings, standbySays);
  useReadNotices(!device && panel === "notifications", notifications);
  // Ctrl+Z / Ctrl+Y in the layout editor, Escape leaves it (shell/useHotkeys.ts).
  useEditorKeys(editing, !!panel || !!widgetId || !!requestKey || !!removal || !!work, setEditing);
  const selectMode = useCallback((value: Mode) => {
    showMode(value);
    setEditing(false);
    // Another view was asked for (a key anywhere in Windows): the editor of a card makes way like the layout editor.
    setWork(null);
  }, [showMode]);
  const openSettings = useCallback((tab: string) => { setSettingsTab(tab); setPanel("settings"); }, [setPanel]);
  const startPages = devicePages ?? profile.layouts.standard;
  const standbyNav = useMemo<StandbyNav>(() => {
    const start = (index: number) => { wantedPage.current = index; selectMode("standard"); };
    return {
      before: beforeStandby.mode, go: selectMode,
      back: () => (beforeStandby.mode === "standard" ? start(beforeStandby.page) : selectMode(beforeStandby.mode)),
      card: (is) => { const index = startPages.findIndex((pg) => pg.widgets.some(is)); return index < 0 ? undefined : () => start(index); },
    };
  }, [beforeStandby, startPages, selectMode]);
  const closeSettings = () => { setPanel(null); setSettingsTab(""); };
  // "Layout anpassen" in the settings follows the usage (shell/editTarget.ts): the panel's editor as before, a device in
  // "Handy & Tablet", or the question which of them. The device list is read when it is asked for.
  const [editAsk, setEditAsk] = useState<Extract<EditTarget, { kind: "choose" | "pair-first" }> | null>(null);
  const editPanelLayout = () => { setEditAsk(null); setPanel(null); if (mode !== "standard") selectMode("standard"); setEditView("standard"); setEditing(true); };
  // "Anpassen" of the Standby (Einstellungen → Feste Seiten → Standby): the editor on the Standby page, in the Standby view.
  // From "Klassisch" the page starts as the same view made of widgets; the first change makes it "custom"
  // (standby/standbyTarget.ts), and leaving the editor without one (or after "Verwerfen") brings the fixed view back.
  const standbyEditStart = useRef<string | null>(null);
  const editStandby = () => {
    if (device) return;
    setEditAsk(null); setPanel(null); setSettingsTab(""); setWidgetId("");
    if (standby.template === "classic") {
      const page = classicPage(profile.settings.pages ?? {});
      update((p) => { p.layouts.standby = [page]; });
      standbyEditStart.current = JSON.stringify([page]);
    } else standbyEditStart.current = null;
    showMode("standby");
    setEditView("standby");
    setEditing(true);
  };
  useWindowEvent(editStandbyEvent, editStandby);
  const leaveStandbyEdit = useEffectEvent(() => {
    const start = standbyEditStart.current;
    standbyEditStart.current = null;
    setEditView("standard");
    if (start !== null && standbyOf(profile.settings).template === "custom" && JSON.stringify(profile.layouts.standby) === start)
      update((p) => { p.settings.standby = { ...p.settings.standby, template: "classic" }; });
  });
  useEffect(() => { if (!editing) leaveStandbyEdit(); }, [editing]);
  const editDeviceLayout = (deviceId: string) => { setEditAsk(null); closeSettings(); openStudioAt({ half: "design", deviceId }); };
  const editLayout = async () => {
    const usage = center.usage;
    if (usage !== "devices" && usage !== "both") { editPanelLayout(); return; }
    const status = await run("remote.status", {});
    if (!Array.isArray((status as RemoteStatus | undefined)?.devices)) {
      // Unreadable (the host says why): "Beides" keeps the panel's editor reachable, else the main view says it.
      if (usage === "both") editPanelLayout(); else { closeSettings(); center.open(); }
      return;
    }
    const devices = status!.devices.map((d) => ({ id: d.id, name: d.name, form: d.form }));
    const target = editTarget(usage, devices);
    if (target.kind === "panel") editPanelLayout();
    else if (target.kind === "device") editDeviceLayout(target.id);
    else { closeSettings(); setEditAsk(target); }
  };
  /* ---------- first run, tour, what's new, updates ---------- */
  // What somebody opened on a card during a step of the tour goes with the step: the mixer's list of apps. For a window the tour
  // steps aside (`aside`, below).
  const leaveOpened = useCallback(() => { setWork(null); window.dispatchEvent(new Event(leaveLayersEvent)); }, []);
  // The tour and its offer, what's new, and the setup run again from the help (shell/useTour.ts). Its chapters follow the
  // usage: with "devices" the window is "Handy & Tablet", so the tour explains that instead of the panel's grid.
  // The one-time question about the anonymous usage numbers (usage/useUsagePrompt.ts): due when the host has no
  // decision. What's new and the cards below wait for it; it waits for the setup, its tour offer and the tour.
  const usagePrompt = useUsagePrompt(ready && !device && !blocked);
  const tour = useTour({ profile, version, ready: ready && !device, blocked: blocked || device, setupOpen, leave: () => { closeSettings(); setEditing(false); leaveOpened(); },
    usage: center.usage, held: usagePrompt.pending || usagePrompt.settling || !usagePrompt.known });
  const rerun = useSetupRerun(profile, closeSettings);
  // Updates and the community invitation, never over the setup, the tour, another card or edit mode (shell/useOffers.ts),
  // nor while what's new waits for its release notes (tour.newsPending, a few ms).
  const idle = !device && !setupOpen && !tour.tourRun && !tour.newsPending && !arranging;
  const calm = idle && tour.hint === null;
  // One rule for the cards that come before an update (`tour.hint`: the tour offer and what's new): they step aside while
  // nobody can see them (EmberDeck starts hidden for phones and tablets alone), and the design question, which waits for an
  // answer, also in Standby and under OLED protection (nothing burns in). They come back after that; an automatic update
  // does not wait for them meanwhile, as always outside the setup, the tour and the editor. The other cards and the question
  // about the usage numbers come after updates anyway (below).
  const hintAside = tour.hint !== null && (!pageVisible || (tour.newsDesign && (mode === "standby" || oledActive)));
  // An update may still come while the question waits (it never blocks updates); the optional cards wait for it.
  const updates = useUpdateOffer(profile.settings, calm, gameRunning, idle && hintAside);
  // The question shows once nothing else is in front: not over the settings, another dialog, an update card (never
  // over a countdown that would restart EmberDeck under it), in standby or with OLED protection on.
  const consentOpen = usagePrompt.pending && calm && panel === null && !widgetId && !center.pairing && !updates.autoUpdate && !updates.updateNotice
    && mode !== "standby" && !oledActive;
  const offersCalm = calm && !usagePrompt.pending && !usagePrompt.settling;
  // Once after the update: the Claude limits no longer refresh by themselves (shell/ClaudeLimitsNotice.tsx). It comes
  // before the community invitation, which then waits for another session.
  const limitsNotice = useClaudeLimitsNotice(profile.settings, ready && !blocked && offersCalm && !updates.autoUpdate && !updates.updateNotice);
  // After the update that brought phone and tablet, until answered (shell/useOffers.ts): after what's new and the cards
  // above, not in standby or with OLED protection on. "Einrichten" runs the phone and tablet part of the setup as a re-run.
  const remoteOffer = useRemoteOffer(profile, { active: ready && !blocked && !device,
    // Not over an open dialog or the pairing (the settings, "Handy & Tablet"): it waits until they are closed.
    free: offersCalm && !updates.autoUpdate && !updates.updateNotice && !limitsNotice.notice && mode !== "standby" && !oledActive && panel === null && !center.pairing,
    start: (usage) => { Setup.preload(); return rerun.start({ usage }); } });
  const community = useCommunityOffer(profile.settings.onboarding, { ready: ready && !device, blocked: blocked || device, setupOpen, editing: arranging,
    busy: setupOpen || !!tour.tourRun || tour.hint !== null || limitsNotice.notice || remoteOffer.notice || usagePrompt.pending,
    free: offersCalm && !updates.autoUpdate && !updates.updateNotice && !remoteOffer.notice });
  // Settings sections and guide pages asked for from anywhere (shell/useWindowEvents.ts).
  useSettingsRequest((tab) => { setSettingsTab(tab); setOpenPanel((open) => ({ panel: "settings", fromStudio: open.panel === "devices" || open.fromStudio })); });
  useOpenRequest(setRequestKey);
  useAgentsRequest((place) => { wishCenterAt(place); setSettingsTab(""); setPanel(place.agent === "claude" ? "claude" : "agents"); });
  // The notification area's "Handy & Tablet" entries: pairing, its window or the settings area (shell/useHostEvents.ts).
  useRemoteOpen(openSettings);
  // An option of one card chosen in the settings search: that card's settings on the Start pages. Its page comes into
  // view when Start is shown; from another view EmberDeck switches to Start first.
  useWidgetSettingsRequest((id, focus) => {
    const index = startTarget.pages.findIndex((pg) => pg.widgets.some((w) => w.id === id));
    if (index < 0) return;
    if (mode !== "standard") selectMode("standard"); else goToPage(index);
    setWidgetFocus(focus);
    setWidgetId(id);
  });
  // "Widget bearbeiten" from anywhere on the PC: its page comes into view, then the card is lifted out of it.
  useWindowEvent<EditRequest>(editWidgetEvent, (request) => {
    if (device || request.device) return;
    const has = (pg: Page) => pg.widgets.some((w) => w.id === request.id), here = has(page), view = modes.find((m) => profile.layouts[m]?.some(has));
    if (!here && !view) return;
    setPanel(null); setWidgetId(""); setWidgetFocus("");
    if (!here && view) { if (mode !== view) selectMode(view); goToPage(profile.layouts[view].findIndex(has)); }
    setWork(request);
  });
  const worked = work ? page.widgets.find((w) => w.id === work.id) : undefined;
  // It is gone (another profile, a backup): so is its editor. A page that is only on its way into view has it in a moment.
  const everywhere = work ? pages.some((pg) => pg.widgets.some((w) => w.id === work.id)) || modes.some((m) => profile.layouts[m]?.some((pg) => pg.widgets.some((w) => w.id === work.id))) : true;
  // Nor does it wait unseen: once it was there and its page went, or never came, the dashboard is an ordinary one again.
  const workSeen = useRef<EditRequest | null>(null), shownWork = !!worked;
  useEffect(() => {
    if (!work) return;
    if (shownWork) { workSeen.current = work; return; }
    if (!everywhere || workSeen.current === work) { setWork(null); return; }
    const timer = window.setTimeout(() => setWork(null), 2000);
    return () => window.clearTimeout(timer);
  }, [work, shownWork, everywhere]);
  const centerIsMain = center.main;
  // A step about a kind of card: the first Start page with one, unless the page shown has it. A card with an editor counts only
  // while a long press on it opens the menu (Grid.tsx): the step is about that.
  const showCard = useRef<(kind: WidgetKind) => void>(() => undefined);
  showCard.current = (kind) => {
    const has = (pg: Page) => pg.widgets.some((w) => w.kind === kind && !(editorKind(kind) && w.config.longPress)), index = startTarget.pages.findIndex(has);
    if (mode === "standard" && !has(page) && index >= 0) goToPage(index);
  };
  // What's new shows the Start view and turns its pages: at its end the person's own view and page are back. Not Standby:
  // whoever ends the tour is there.
  const touring = isNewsRun(tour.tourRun), foundAt = useRef<{ mode: Mode; page: number; view: () => void } | null>(null);
  const keepPlace = useEffectEvent(() => {
    const was = foundAt.current;
    foundAt.current = touring ? { mode, page: safePageIndex, view: keepView() } : null;
    if (touring || !was) return;
    if (was.mode !== mode && was.mode !== "standby") was.view(); else goToPage(was.page);
  });
  useEffect(() => { keepPlace(); }, [touring]);
  // A step about the dashboard or its editor opens no window: one that is there now was opened by the person, out of the step.
  const tourStep = tour.tourRun?.chapters[tour.tourRun.chapter]?.steps[tour.tourRun.step]?.enter, opened = !!work || !!widgetId || shownPanel !== null;
  const tourAction = useCallback((action: TourAction, card?: WidgetKind) => {
    leaveOpened();
    if (action === "start") { setPanel(null); if (mode !== "standard") selectMode("standard"); if (card) showCard.current(card); }
    if (action === "edit") { setPanel(null); if (mode !== "standard") selectMode("standard"); setEditing(true); }
    if (action === "leave-edit") setEditing(false);
    // The tour shows the section list or the overview: at the beginning, not where the settings were left.
    if (action === "settings") openSettings(settingsStart);
    if (action === "settings-themes") openSettings("themes");
    if (action === "settings-help") { setEditing(false); openSettings("help"); }
    if (action === "settings-ha") { setEditing(false); openSettings("ha"); }
    if (action === "settings-report") { setEditing(false); openSettings("report"); }
    if (action === "settings-integrations") { setEditing(false); openSettings("integrations"); }
    if (action === "settings-automation") { setEditing(false); openSettings("automation"); }
    if (action === "settings-layouts") { setEditing(false); openSettings("layouts"); }
    if (action === "settings-pages") { setEditing(false); openSettings("pages"); }
    if (action === "settings-display") { setEditing(false); openSettings("display"); }
    if (action === "settings-remote") { setEditing(false); openSettings("remote"); }
    if (action === "settings-capture") { setEditing(false); openSettings("capture"); }
    if (action === "close-dialogs") { setPanel(null); setSettingsTab(""); }
    if (action === "views") setPanel("views");
    if (action === "mixer") { setEditing(false); setSettingsTab(""); setAudioFrom(null); setPanel("audio"); }
    if (action === "mode-discord" || action === "mode-media") { setPanel(null); setSettingsTab(""); setEditing(false); selectMode(action === "mode-discord" ? "discord" : "media"); }
    // A place in "Handy & Tablet": the main view with the usage "devices" (dialogs closed over it), else its dialog.
    const place = studioPlaces[action];
    if (place) { wishStudioAt(place); setEditing(false); setSettingsTab(""); setPanel(centerIsMain || action === "leave-devices" ? null : "devices"); }
    if (action === "start") setEditing(false);
  }, [mode, selectMode, openSettings, centerIsMain, setPanel, leaveOpened]);
  // Global hotkeys, builder buttons and long presses (shell/useHotkeys.ts, actions in shell/hotkeyActions.ts).
  useHotkeys({ ready, profile, mode, selectMode });
  useCaptureTrouble();
  useAudioProfileForMode(mode);
  // Panel brightness per view (DDC/CI), set once when the view changes (shell/useDisplay.ts); with the usage "devices"
  // none (the main monitor keeps its own), and a brightness set on the panel goes back on the switch.
  useViewBrightness(ready, mode, profile.settings.viewBrightness?.[mode], !center.main);
  // A picture over the wallpaper: the Glass design needs to know how bright it can get (shell/theme.ts).
  const picture = standbyView && standby.background === "photo" ? overWallpaper.photos : standbyView && standby.cover ? overWallpaper.cover : 0;
  // Theme: palette on the document root, CSS variables on the app, wallpaper values (shell/useThemeVars.ts).
  const { look, wall, decor, scheme, own, vars: theme } = useThemeVars(profile.settings, mode, backgroundPreview, standbyTick.getHours(), textScale, standbyDark,
    deviceLayout ? deviceFontScale(deviceLayout) / defaultFontScale[deviceLayout.form] : 1, picture);
  useGlassQuality(ready && profile.settings.interfaceDesign === "glass" && decor.pack.id !== "flat", profile.settings.reducedTransparency);
  const fxLayer = useRef<HTMLDivElement>(null);
  useTouchFeedback(fxLayer, profile.settings.reducedMotion ? "off" : decor.feedback, decor.pack.glyph);
  // The host's own windows (the question before a phone is paired) wear the same colours.
  useNativeLook(fxLayer, ready && !device, JSON.stringify([decor.pack.id, scheme, profile.settings.interfaceDesign, theme, own]));
  // While OLED protection blacks out another monitor and nothing on screen ends it, the way back shows below (in Standby beside its own).
  const oledNotice = oledNoticeVisible({ active: oledActive, editing, overlayOpen: panel !== null || !!widget || !!guide || !!work, mode,
    widgets: page.widgets, gamingQuick: profile.settings.pages?.gamingQuick ?? true, standbyDesigned: standbyGrid });
  // Nothing of the theme flies or sits on the black page.
  const oneThing = deviceStandby || (standbyView && !standbyGrid);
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
  // A device without a profile it can show (the PC is not set up yet): a calm note, never a default dashboard.
  if (device && loadError)
    return (<main className="boot" role="status">
      <BrandMark size={38} />
      <strong>EmberDeck</strong>
      <span>{t(loadError)}</span>
    </main>);
  return (<>
    <div
      className={`app ${editing ? "is-editing" : ""} ${profile.settings.reducedTransparency ? "reduce-transparency" : ""} ${profile.settings.reducedMotion ? "reduce-motion" : ""} ${backgroundPreview?.hideUi ? "previewing-background" : ""} ${wallpaperPaused ? "fx-paused" : ""} ${gameRunning ? "game-running" : ""}`}
      style={theme}
      data-cards={look.cardStyle ?? "glass"}
      data-card-color={own?.card ? "" : undefined}
      data-window-color={own?.window ? "" : undefined}
      data-own-tint={own && (own.hue !== undefined || own.chroma !== undefined) ? "" : undefined}
      data-particle-color={own?.particles ? "" : undefined}
      data-style={decor.pack.id}
      data-scheme={scheme}
      data-decor={decor.cardDecor ? "on" : "off"}
      data-motion={decor.motion}
      data-role={device ? "device" : undefined}
      // Only status and app notices may need space above the cards on a phone.
      data-island={device && !islandOn ? "off" : undefined}
      // No automatic on-screen keyboard when a text field is touched: typing happens on the real keyboard.
      // Touch on the panel must not leave the mouse cursor here: the host moves it back to where the
      // real mouse was (see TouchCursorGuard). A phone has no PC cursor to guard.
      onPointerUpCapture={(event) => {
        // Fire and forget; nothing to show if it fails (the host logs a failed command itself).
        if (event.pointerType === "touch" && !device && nativeAvailable()) void call("cursor.touch").catch(() => undefined);
      }}
      // Edge gestures: down from the top edge opens notifications, up from the dock opens the views (shell/useSwipes.ts).
      onTouchStart={edgeSwipe.onTouchStart}
      onTouchEnd={edgeSwipe.onTouchEnd}
    >
      <div ref={wallpaper} className={`dashboard-wallpaper wall-motion ${wallpaperPaused ? "paused" : ""} ${wallpaperCovered ? "standby-covered" : ""}`} data-own={ownBackground(backgroundPreview ? wall : look) ? "" : undefined}><StableWallpaper values={wall} paused={wallpaperPaused} hidden={!pageVisible || wallpaperCovered} scheme={scheme}/></div>
      {mediaRoom && <CoverRoom />}
      {standbyBackdrop && <StandbyBackdrop look={standby} reducedTransparency={profile.settings.reducedTransparency} />}
      {deviceStandby && <div className="standby-black" aria-hidden="true" />}
      {dimmed && <div className="standby-night" aria-hidden="true" />}
      <div className="workspace" data-view={mode} style={shift} inert={setupOpen || !!worked || undefined}
        // A black Standby (OLED): the menu bar recedes until it is used (standby/standbyStage.css).
        data-quiet={standbyView && !editing && standby.background === "black" ? "" : undefined}>
        {/* Only without the Windows title bar (borderless full screen on the panel, shell/WindowGrip.tsx). */}
        {!device && <WindowGrip />}
        {/* A device says its connection state itself (remote/ConnectionState.tsx). */}
        {!connected && !device && (
          <div className="connection-banner" role="status">
            {nativeAvailable()
              ? t("Windows-Daten sind veraltet. Verbindung wird geprüft.")
              : t("Browser-Vorschau · Windows-Host nicht verbunden. Keine Live-Daten.")}
          </div>
        )}
        <main
          className="dashboard"
          data-swipe={pageSwipe}
          // Swipe left/right between the pages of the Start view; a swipe swallows the tap that would follow
          // on the widget under the finger (shell/useSwipes.ts).
          onTouchStart={pageSwipeHandlers.onTouchStart}
          onTouchEnd={pageSwipeHandlers.onTouchEnd}
          onClickCapture={pageSwipeHandlers.onClickCapture}
        >
          {/* With the usage "devices" the window is "Handy & Tablet", whatever view the automatic change chose; the layout
              editor still edits the Start pages here (what a device without pages of its own shows). A device shows the
              views as gated cards, Standby as its lines (remote/DeviceViews.tsx): the PC's view pages reach PC actions. */}
          {centerMain ? <WidgetBoundary key="devices"><LazyDeviceCenter prefer={center.prefer} openCount={center.openCount} onSettings={() => setPanel("settings")} /></WidgetBoundary>
          : mode !== "standard" && !editing && !standbyGrid ? <WidgetBoundary key={mode}>{device ? <DeviceModePage mode={mode} gamingHardware={deviceLayout?.gamingHardware} nav={standbyNav} />
            : standbyView ? <StandbyStage drift={drift} background={standby.background}><PanelStandby nav={standbyNav} onOpen={onOpenPanel} onRequest={setRequestKey} quiet={profile.settings.dnd || gameRunning} /></StandbyStage>
            : <StableModePage mode={mode} onOpen={onOpenPanel} />}</WidgetBoundary>
          : standbyGrid ? <><StandbyStage drift={drift} background={standby.background}>
            {/* The Standby page: one fine page (24 × 12). Outside the editor it never writes. */}
            <StableWidgetGrid key={`standby:${page.id}`} page={page} editing={editing} gap={profile.settings.gap} columns={24}
              orientation={orientation} onLayout={editing ? onLayout : noLayout} onConfigure={setWidgetId} onAskRemove={askRemoveWidget} onOpenWidget={onOpenWidget} lifted={worked?.id} quiet={!editing} />
            {standby.background === "photo" && !standby.photoSource && !editing && <StandbyPhotoHint />}
            {page.widgets.length === 0 && editing && <div className="empty-dashboard">
              <LayoutDashboard size={42} strokeWidth={1} />
              <h2>{t("Die Standby-Seite ist leer.")}</h2>
              <p>{t("Füge Widgets hinzu oder lass nur den Hintergrund stehen.")}</p>
              <button className="primary-button" onClick={() => setPanel("library")}><Plus size={18} />{t("Widget hinzufügen")}</button>
            </div>}
          </StandbyStage>
          {!editing && <StandbyFoot nav={standbyNav} onOpen={onOpenPanel} onRequest={setRequestKey} oled={oledNotice} quiet={profile.settings.dnd || gameRunning} />}</> : <>
          <StableWidgetGrid
            // Turned, the cards stay: an open sheet, a fader under the finger and a text being typed are part of them. The other
            // raster (landscape 12 × 6 ↔ portrait 6 × 12) gets a fresh GridStack inside (Grid.tsx): the old one with the
            // other column count ends in an endless collision loop.
            key={`${mode}:${page.id}`}
            page={page}
            editing={editing}
            gap={profile.settings.gap}
            columns={columns}
            orientation={orientation}
            onLayout={onLayout}
            onConfigure={setWidgetId}
            onAskRemove={askRemoveWidget}
            onOpenWidget={onOpenWidget}
            lifted={worked?.id}
          />
          {/* On the device itself. The PC's studio has its own words over an empty page, its small picture none. */}
          {page.widgets.length === 0 && role === "remote" && (
            <div className="empty-dashboard">
              <LayoutDashboard size={42} strokeWidth={1} />
              <h2>{t("Diese Seite ist leer.")}</h2>
              <p>{t("Widgets fügst du am PC hinzu.")}</p>
            </div>
          )}
          {page.widgets.length === 0 && !device && (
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
        {pages.length>1&&!centerMain&&(mode==="standard"||editing)&&<div className="page-dots" role="group" aria-label={t("Seiten")}>
          {pages.map((item,index)=><button key={item.id} ref={index===safePageIndex?dotInSight:undefined} className={index===safePageIndex?"active":""} aria-label={t("Seite {v}: {name}", { v: index+1, name: item.name })} aria-current={index===safePageIndex?"page":undefined} onClick={()=>goToPage(index)}/>)}
        </div>}
        {/* Menu bar, or the layout editor's tools while editing (shell/Dock.tsx). Not on a device: its quick actions
            and dialogs belong to the PC. Not below the phone and tablet studio either: its own top bar has the pairing and
            the settings, and the device gets the room. */}
        {!device && !centerMain && <Dock editing={editing} editTitle={standbyGrid ? t("Standby anpassen") : center.usage === "both" ? t("PC-Layout anpassen") : t("Layout anpassen")} panel={panel} onPanel={setPanel} onDone={() => setEditing(false)} pageCount={pages.length}
          onAddPage={addPage} onRemovePage={askRemovePage} confirmRemove={confirmRemove} session={session} onPower={startPower} pending={pending} asks={asks} singlePage={standbyGrid} />}
      </div>
      {/* Audio island: top centre on Start and Gaming. Not on Media and Standby (they show the player themselves), not
          on Development and Discord (their card titles sit right under it), not while editing, and not on a
          Start page that already shows a media widget (it would only cover that widget's own controls). A tablet has its
          own, slimmer island in a strip kept free above the cards (remote/DeviceIsland.tsx). */}
      {islandOn && !centerMain && !["media", "standby", "development", "discord"].includes(mode) && !(mode === "standard" && page.widgets.some((w) => w.kind === "media")) && (device ? <StableDeviceIsland /> : <StableMediaIsland slot={editing} />)}
      {/* Theme decoration over the dashboard (no pointer events), below every dialog. Nothing floats over a device's pages
          while they are arranged, neither in the window nor on the device drawn in it. */}
      <div className="theme-front" aria-hidden="true">
        {!profile.settings.reducedMotion && !centerMain && !onStage && !oneThing && <Particles type={decor.particles} amount={decor.amount} scheme={scheme} />}
        {decor.mascot && !centerMain && !oneThing && <Mascots style={decor.pack.id} />}
      </div>
      <div ref={fxLayer} className="fx-layer" data-style={decor.pack.id} aria-hidden="true" />
      {/* The PC's dialogs: settings, panels, widget settings, approvals. Never on a device (set up and approved on the PC). */}
      {!device && <>
      {/* The dialog chosen by `panel` (menu bar, widget, edge swipe); dialogs render into the app root. */}
      <PanelDialogs panel={shownPanel} onPanel={setPanel} mode={mode} page={page} onSelectMode={selectMode}
        onPage={shownPanel === "library" ? goToInsertedPage : goToPage}
        settingsTab={settingsTab} onSettingsTab={setSettingsTab} onStartTour={tour.startTour} usage={center.usage}
        onNewsTour={() => { const chapter = newsTour(undefined, version); if (chapter) tour.startNewsTour(chapter); }}
        onEarlierTour={tour.startEarlierTour}
        onRerunSetup={() => { Setup.preload(); void rerun.start(); }}
        onEditLayout={() => void editLayout()}
        onQuit={() => setQuitAsk(true)} audioFrom={audioFrom} card={openedFrom} onAudioClosed={() => setAudioFrom(null)} onRequest={setRequestKey}
        centerPrefer={center.prefer} centerOpenCount={center.openCount} fromStudio={fromStudio && !center.main && !setupOpen} />
      {editAsk && <EditTargetDialog target={editAsk} onClose={() => setEditAsk(null)} onPanel={editPanelLayout}
        onDevice={editDeviceLayout} onPair={() => { setEditAsk(null); openPairing(); }} />}
      {/* Pairing a phone or tablet, from "Handy & Tablet", the settings or the notification area. */}
      {center.pairing && !setupOpen && <LazyPairDialog onClose={center.closePairing} onSetUp={(id) => { center.closePairing(); center.open(id); }} />}
      <StreamReturnButton />
      <ClipAsk />
      {removal && <ConfirmDialog icon={<Trash2 size={22} />}
        title={t("Widget „{name}“ entfernen?", { name: removal.config.title || t(widgetCatalog[removal.kind].name) })}
        detail={t("Das Widget und seine Inhalte verschwinden von dieser Seite. Im Editor kannst du das rückgängig machen.")}
        label={t("Entfernen")}
        onCancel={() => askRemoveWidget(null)}
        onConfirm={() => {
          if (oledActive && (removal.kind === "oled" || removal.kind === "controls")) {
            void run("oled.toggle", {});
            toast(t("OLED-Schutz beendet."));
          }
          target.write(changePage(page.id, (pg) => ({ ...pg, widgets: pg.widgets.filter((w) => w.id !== removal.id) })));
          askRemoveWidget(null);
        }} />}
      {widget && widgetPage && (
        <WidgetSettings
          target={target}
          pageId={widgetPage.id}
          widget={widget}
          onClose={() => { setWidgetId(""); setWidgetFocus(""); }}
          onPage={(index) => goToPage(index)}
          focus={widgetFocus}
        />
      )}
      {work && worked?.kind === "shortcuts" && <LazyPanelShortcuts key={work.id} widget={worked} from={work.from} raster={{ ...target.raster, columns: pageColumns(page, target.raster.columns) }} gap={target.gap}
        write={(change) => target.write(withShortcutsCard(work.id, change))} onClose={() => setWork(null)} />}
      {work && worked?.kind === "custom" && <LazyPanelEditor key={work.id} widget={worked} from={work.from} raster={{ ...target.raster, columns: pageColumns(page, target.raster.columns) }} gap={target.gap}
        write={(change, along) => target.write(along ? withShortcutsCard(work.id, ({ config, profile: p }) => change(config, p)) : (all) => withWidgetConfig(all, work.id, change))}
        onClose={() => setWork(null)} />}
      {activeRequest && (
        <RequestDialog
          key={activeRequest.key}
          request={activeRequest}
          onClose={closeRequest}
        />
      )}
      {/* A closed approval stays one tap away until it is answered, where nothing on the page offers it. */}
      <RequestNotice requests={requests} quiet={standbyAsks ? "standby" : activeRequest ? "open" : ""} onOpen={setRequestKey} onEntry={setAsks} />
      </>}
      {particlePreview > 0 && !profile.settings.reducedMotion && decor.particles !== "none" && (
        <div key={particlePreview} className="particle-preview" aria-hidden="true">
          <Particles type={decor.particles} amount={decor.amount} scheme={scheme} />
        </div>
      )}
      <ToastHost />
      {!standbySays && <TimerAlarmBanner />}
      {!device && popup && (
        <NotificationBanner
          key={popup.id}
          item={popup}
          seconds={profile.settings.popupSeconds}
          over={!notifications.some((n) => n.id === popup.id)}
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
      {/* What a phone sent stays on this PC: its message and its sheet too. */}
      {!device && ready && <PhoneDesk quiet={profile.settings.dnd || gameRunning} waits={!!popup} elsewhere={standbySays} onSheet={setPhoneSheet} />}
      {/* Hint cards, updates, PC actions, the tour, the setup and the recovery dialogs: the PC's, never a device's. */}
      {!device && <>
      {tour.hint === "tour" && !tour.tourRun && !hintAside && <TourOfferCard usage={center.usage} onDecline={tour.declineTour} onStart={() => tour.startTour(firstTourFor(center.usage))} />}
      {tour.hint === "news" && !tour.tourRun && !setupOpen && !hintAside && <NewsSpotlight version={version} tour={!!tour.newsChapter} earlier={tour.newsEarlier} onClose={tour.closeNews}
        design={tour.newsDesign} designOnly={tour.newsQuiet} usage={center.usage} onNext={tour.passDesign} onPostpone={tour.postponeNews}
        onAll={() => { tour.closeNews(); openSettings("help"); }}
        onTour={() => { const chapter = tour.newsChapter; tour.closeNews(); if (chapter) tour.startNewsTour(chapter); }} />}
      {updates.autoUpdate && <AutoUpdateCard latest={updates.updateState!.latest!} onInstall={updates.installAutomatic} onLater={updates.later} />}
      {consentOpen && <ConsentDialog previous={usagePrompt.previous} onChoose={usagePrompt.choose} thanks={usagePrompt.thanks}
        onJoin={usagePrompt.join} onLater={usagePrompt.later} />}
      <UpdateScreen />
      {powerDialog}
      {quitAsk && <QuitDialog onClose={() => setQuitAsk(false)} />}
      {guide && <GuidePages topic={guide} onClose={() => setGuide(null)} />}
      {/* While OLED protection blacks out another monitor and no OLED tile is on screen, the way back is here. */}
      {oledNotice && !standbyView && <div className="oled-banner" role="status">
        <span>{t("OLED-Schutz aktiv: Der andere Bildschirm ist schwarz.")}</span>
        <button className="secondary-button" onClick={() => void run("oled.toggle", {})}>{t("OLED-Schutz beenden")}</button>
      </div>}
      {updates.updateNotice && <UpdateNoticeCard state={updates.updateState!} mode={updates.updateMode} game={gameRunning}
        onSkip={updates.skip} onDetails={() => openSettings("help")} />}
      {remoteOffer.notice && <RemoteOfferCard windowUse={remoteOffer.windowUse} onLater={remoteOffer.later} onDecline={remoteOffer.decline} onSetUp={remoteOffer.setUp} />}
      {community.notice && <CommunityCard lastChance={community.lastChance} onLater={community.later} onMember={community.member} onJoin={community.join} />}
      {limitsNotice.notice && <ClaudeLimitsCard onKeep={limitsNotice.keep} onEnable={limitsNotice.enable} />}
      {tour.tourRun && <Tour run={tour.tourRun} aside={(tourStep === "start" && (opened || editing)) || (tourStep === "edit" && opened)} onAction={tourAction} onMove={tour.moveTour} onPause={tour.pauseTour} onEnd={tour.endTour} />}
      {setupOpen && <Setup onCancelRerun={rerun.cancel} onFinish={(offerTour) => { rerun.finish(); setPanel(null); setEditing(false); if (offerTour) tour.offerTour(); }} />}
      {loadError && <LoadErrorDialog reason={loadError} />}
      {initError && !loadError && <InitErrorDialog reason={initError} />}
      </>}
      {device && sheet?.({ pages, pageIndex: safePageIndex, goToPage, mode, selectMode, views: autoViews ? modes : ["standard"] })}
    </div>
    {splashLayer}
  </>);
}
