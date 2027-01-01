// The dialogs opened from the menu bar, a widget or an edge swipe: one at a time, chosen by `panel`. Each dialog reads
// its own live data; this component only knows which one is open and what App has to do when a dialog asks for more
// (another view, the layout editor, a page, an approval, quitting).
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ownChoice } from "../shortcutCards";
import { Activity, LayoutDashboard, Minimize2, Pencil, Settings2, X, Zap } from "lucide-react";
import { AudioDialog, NotificationCenterDialog } from "../AgentDialogs";
import { AgentCenterDialog } from "../agents/lazyCenter";
import { CardPencil, preloadWidgetEditor } from "../editor/lazyEditor";
import { useDeckActions, useProfile } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { LazyDeviceCenterDialog } from "../devices/lazy";
import { Dialog, WidgetLibrary, WidgetSettings } from "../dialogs";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { mixerSelection } from "../mixer";
import { notOnPhone } from "../notOnPhone";
import { MediaAppIcon } from "../NowPlaying";
import type { EarlierTour } from "../onboarding/newsTour";
import { addBreadcrumb } from "../report/breadcrumbs";
import { hostRole } from "../transport";
import { modeLabels, modes, type Mode, type Page, type Usage, type WidgetConfig } from "../types";
import { MediaWidget, ShortcutsWidget } from "../widgets";
import { HardwareDetailHost } from "../widgets/hardware/hardwareDetailParts";
import { HardwareDialog } from "./HardwareDialog";
import { modeIcons, type Panel } from "./panels";

// The settings window and the sections only it shows load the first time it opens (lazyPart.tsx), not with the start:
// most starts never open it, and a phone or tablet never does (notOnPhone.ts; bundleBudget.ts notOnPhoneParts). It
// draws its own frame once loaded; a slow load or a missing file shows in a frame of the same name that can be closed.
const SettingsClose = createContext<() => void>(() => undefined);
function SettingsFrame({ children }: { children: ReactNode }) {
  const close = useContext(SettingsClose);
  return <Dialog wide icon={<Settings2 size={24} />} title={t("Einstellungen")} onClose={close}>{children}</Dialog>;
}
const SettingsDialog = lazyPart(notOnPhone("dialogs/SettingsDialog.tsx", () => import("../dialogs/SettingsDialog").then((m) => m.SettingsDialog)), {
  frame: (content, state) => (state === "waiting" ? null : <SettingsFrame>{content}</SettingsFrame>),
});
/** The Discord window and the stream tools (discord/DiscordWindow.tsx), loaded when one of them first opens. */
const DiscordDialog = lazyPart(notOnPhone("discord/DiscordWindow.tsx", () => import("../discord/DiscordWindow").then((m) => m.DiscordDialog)));
// "Hilfe & Info", the window's last section: loads with the window, in its place.
const HelpPanel = lazyPart(notOnPhone("onboarding/HelpPanel.tsx", () => import("../onboarding/HelpPanel").then((m) => m.HelpPanel)));
/** On the panel both are fetched this long after the dialogs' layer mounts (the dashboard shows by then): not part of
 * the start, yet already there when the window is first opened, so it never opens to an empty moment. A phone or
 * tablet (their loaders refuse there) and the preview's frame of "Handy & Tablet" never fetch them. */
export const settingsPreloadMs = 1500;

export function PanelDialogs({
  panel, onPanel, mode, page, onSelectMode, onPage, settingsTab, onSettingsTab, onStartTour, onNewsTour, onEarlierTour, onRerunSetup,
  onEditLayout, onQuit, audioFrom, onAudioClosed, card, onRequest, centerPrefer = null, centerOpenCount = 0, fromStudio = false, usage = null,
}: {
  panel: Panel;
  onPanel: (panel: Panel) => void;
  mode: Mode;
  /** The page shown (the widget library adds to it, the large mixer prefers its mixer widgets). */
  page: Page;
  onSelectMode: (mode: Mode) => void;
  onPage: (index: number) => void;
  /** The settings section to open; the dialog is created anew when it changes (help links). */
  settingsTab: string;
  onSettingsTab: (tab: string) => void;
  /** Hilfe & Info: the tour (all chapters or the given ones), what's new as a tour, the setup again. */
  onStartTour: (ids?: string[]) => void;
  onNewsTour: () => void;
  /** An earlier what's-new tour from the list in Hilfe & Info. */
  onEarlierTour?: (entry: EarlierTour) => void;
  /** The PC's usage (null while unknown): the tour chapters Hilfe & Info lists follow it. */
  usage?: Usage | null;
  onRerunSetup: () => void;
  /** "Layout anpassen" and "EmberDeck beenden" in the settings. */
  onEditLayout: () => void;
  onQuit: () => void;
  /** The mixer widget the large mixer was opened from (null: the menu bar). */
  audioFrom: string | null;
  onAudioClosed: () => void;
  /** The card the dialog was opened from: the shortcuts card whose "Alle" was tapped (none: every shortcut), the media card. */
  card?: WidgetConfig;
  /** An approval chosen in the notification centre or the KI-Center. */
  onRequest: (key: string) => void;
  /** "Handy & Tablet" as a dialog: the device to choose (after pairing) and how often it was asked for while open. */
  centerPrefer?: string | null;
  centerOpenCount?: number;
  /** A link in that dialog opened the settings: it stays below them as it was left, and is there again when they close. */
  fromStudio?: boolean;
}) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const close = () => onPanel(null), closeSettings = () => { onPanel(fromStudio ? "devices" : null); onSettingsTab(""); };
  // "Problem melden" remembers which dialog was opened (its id).
  useEffect(() => { if (panel) addBreadcrumb("dialog", "open", panel); }, [panel]);
  useEffect(() => {
    // The panel only: a phone never opens the settings, nor does the preview's frame of "Handy & Tablet".
    if (hostRole() !== "panel") return;
    // The widget library (dialogs/lazyLibrary.tsx) and a card's settings as well: opened from the layout editor, they then show at once.
    const timer = window.setTimeout(() => { SettingsDialog.preload(); HelpPanel.preload(); WidgetLibrary.preload(); WidgetSettings.preload(); AgentCenterDialog.preload(); CardPencil.preload(); preloadWidgetEditor(); }, settingsPreloadMs);
    return () => window.clearTimeout(timer);
  }, []);
  // Opened before the timer ran (a tap in the first moment): the help loads beside the window.
  useEffect(() => { if (panel === "settings") HelpPanel.preload(); }, [panel]);
  return <>
    {panel === "views" && <Dialog icon={<LayoutDashboard size={24}/>} title={t("Ansicht wählen")} subtitle={t("Deine Auswahl gilt bis sich deine Aktivität ändert.")} onClose={close}>
      <div className="view-choices">{modes.map((value) => {
        const Icon = modeIcons[value];
        return <button key={value} className={mode === value ? "selected" : ""} aria-pressed={mode === value} onClick={() => { onSelectMode(value); close(); }}>
          <Icon size={30}/><span>{modeLabels[value]}</span></button>;
      })}</div>
    </Dialog>}
    {panel === "shortcuts" && <Dialog icon={<Zap size={24}/>} title={card && ownChoice(card) ? t("Shortcuts") : card?.shortcutGroup && card.shortcutShows !== "all" ? t("Shortcuts: {name}", { name: card.shortcutGroup }) : t("Alle Shortcuts")} onClose={close}><ShortcutsWidget expanded config={card} /></Dialog>}
    {panel === "hardware" && <HardwareDialog onClose={close} />}
    {/* A row of a hardware card or the network card's title (widgets/hardware/detailTarget.ts). */}
    <HardwareDetailHost />
    {panel === "media" && <Dialog icon={<MediaAppIcon/>} title={t("Mediensteuerung")} onClose={close}><MediaWidget expanded hidden={card && (card.musicAppsHidden ?? [])} onOpen={() => onPanel("audio")} /></Dialog>}
    {panel === "settings" && <SettingsClose.Provider value={closeSettings}>
      <SettingsDialog key={settingsTab} mode={mode} initialTab={settingsTab} onClose={closeSettings}
        help={(openSection) => <HelpPanel onOpenTab={openSection} onStartTour={onStartTour} onNewsTour={onNewsTour} onEarlierTour={onEarlierTour} onRerunSetup={onRerunSetup} usage={usage} />}
        actions={
          <div className="settings-actions">
            {/* The name follows the usage (editTarget.ts): the panel's editor, a device's editor, or the question which. */}
            <button className={usage === "devices" || usage === "both" ? "wrap-label" : undefined} onClick={onEditLayout}><Pencil/>{usage === "devices" ? t("Handy-Layout anpassen") : usage === "both" ? t("Layout anpassen …") : t("Layout anpassen")}</button>
            <button onClick={() => onPanel("hardware")}><Activity/>{t("Sensorstatus")}</button>
            <button onClick={() => void run("window.minimize")}><Minimize2/>{t("Minimieren")}</button>
            <button onClick={onQuit}><X/>{t("EmberDeck beenden")}</button>
          </div>
        } />
    </SettingsClose.Provider>}
    {panel === "library" && <WidgetLibrary mode={mode} pageId={page.id} onClose={close} onPage={(index) => onPage(index)} />}
    {(panel === "agents" || panel === "claude") && <AgentCenterDialog start={panel === "claude" ? "claude" : null} onClose={close} onRequest={onRequest} />}
    {panel === "audio" && <AudioDialog onClose={() => { close(); onAudioClosed(); }}
      selection={mixerSelection(allPages(profile).flatMap((pg) => pg.widgets),page.widgets, audioFrom)} />}
    {panel === "discord" && <DiscordDialog onClose={close} />}
    {panel === "discord-stream" && <DiscordDialog stream onClose={close} />}
    {panel === "notifications" && <NotificationCenterDialog onClose={close} onRequest={onRequest} />}
    {(panel === "devices" || (panel === "settings" && fromStudio)) && <LazyDeviceCenterDialog onClose={close} prefer={centerPrefer} openCount={centerOpenCount} />}
  </>;
}
