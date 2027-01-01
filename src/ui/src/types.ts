import { labels, msg } from "./i18n";

export const modes = [
  "standard",
  "gaming",
  "development",
  "media",
  "discord",
  "standby",
] as const;
export type Mode = (typeof modes)[number];
export const modeLabels: Record<Mode, string> = labels({
  standard: msg("Start"),
  gaming: msg("Gaming"),
  development: msg("Development"),
  media: msg("Medien"),
  discord: msg("Discord"),
  standby: msg("Standby"),
});
export const dockLabels = labels({ views: msg("Ansichten"), audio: msg("Mixer"), agents: msg("KI-Center"), notifications: msg("Meldungen"),
  media: msg("Medien"), discord: msg("Discord"), hardware: msg("Sensoren"), shortcuts: msg("Shortcuts"), settings: msg("Einstellungen"),
  lock: msg("Sperren"), sleep: msg("Energiesparen"), restart: msg("Neu starten"), shutdown: msg("Herunterfahren") });
/** Menu bar entries that run a PC action (asking first where the session would end) instead of opening a panel. */
export const dockPowerItems = ["lock", "sleep", "restart", "shutdown"] as const;
export type DockItem = keyof typeof dockLabels;
export const defaultDock: DockItem[] = ["views", "audio", "agents", "notifications", "settings"];
export type WidgetKind =
  | "game"
  | "clock"
  | "weather"
  | "sensors"
  | "media"
  | "mixer"
  | "controls"
  | "agents"
  | "shortcuts"
  | "oled"
  | "discord"
  | "notifications"
  | "limits"
  | "audiodevices"
  | "homecontrols"
  | "network"
  | "timer"
  | "calendar"
  | "windows"
  | "volume"
  | "micmute"
  | "dnd"
  | "power"
  | "custom"
  | "notes"
  | "checklist"
  | "photos"
  | "storage"
  | "batteries"
  | "powerplan"
  | "news"
  | "markets"
  | "github"
  | "friends"
  | "hdr"
  | "capture"
  | "phone";
/** "brightness": the PC's monitors (DDC/CI), one slider each (widgets/Brightness.tsx). */
export const controlTiles = ["volume", "oled", "mic", "dnd", "lock", "sleep", "restart", "shutdown", "powerplan", "brightness"] as const;
export type ControlTile = (typeof controlTiles)[number];
/** PC controls widget without an own tile choice. */
export const defaultControlTiles: ControlTile[] = ["volume", "oled", "mic", "dnd"];
export interface WidgetConfig {
  title?: string;
  /** Audio mixer: "smart" (default, only apps people adjust) or every session; apps pinned or hidden on the widget. */
  mixerMode?: "smart" | "all";
  mixerPinned?: string[];
  mixerHidden?: string[];
  /** PC controls: which tiles, in this order (default: volume, OLED, mic, do not disturb). */
  controlTiles?: ControlTile[];
  sensorIds?: string[];
  /** System widget: processor, graphics card and memory by model name instead of CPU / GPU / RAM (missing = on). */
  hardwareNames?: boolean;
  display?: "numbers" | "bars" | "graph";
  warning?: number;
  pollSeconds?: number;
  /** System widget: lowest and highest temperature since EmberDeck started or the range was reset (missing = off). */
  showRange?: boolean;
  /** Media widget: the look of the music around its cover (missing = bars.ts defaultLook), and that there is none. (Two fields: a version
   * up to 0.36 takes a card with an unknown look for broken and leaves it out.) */
  visualizer?: import("./bars").VisualizerStyle;
  visualizerOff?: boolean;
  agent?: "codex" | "claude";
  pinnedSession?: string;
  monitorId?: string;
  exitOnInput?: boolean;
  hotkey?: number;
  /** Clock: seconds and date line. */
  showSeconds?: boolean;
  showDate?: boolean;
  /** Usage limits: only one agent. */
  limitsAgent?: "codex" | "claude";
  /** Shortcuts: only one group. */
  shortcutGroup?: string;
  /** Shortcuts: this card's own choice in its order, from the first change in its editor; it counts before the group. */
  shortcutIds?: string[];
  /** Not its own choice, but on purpose all shortcuts (also ones that come later) or its group; the choice is kept meanwhile. */
  shortcutShows?: "all" | "group";
  /** Shortcuts: which ones the card shows while a program is in front (`exe` lower case, without ".exe"); missing or empty = off.
   * Names programs of this PC: never sent to a device, never part of a profile for sharing. */
  programs?: { exe: string; name: string; shortcuts: string[] }[];
  /** It was switched off: the buttons above are kept, but nothing is shown or looked up. As private as they are. */
  programsOff?: true;
  /** Home Assistant switches widget: entity ids in display order. */
  haEntities?: string[];
  /** Timer: switch on "Nicht stören" while running. */
  timerDnd?: boolean;
  /** Timer: the alarm repeats until somebody ends it (or 30 minutes have passed); missing = rings once. */
  timerRepeat?: boolean;
  /** Media: show the weather while nothing plays (default on, needs a weather location). */
  idleWeather?: boolean;
  /** Media: music apps (ids of "media.apps") the card does not offer to open, while nothing plays and behind "⋯". */
  musicAppsHidden?: string[];
  /** Media: buttons for 5 seconds back and forward beside play, where the player lets one jump (missing = off). */
  mediaSkip?: boolean;
  /** Card look of this widget; missing = the theme's card style. */
  cardStyle?: CardStyle;
  /** Own accent colour for this widget (#rrggbb). */
  accent?: string;
  /** Hide the title row (the widget still has its accessible name). */
  hideTitle?: boolean;
  /** PC actions widget: one action as a single tile; missing = the whole group. */
  powerAction?: import("./power").PowerAction;
  /** Built widget: blocks, data and actions from the widget builder. */
  custom?: import("./custom").CustomWidget;
  /** Action when the whole card is held (any widget). */
  longPress?: import("./custom").Action;
  /** Clock: digital (default) or analog face, its look and an optional other time zone (IANA name). */
  clockStyle?: "digital" | "analog";
  clockFace?: import("./clock/clockConfig").ClassicClockFace;
  clockNumbers?: "all" | "quarters" | "none";
  clockHands?: "classic" | "slim" | "bold";
  timeZone?: string;
  zoneLabel?: string;
  /** Clock designs (0.34, clock/clockConfig.ts explains each field): the design (missing = clockStyle), the digits'
   * colour and own colour, an own font, 12/24 h, the date line's length, weekday and calendar week, glow, animation, the
   * word clock's language, minute dots and regional German, and the world clock's further places. */
  clockDesign?: import("./clock/clockConfig").ClockDesign;
  clockColor?: "accent" | "own";
  clockOwnColor?: string;
  clockFontFamily?: string;
  clockHours?: "12" | "24";
  clockDateStyle?: "short" | "long";
  clockWeekday?: boolean;
  clockWeek?: boolean;
  clockGlow?: boolean;
  clockMotion?: "on" | "off";
  clockWords?: "de" | "en";
  clockWordDots?: boolean;
  clockWordRegional?: boolean;
  clockZones?: { zone: string; label?: string }[];
  /** Clock: an analog dial of 0.34 (orbit, sector); wins over clockFace, which stays one 0.33 knows (clock/clockConfig.ts). */
  clockDial?: import("./clock/clockConfig").ClockDial;
  /** Timer: kitchen timer (default) or the music sleep timer. */
  timerMode?: "timer" | "sleep";
  /** Notes widget: its notes, text size and paper look. */
  notes?: import("./featureConfig").Note[];
  noteSize?: "s" | "m" | "l";
  notePaper?: boolean;
  /** Checklist widget: its lists; done items shown, progress bar. */
  lists?: import("./featureConfig").Checklist[];
  showDone?: boolean;
  showProgress?: boolean;
  /** Picture frame: the chosen folder or pictures (host id) and how they are shown. */
  photoSource?: import("./featureConfig").PhotoSource;
  photoSeconds?: number;
  photoOrder?: "shuffle" | "name" | "date";
  photoTransition?: "fade" | "slide" | "zoom" | "none";
  photoFit?: "cover" | "contain";
  photoRound?: boolean;
  photoInfo?: boolean;
  /** Drives widget: drive letters ("C:") to show, missing = all; warning at this percent used; details shown. */
  storageDrives?: string[];
  storageWarn?: number;
  storageDetails?: import("./featureConfig").StorageDetail[];
  /** Batteries widget: device ids to show (missing = all found), warning threshold and notification. */
  batteryDevices?: string[];
  batteryWarn?: number;
  batteryNotify?: boolean;
  /** Power plans widget: plan ids as quick buttons (missing = all). */
  powerPlans?: string[];
  /** News widget: feeds, look, pictures and refresh minutes. */
  newsFeeds?: import("./featureConfig").NewsFeed[];
  newsLayout?: "list" | "cards" | "ticker";
  newsImages?: boolean;
  newsRefresh?: number;
  newsUnreadOnly?: boolean;
  /** Markets widget: watched symbols, currency, chart range and price alerts. */
  marketSymbols?: import("./featureConfig").MarketSymbol[];
  marketCurrency?: "EUR" | "USD" | "GBP" | "CHF";
  marketRange?: "1d" | "7d" | "30d" | "1y";
  /** GitHub widget: repositories ("owner/name") and what is shown. */
  githubRepos?: string[];
  githubShow?: import("./featureConfig").GithubPart[];
  githubRefresh?: number;
  /** Steam friends widget: who is listed and favourite friends (SteamID64). */
  friendsFilter?: "all" | "online" | "playing";
  friendFavorites?: string[];
  /** Capture widget: its keys in the order they were chosen (capture/captureGrammar.ts explains each); missing = the main
   * screen and the last 30 seconds. A key only a newer version knows is kept and not shown. */
  captureKeys?: string[];
  /** "Vom Handy": the one part it shows (missing: both). */
  phoneShows?: "notices" | "files";
}
export type InterfaceDesign = "classic" | "glass";
export type GlassStrength = "clear" | "frosted" | "dense";
/** How cards look: glass (default), solid surface, clear (only content) or a thin outline. */
export type CardStyle = "glass" | "solid" | "clear" | "outline";
/** A picture, video, slideshow or Wallpaper Engine item behind the dashboard instead of a drawn motif. */
export type BackgroundMedia =
  | { type: "image" | "video"; url: string; name: string }
  | { type: "folder"; seconds: number; name: string }
  | { type: "wallpaper"; id: string; kind: "video" | "web" | "scene"; url: string; name: string };
/** Everything a theme changes. */
/** Own colours on top of a theme (theme editor). Off = the theme's own colours. */
export interface CustomColors { enabled: boolean; card?: string; window?: string; particles?: string; hue?: number; chroma?: number }
export interface ThemeValues {
  /** Own colours of a saved theme (missing = the theme's own colours). */
  colors?: CustomColors;
  accent: string;
  background: import("./Backgrounds").BackgroundId;
  backgroundMedia?: BackgroundMedia | null;
  backgroundBrightness: number;
  backgroundTint: number;
  backgroundDim: number;
  backgroundBlur?: number;
  radius: number;
  gap: number;
  transparency: number;
  fontFamily?: string;
  clockFont?: string;
  cardStyle?: CardStyle;
  /** Theme style: palette, scene, logo, mascot, particles and card decoration. Missing = Ember. */
  style?: StyleId;
  decor?: Decor;
}
export interface Theme { id: string; name: string; values: ThemeValues }
export const styleIds = ["ember", "xmas", "bear", "cozy", "cyber", "cats", "winter", "sakura", "ocean", "space", "flat"] as const;
export type StyleId = (typeof styleIds)[number];
export type Scheme = "dark" | "light";
export const particleIds = ["none", "embers", "pollen", "motes", "data", "paws", "snow", "glitter", "petals", "bubbles", "stars", "fireflies", "hearts", "leaves"] as const;
export type ParticleId = (typeof particleIds)[number];
export const logoIds = ["deck", "flame", "bear", "mug", "core", "cat", "flake", "bauble", "blossom", "jelly", "planet"] as const;
export type LogoId = (typeof logoIds)[number];
/** Personal adjustments of a theme style. Missing fields use the style's defaults. */
export interface Decor {
  scheme?: Scheme;
  particles?: ParticleId;
  /** 1 few, 2 some, 3 many. */
  amount?: 1 | 2 | 3;
  mascot?: boolean;
  cardDecor?: boolean;
  /** Touch feedback: themed burst, plain ripple or none. */
  feedback?: "theme" | "ripple" | "off";
  /** Animation strength: 1 calm, 2 gentle, 3 lively. */
  motion?: 1 | 2 | 3;
  logo?: LogoId;
}
export const gamingStats = ["fps", "frametime", "cpu", "gpu", "ram", "ping", "cputemp", "gputemp", "vram"] as const;
export type GamingStat = (typeof gamingStats)[number];
/** Stats on the Gaming page unless chosen otherwise in the settings. */
export const defaultGamingStats: GamingStat[] = ["fps", "cpu", "gpu", "ram"];
export interface PageOptions {
  gamingStats?: GamingStat[];
  gamingLibrary?: boolean;
  gamingQuick?: boolean;
  /** The last seconds were switched on with the page's own key, so the PC keeps 30 of them for it (host CaptureNeeds). */
  gamingClip?: boolean;
  mediaOutput?: boolean;
  discordTiles?: boolean;
  standbyWeather?: boolean;
  standbyCalendar?: boolean;
  standbyStatus?: boolean;
  standbySeconds?: boolean;
  /** "Nicht mehr zeigen" at the small hint that this agent is not set up (development/now.ts). */
  codexHintOff?: boolean;
  claudeHintOff?: boolean;
}
export type Orientation = "auto" | "landscape" | "portrait";
export interface Widget {
  id: string;
  kind: WidgetKind;
  /** Landscape place in the page's raster: 12 × 6, or 24 × 12 on a fine page (gridUnit.ts). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Own place in the portrait raster (6 × 12, fine page 12 × 24), once the page was arranged in portrait; see portrait.ts. */
  portrait?: { x: number; y: number; w: number; h: number };
  config: WidgetConfig;
}
export interface Page {
  id: string;
  name: string;
  widgets: Widget[];
  /** The widgets' places are in the fine raster (24 × 12, portrait 12 × 24); missing = 12 × 6 as always (gridUnit.ts). */
  fine?: true;
  /** Own pages of a phone or tablet: the side that arranges itself from the other one (devices/layout/follow.ts). "both":
   * nothing was placed by hand yet, the side changed next leads. Missing: both sides stay as they are, as on every page
   * from before 0.35. Editing state of the PC, never sent to a device. */
  follow?: "portrait" | "landscape" | "both";
}
/** What a step of a shortcut can do. Targets and values of each: actions/stepCheck.ts; the host's table: Services/Steps/StepTable.cs. */
export type StepKind = "app" | "package" | "folder" | "url" | "script" | "hotkey" | "game" | "file" | "focus" | "tool" | "settings" | "text" | "capture"
  | "media" | "spotify" | "volume" | "mic" | "audiodevice" | "audio" | "sleeptimer" | "hdr" | "brightness" | "oled" | "dnd" | "powerplan" | "power" | "view"
  | "theme" | "timer" | "speedtest" | "emberdeck" | "discord" | "ha" | "claude" | "codex" | "wait";
export interface Shortcut {
  id: string;
  label: string;
  /** A pause ("wait") is only a step, a Windows page ("system") only a tile. */
  type: Exclude<StepKind, "wait"> | "system";
  target: string;
  /** Belongs to the kind: a number, "on", "off", "toggle" or a word. */
  value?: string | number;
  arguments?: string;
  workingDirectory?: string;
  /** "Jedes Mal fragen", and beside `imported` the mark of a file's entry for older versions (actions/asking.ts). */
  confirm?: boolean;
  /** Came from a file and asks once, before its first start; "always": the switch is on as well. */
  imported?: true | "always";
  icon?: string;
  /** The line symbol by its name (editor/signs.ts); a picture (`icon`) counts before it. Without one it looks as before 0.36. */
  sign?: string;
  /** Belongs to one place only (a button of an own widget, a program's page): cards that show all leave it out. */
  own?: true;
  group?: string;
  steps?: ShortcutStep[];
}
/** One step of an action chain: what a shortcut does, without id and label. "audio" has the id of a saved audio profile
 * (settings.audioProfiles) as target, applied by the host like "audio.profile". */
export type ShortcutStep = Omit<Shortcut, "id" | "label" | "type" | "sign" | "own"> & { type: StepKind };
/** "Bedienung" of a phone or tablet layout (widgets/direct/controlStyle.ts): "auto" follows the device (phones start
 * with the direct controls, tablets with the buttons as on the PC), "direct" always uses them, "buttons" keeps the
 * buttons as long as they fit the card. The card size stays the safety net in every mode. */
export type ControlMode = "auto" | "direct" | "buttons";
/** "Audio-Insel" on tablets (legacy phone values are ignored): "auto" follows the PC's setting
 * (settings.audioIsland), "on" and "off" are the device's own. */
export type IslandMode = "auto" | "on" | "off";
/** Layout of one phone or tablet layout slot (see deviceLayouts.ts). "auto" shows the start dashboard without the
 * hidden widgets; "custom" shows its own pages. Devices are assigned to a slot on the PC (remote-devices.bin). */
export interface DeviceLayout {
  id: string;
  name: string;
  form: "phone" | "tablet";
  mode: "auto" | "custom";
  /** auto: hidden widget ids of the start dashboard. */
  hidden: string[];
  /** custom: own pages (same Page/Widget shapes as the panel). */
  pages?: Page[];
  /** custom: new panel widgets already offered ("Neu vom PC"). */
  seenPanelWidgets?: string[];
  /** The landscape places the update to 0.35 enlarged once, by widget id: where each card was and where it is now
   * (oldStrips.ts), until it is put back or kept. Editing state of the PC, never sent to a device. */
  widened?: Record<string, Record<"from" | "to", { x: number; y: number; w: number; h: number }>>;
  /** 0.7–1.4; default phone 0.9, tablet 1.0. */
  fontScale?: number;
  orientation?: Orientation;
  /** Raster of its own pages: 6 or 12 columns (coarse pages) or 24 (fine pages, gridUnit.ts). */
  columns?: import("./gridUnit").Columns;
  /** Automatic views (modes) on this device; default true. */
  autoViews?: boolean;
  /** Hardware in the fixed Gaming view. Widgets on editable pages keep their own choice. */
  gamingHardware?: WidgetConfig["display"];
  startPage?: number;
  /** Standby on the device (remote/Standby.tsx). The clock screen saver's design (missing = the plain dim time of
   * before 0.34) and its info lines (0.34, each shown only with the device's data areas: weather, calendar). */
  standby?: {
    dimNight: boolean; saver: "off" | "clock" | "black"; saverMinutes: number; shift: boolean;
    clockDesign?: import("./clock/clockConfig").ClockDesign; infoDate?: boolean; infoWeather?: boolean; infoCalendar?: boolean;
  };
  /** "Bedienung" (missing = "auto"). Sent to the device with its layout; no secret. */
  controlMode?: ControlMode;
  /** "Audio-Insel" on tablets (missing = "auto"). Sent to the device with its layout; no secret. */
  island?: IslandMode;
}
export interface Profile {
  version: 1;
  layouts: Record<Mode, Page[]>;
  /** Phone and tablet layouts (at most 8); missing = none. */
  deviceLayouts?: DeviceLayout[];
  shortcuts: Shortcut[];
  settings: {
    /** Interface language (missing = German: profiles from before 0.17 were German-only). */
    language?: import("./i18n").Language;
    background: import("./Backgrounds").BackgroundId;
    backgroundBrightness: number;
    backgroundTint: number;
    backgroundDim: number;
    accent: string;
    fontScale: number;
    /** Whole-interface zoom applied by the host (WebView2 ZoomFactor), like Windows display scaling. 1–2. */
    uiScale: number;
    /** Touching the panel leaves the mouse cursor where it was (host TouchCursorGuard). Default on. */
    keepCursor?: boolean;
    radius: number;
    gap: number;
    transparency: number;
    reducedTransparency: boolean;
    reducedMotion: boolean;
    /** No Windows taskbar on the panel while it is a secondary display (missing = on; host TaskbarService). */
    hideTaskbar?: boolean;
  /** Also show a taskbar button; by default EmberDeck runs from the notification area only. */
  taskbarButton?: boolean;
  /** "Sicherheit & Kompatibilität": the hint that Smart App Control can be turned on again (signed copy) was closed. */
  securityHintDismissed?: boolean;
    /** Startup animation of the logo (missing = on). */
    splash?: boolean;
    /** Audio island at the top centre while music plays (missing = on). */
    audioIsland?: boolean;
    /** The look of the music on the media page (missing = bars.ts defaultLook). Media widgets choose their own (WidgetConfig.visualizer). */
    visualizer?: import("./bars").VisualizerStyle;
    /** Music apps the media page and the large player leave out: both belong to no card, and every card keeps its own choice
     * (WidgetConfig.musicAppsHidden). Not in `pages`: versions up to 0.36 take no list there and would drop all of it. */
    musicAppsHidden?: string[];
    displayId: string;
    fullscreen: boolean;
    weather: {
      enabled: boolean;
      name: string;
      latitude: number;
      longitude: number;
      unit: "celsius" | "fahrenheit";
    };
    dockItems: DockItem[];
    autoMode: boolean;
    /** Set once the automatic view switch was turned off by default (0.19.1); afterwards the user's choice stays. */
    autoModeReviewed?: boolean;
    /** Theme editor: own colours for cards, windows, particles and the tint of the whole interface. */
    colors?: CustomColors;
    /** Own accent colours kept next to the theme's (at most 12). */
    savedAccents?: string[];
    gameProcesses: string[];
    modeDelay: number;
    standbyAfter: number;
    dnd: boolean;
    sound: boolean;
    popupSeconds: number;
    notificationSources: string[];
    /** Raster of the Start pages: 12 columns (default), 6 (coarse, two columns as one) or 24 (fine: 24 × 12, every Start
     * page marked fine, see gridUnit.ts). */
    columns: import("./gridUnit").Columns;
    /** Raster of Home pages: by window shape (default), or always landscape (12 × 6) / portrait (6 × 12). */
    orientation?: Orientation;
    /** Evening profile: darker background between two hours (wraps past midnight). */
    evening?: { enabled: boolean; from: number; to: number; brightness: number };
    /** Customised automatic mode switching; missing = previous fixed behaviour. */
    modeRules?: Partial<import("./modes").ModeRules>;
    /** Discord text channels (read-only over the local interface, opt-in) and the channels pinned for quick access. */
    discordText?: boolean;
    discordTextFavorites?: { id: string; name: string; guildId: string; guildName: string }[];
    /** "Limits von selbst aktualisieren": automatic limit probes (a small request on the person's Claude plan). Off by default. */
    claudeLimitsAuto?: boolean;
    /** "Akkustand von Funkempfängern abfragen": false = no battery query is sent to receivers (missing: on). */
    batteryReceivers?: boolean;
    /** Every finished answer of an observed Claude session becomes a notification (default: only turns of a minute or longer). */
    claudeTurnNotices?: boolean;
    /** Game library: favourites, hidden or renamed entries and games added by hand (see gameLibrary.ts). */
    games?: import("./gameLibrary").GameSettings;
    /** Discord voice channels pinned for one-tap joining in the Discord widget. */
    discordFavorites?: { id: string; name: string; guildId: string; guildName: string }[];
    /** Own picture/video/slideshow/Wallpaper Engine background; null or missing = drawn motif. */
    backgroundMedia?: BackgroundMedia | null;
    /** Blur of a picture or video background in px (0–30). */
    backgroundBlur?: number;
    /** Installed Windows font for the whole interface and for clocks; missing = Segoe UI Variable. */
    fontFamily?: string;
    clockFont?: string;
    /** Independent of theme colours and per-card customisation. Absent until the user chooses. */
    interfaceDesign?: InterfaceDesign;
    /** How clear or milky the glass of the Glass design is; missing = normal. */
    glassStrength?: GlassStrength;
    /** Default card look. */
    cardStyle?: CardStyle;
    /** Theme style and its personal adjustments (missing = Ember with defaults). */
    style?: StyleId;
    decor?: Decor;
    /** Accent follows the album cover or the game artwork while one is shown. */
    autoAccent?: boolean;
    /** Media view shows the blurred album cover as background. */
    dynamicBackground?: boolean;
    /** Own saved themes and the theme each view uses (missing = the normal settings). */
    themes?: Theme[];
    modeThemes?: Partial<Record<Mode, string>>;
    /** What was there before a theme with a season (season.ts): the look, and for each view that uses one its theme ("" = none).
     * It comes back by itself once the season is over, and is gone once the person chooses something else. */
    beforeSeason?: { look?: ThemeValues; views?: Partial<Record<Mode, string>> };
    /** Global hotkeys (registered by the host only while enabled). */
    hotkeys?: import("./hotkeys").HotkeySettings;
    /** Clock with 24 hours (default) or 12 hours (AM/PM). */
    clock24?: boolean;
    /** Network rates in Mbit/s (default, like internet contracts) or MB/s (like downloads). */
    rateUnit?: "mbit" | "mbyte";
    /** Address the internet ping goes to (an IP address; missing = 1.1.1.1). The host reads it when a ping starts. */
    pingTarget?: string;
    /** Version that last saved the profile (written by the host on every save); a newer one than the running
     *  version is shown once at start. */
    savedBy?: string;
    /** Migration state of the profile (profileSchema in profile.ts); missing = before 0.26. */
    schema?: number;
    /** What the fixed pages show. */
    pages?: PageOptions;
    /** Standby (0.34, standby/standbyDesign.ts): the template its page came from, background, photos, album cover and
     * slow drift. Missing = "Klassisch" on the theme's background, the view of before. The page is layouts.standby. */
    standby?: import("./standby/standbyDesign").StandbyDesign;
    /** Hardware brightness (DDC/CI, 0–100) of the dashboard monitor per view; missing = unchanged. */
    viewBrightness?: Partial<Record<Mode, number>>;
    /** Saved widget builder templates. */
    widgetTemplates?: import("./custom").WidgetTemplate[];
    /** Audio profiles: output, microphone and volumes applied together (see audioProfiles.ts). */
    audioProfiles?: import("./audioProfiles").AudioProfile[];
    /** Updates from GitHub (missing = "auto"): see UpdateMode. Profiles from before 0.32 may still hold the old "off";
     * loading turns it into "manual" (migration 7). */
    updateMode?: UpdateMode | "off";
    /** Before 0.17: false = no automatic check; read once as updateMode "manual" (loadSavedProfile), then removed. */
    updateCheck?: boolean;
    /** Before 0.32: the version whose notice was dismissed for good. No longer used (mode "manual" reminds at every
     * start); removed by migration 7. */
    updateSkip?: string;
    /** 0.32 only (opt-out "Anonyme Nutzungszahlen"): true = told and on, false = switched off. No longer used: the
     * decision lives on the PC (host UsageStats, file usage-consent), never in the profile, so an
     * imported or restored profile can never switch it on. The host reads this once when it migrates a 0.32 data
     * folder; migration 8 removes it from every profile. */
    usageStats?: boolean;
    /** First-run setup, tour and "what's new" state (missing = profile from before 0.14: no setup). */
    onboarding?: Onboarding;
  };
}
export const interests = ["gaming", "monitor", "media", "smarthome", "ai", "communication", "productivity", "info"] as const;
export type Interest = (typeof interests)[number];
/** Every step in the order the setup shows them; a path leaves out what does not apply (onboarding/state.ts). */
export const setupSteps = ["welcome", "usage", "display", "device", "rights", "usb", "network", "pair", "devicelayout", "keepawake", "interests", "preset", "design", "integrations", "summary"] as const;
export type SetupStep = (typeof setupSteps)[number];
/** Steps of earlier versions a saved setup may still name ("Wie verbinden?", until 0.34); onboarding/state.ts resumeStep
 * says where such a setup goes on. */
export const retiredSetupSteps = ["connect"] as const;
export type SavedSetupStep = SetupStep | (typeof retiredSetupSteps)[number];
/** How EmberDeck is used: a panel next to the PC, phones and tablets, or both (remote.json on the PC, never the profile). */
export const usages = ["panel", "devices", "both"] as const;
export type Usage = (typeof usages)[number];
/** The kind of device the setup pairs (step "Welches Gerät?") and how it connects: iPhone and iPad over the Wi-Fi only;
 * an Android device gets the app over the USB cable once and then uses the Wi-Fi ("both"), or stays on the cable ("usb":
 * "Ich nutze nur das Kabel"). "wlan" for an Android device only in setups saved until 0.34. "android": an Android device
 * nobody called a phone or a tablet (a setup saved until 0.34, one found on the cable). */
export const setupDeviceKinds = ["iphone", "ipad", "android-phone", "android-tablet", "android"] as const;
export type SetupDeviceKind = (typeof setupDeviceKinds)[number];
export const setupVias = ["wlan", "usb", "both"] as const;
export type SetupVia = (typeof setupVias)[number];
export interface Onboarding {
  /** Finished or skipped: the setup does not open by itself again (it can be restarted from Hilfe & Info). */
  setup?: "done" | "skipped";
  /** Step of a setup in progress (resumes here after a restart). */
  step?: SavedSetupStep;
  /** "remote": only the phone and tablet part, run again from the update card (onboarding/remoteOffer.ts). */
  path?: "quick" | "custom" | "remote";
  /** The usage chosen in a setup in progress (preselected from the installer). Only the setup's own memory: the PC keeps
   *  the usage in remote.json; it is applied with "Weiter" on the usage step and removed when the setup ends. */
  usage?: Usage;
  /** Template chosen for phone and tablet (a preset id, applied to the Start dashboard at the end); missing = "Wie mein
   *  PC-Dashboard". Removed when the setup ends. */
  devicePreset?: string;
  /** The kind of device chosen in the setup ("Welches Gerät?"): decides the way (the cable first only for Android) and, for
   *  a device that has not said it, the platform in the later steps. Removed when the setup ends. */
  remoteDevice?: SetupDeviceKind;
  /** How the Android device connects: missing or "both" = the cable, then the Wi-Fi; "usb" = the person stays on the cable.
   *  Removed when the setup ends. */
  remoteVia?: SetupVia;
  /** The device paired in this run (its id on the PC), so a setup that was interrupted still gives it its layout and
   *  orientation; counts only while the PC knows it. Removed when the setup ends. */
  pairedDevice?: string;
  /** Opened again from Hilfe & Info: the current profile is saved as a profile slot before anything is replaced. */
  rerun?: boolean;
  /** A re-run: the PC's usage, remote access and hidden start from before it, so "Abbrechen" gives them back – also after
   *  a restart in the middle. Only the setup's own memory: removed when the setup ends (the PC keeps them in remote.json). */
  rerunBefore?: { usage: Usage; enabled: boolean; startHidden?: boolean };
  /** Re-run: the chosen preset replaces the Start pages or is added as new pages. */
  apply?: "replace" | "add";
  interests?: Interest[];
  preset?: string;
  tour?: { done: string[]; dismissed?: boolean; resume?: { chapter: string; step: number } };
  /** The tour offered after the setup is not answered yet: a restart (an update installed while EmberDeck was hidden) brings
   *  the card back, once (shell/useTour.ts). */
  tourOffer?: boolean;
  /** Version whose "what's new" was shown. */
  seenVersion?: string;
  /** The question about the design (Classic or Glass, onboarding/newsTour.ts designQuestionDue) was passed with "Weiter"
   *  while what's new was still open: it does not come again, also after a restart. */
  designAsked?: boolean;
  /** Versions of the what's-new tours that were offered (on the card, also when closed) or started in Hilfe & Info
   *  (onboarding/newsTour.ts). Separate from `seenVersion`: a quiet release moves that on without offering anything.
   *  Missing = every tour up to `seenVersion` (migration 9 in profile.ts writes it). */
  toursOffered?: string[];
  /** Invitation to the community server (see community.ts): times in ms since 1970. */
  community?: CommunityOffer;
  /** Since 0.26.0 the Claude limits refresh by themselves only when switched on. A profile from before that never
   *  chose gets a one-time card about it (migration 4 in profile.ts, shell/ClaudeLimitsNotice.tsx); answered = removed. */
  claudeLimitsNotice?: boolean;
  /** The one-time card about phone and tablet for a profile from before them (migration 5 in profile.ts,
   *  onboarding/remoteOffer.ts); a new profile never has it. Not a secret: it moves with the profile. */
  remoteOffer?: RemoteOffer;
}
export interface RemoteOffer {
  /** "Später" once: shown again from this time (ms since 1970), and only this one more time. */
  later?: number;
  /** "Einrichten" or "Kein Interesse": never offered by itself again (Einstellungen → Handy & Tablet stays). */
  done?: boolean;
}
export interface CommunityOffer {
  /** First start with the invitation after the setup; it waits a few days from here. */
  since?: number;
  /** "Später" once: shown again at the earliest from this time, and only this one more time. */
  later?: number;
  /** Joined, already a member or declined: never offered by itself again (the link stays in Hilfe & Info). */
  done?: boolean;
}
export interface Sensor {
  id: string;
  name: string;
  group: string;
  kind: string;
  unit: string;
  value: number | null;
  /** Temperatures only: lowest and highest value since EmberDeck started or "Min/Max zurücksetzen" (host SensorRange). */
  min?: number;
  max?: number;
}
export interface AudioDevice {
  id: string;
  name: string;
  flow: "Render" | "Capture";
  volume: number;
  mute: boolean;
  active: boolean;
  /** Default device for calls (Windows "communications" role); can differ from the default one (`active`). An output:
   * the default one then moves everything but calls. */
  communications?: boolean;
}
export interface AudioSession {
  id: string;
  deviceId: string;
  name: string;
  /** Windows reports a running stream; it can be silent. */
  playing?: boolean;
  /** Missing on phones and tablets. */
  pid: number;
  volume: number;
  mute: boolean;
  /** The program made a sound (or is in a call) at most 30 s ago ("now") or 5 minutes ago ("recent"); "recent" also as
   * long as it is silenced by EmberDeck. Without `levels` it is what was heard before they went away. */
  heard?: "now" | "recent";
  /** Of all sessions of its program the one heard last: its volume is the program's. */
  lead?: boolean;
  /** The program uses a microphone in a call. Never sent to phones and tablets. */
  mic?: boolean;
  /** Readable name and icon address of the program (of `owner`, if there is one). "Web-App" is a host text: show with t(). */
  title?: string;
  icon?: string;
  /** Process name of the program this one is a part of (a web view, a helper process). */
  owner?: string;
  /** Windows' system sounds / a program of Windows itself or EmberDeck's own sounds. */
  system?: boolean;
  helper?: boolean;
  /** Belongs to the running game; on a device only with the data area "Spiele". */
  game?: boolean;
}
export interface Media {
  available: boolean;
  source?: string;
  /** Catalogue name of the playing app (Apple Music, Amazon Music …), when known. */
  appName?: string | null;
  title?: string;
  artist?: string;
  album?: string;
  cover?: string;
  playing?: boolean;
  position?: number;
  /** Unix ms at which the player reported `position`; the UI extrapolates from there while playing. */
  positionAt?: number;
  duration?: number;
  controls?: {
    play: boolean;
    next: boolean;
    previous: boolean;
    seek: boolean;
    shuffle: boolean;
    repeat: boolean;
  };
  shuffle?: boolean;
  repeat?: string;
  /** App ids of all players Windows knows right now (the shown one is `source`). */
  sessions?: string[];
  /** Their catalogue names in the same order ("": none known). */
  sessionNames?: string[];
  /** The shown player was picked by the person ("media.source"), not chosen automatically. */
  chosen?: boolean;
  /** The program in the mixer this player sounds through: the key of its column (mixer.ts Program.key). Missing: it has no audio session,
   * or nobody knows which one is its. */
  mixer?: string;
}
/** An open player and what it plays ("media.players"). `source`: its id as in `Media.sessions`; `name`: as in `sessionNames` ("": not a
 * known app); `title` null: it does not say. */
export interface OpenPlayer { source: string; name: string; title: string | null; artist: string | null; cover: string | null; playing: boolean }
export interface AgentSession {
  id: string;
  title: string;
  cwd: string;
  status: string;
  owned: boolean;
  /** Claude session run natively by EmberDeck (print mode) instead of a terminal. */
  headless?: boolean;
  startedAt?: string;
  model?: string;
  turnId?: string;
  step?: string;
  /** The text of the current (or last) turn; the conversation before it comes with "agents.session". */
  output?: string;
  /** How many turns of the conversation are finished; missing when nobody counted them (a conversation of another program). */
  turnCount?: number;
  /** While a turn runs: since when. */
  turnStartedAt?: string;
  error?: string;
  updatedAt?: string;
  telemetryAt?: string;
  context?: { usedPercent: number | null; size: number | null; updatedAt: string };
  /** Codex: `last` is the latest model call (context use), `total` the sum over the whole thread. */
  tokenUsage?: { last?: TokenBreakdown; total?: TokenBreakdown; modelContextWindow?: number };
  /** Claude task started by EmberDeck: tokens of its latest turn (from the result event; no costs). */
  usage?: { inputTokens: number; outputTokens: number };
  plan?: { step: string; status: string }[];
}
export interface TokenBreakdown {
  totalTokens: number;
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
  reasoningOutputTokens?: number;
}
export interface RateWindow {
  usedPercent: number;
  windowDurationMins: number | null;
  resetsAt: number | null;
}
/** How far an agent is set up; the interface shows exactly one next step for each (agents/AgentConnection.tsx). */
export type AgentSetup =
  /** EmberDeck was started without agents. */
  | "off"
  /** The first check has not finished yet. */
  | "checking"
  /** The program was not found on this PC. */
  | "missing"
  /** The installer window EmberDeck opened is still open. */
  | "installing"
  /** Found, nobody signed in. */
  | "signedOut"
  /** Codex: signed in, but not with ChatGPT; EmberDeck starts no task with it. */
  | "otherAccount"
  /** A sign-in EmberDeck started is running. */
  | "signingIn"
  /** Found, but it did not start or answer; `problem` says why. */
  | "failed"
  /** Tasks can start (Codex also while its idle app server is paused). */
  | "ready";
export interface AgentConnection {
  setup: AgentSetup;
  version?: string | null;
  /** A host text about the last step that failed. */
  problem?: string | null;
  /** Windows' package manager is there: "agents.install" can open it. */
  canInstall?: boolean;
  /** The running sign-in: a page in the browser, a page that wants `code`, or Claude Code's own window. */
  login?: { way: "browser" | "code" | "window"; code?: string | null; since: string } | null;
}
/** One contribution to a conversation ("agents.session"). */
export interface AgentTurn {
  who: "you" | "agent";
  text: string;
  at?: string | null;
}
export interface AgentState {
  status: string;
  /** Only on the PC; a phone or tablet never gets it. */
  connection?: AgentConnection;
  connectionId?: string;
  installed?: boolean;
  observationEnabled?: boolean;
  /** Claude: the opt-in approval hook for external sessions is in Claude's settings. */
  approvalsEnabled?: boolean;
  statusLineEnabled?: boolean;
  telemetryAt?: string;
  auth?: { loggedIn: boolean; authMethod: string };
  account?: { type: string; email?: string; planType?: string };
  limits?: { rateLimits?: { primary?: RateWindow; secondary?: RateWindow; planType?: string } };
  limitsAt?: string;
  /** Claude: a limit probe is running right now. */
  limitsProbing?: boolean;
  limitsBlocked?: "testCopy" | "agentsOff";
  /** Claude: the last probe was answered without limits. */
  limitsProbeEmpty?: boolean;
  /** Claude: the last probe got no answer in time, or Claude ended with an error. */
  limitsProbeError?: "timeout" | "failed" | null;
  /** Claude: "Limits von selbst aktualisieren" is on. */
  limitsAuto?: boolean;
  models?: {
    id: string;
    model: string;
    displayName: string;
    isDefault: boolean;
    description?: string;
    hidden?: boolean;
    supportedReasoningEfforts?: { reasoningEffort: string; description?: string }[];
    defaultReasoningEffort?: string;
  }[];
  /** Claude: the thinking levels the installed program knows; empty or missing when it has no such option. */
  efforts?: string[];
  sessions: AgentSession[];
}
/** A stretch of time in which one task of an agent worked or waited for the person (host AgentActivity). */
export interface AgentSpan {
  agent: "codex" | "claude";
  state: "working" | "waiting";
  /** ISO times on the PC's clock (hostClock.ts); `to` null: it still goes on. */
  from: string;
  to: string | null;
  /** On the last stretch of a turn only. "lost": the connection to the agent broke off, or EmberDeck was closed. */
  end?: "done" | "failed" | "stopped" | "lost";
  /** Which task: the id of the entry in `codex.sessions` / `claude.sessions` (it may have left that list). Only on the PC; on a phone
   * or tablet two tasks at the same time are just two stretches. */
  session?: string;
}
/** "agents.activity": the last two hours, by their beginning, oldest first. `since`: from when on EmberDeck knows (two hours ago, or
 * its own start); a stretch that has gone on for longer begins before it. */
export interface AgentActivity { since: string; spans: AgentSpan[] }
export interface Monitor {
  id: string;
  deviceName: string;
  /** As Windows' own settings count (the host's ScreenNumbers.cs): its name is made of it (screens/monitorName.ts). Never saved. */
  number?: number;
  primary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Windows display scaling (1 = 100 %). */
  scale?: number;
  portrait?: boolean;
  /** Windows maps a touch digitizer to this monitor. */
  touch?: boolean;
}
/** One person in the selected voice channel (Discord RPC voice state; avatarData is added by the host). */
export interface DiscordVoiceMember {
  nick?: string;
  /** Muted locally by this user. */
  mute?: boolean;
  user: { id: string; username: string; global_name?: string | null; avatar?: string | null; avatarData?: string };
  voice_state?: { mute?: boolean; deaf?: boolean; self_mute?: boolean; self_deaf?: boolean; suppress?: boolean };
}
/** Somebody in a voice channel this account is not in ("discord.members"). `mute`: nobody hears them (muted by themselves or the
 * server, also while deafened); `deaf`: they hear nobody. `avatarData` as in the call; missing: none, not loaded yet, or left out. */
export interface DiscordPerson { id: string; name: string; mute: boolean; deaf: boolean; avatarData?: string }
/** Who sits in a voice channel: `count` all of them, `people` the first 25. */
export interface DiscordRoom { count: number; people: DiscordPerson[] }
export interface DiscordState {
  ready: boolean;
  message?: string;
  /** The signed-in user; avatarData is the profile picture as a data URI (GIF when animated), added by the host. */
  user?: {id: string; username: string; global_name?: string; avatar?: string | null; avatarData?: string | null};
  /** The call the user is in; Discord gives some no name (private ones). `since`: when they came in, noted by the host. */
  voice?: {id: string; name?: string | null; guild_id?: string; since?: string; voice_states?: DiscordVoiceMember[];
    /** The call's server with its logo (a data URI), sent by the host with the call itself; missing for a private call and while it is not known. On a phone or tablet `id` is a handle
     * that "channels" and "servers" take as well. */
    guild?: {id: string; name: string; icon?: string | null} | null};
  audio?: {mute: boolean; deaf: boolean; /** `device_id`: the microphone chosen in Discord, "default" for the usual one; on a phone or tablet its handle, missing where the PC cannot tell. */ input?: {volume: number; device_id?: string}; output?: {volume: number}};
  /** Whether the signed-in account is on the EmberDeck community server (checked locally by the host); null = unknown. */
  community?: boolean | null;
  /** Text channels (opt-in): switched on, granted by Discord, refused for this application, channel being watched. */
  text?: { enabled: boolean; granted: boolean; refused: boolean; watching?: string | null };
}
export interface Game { id: string; title: string; source: string; process: string; artwork?: string }
export interface Place { id: number; name: string; latitude: number; longitude: number; admin1?: string; country?: string }
export interface Snapshot {
  game?: Game;
  /** Frames per second of the running game (ETW, host FpsService); status explains a missing value. */
  fps?: { value: number | null; low1?: number | null; low01?: number | null; frameTime?: number | null; frames?: number[] | null; status: string | null; source?: "app" | "service" | null; needsPermission: boolean };
  /** Last track that played (kept by the host), for "Weiterhören" on the Media page. */
  mediaLast?: { title: string; artist?: string; album?: string; cover?: string | null; source?: string; app?: string | null; appName?: string | null; at?: string } | null;
  discord?: DiscordState;
  /** User ids speaking right now in the selected voice channel (pushed live from Discord events). */
  discordSpeaking?: string[];
  /** The monitor EmberDeck's window is on, also a small one; `deckMonitor`: the one it fills (its id), null while it fills none. */
  dashboardDeviceName?: string;
  deckMonitor?: string | null;
  cpuTemperatureIssue?: string | null;
  /** Model names read locally once (host HardwareNames): processor from the registry, memory type and speed from WMI
   * (e.g. "DDR5-6000"). The graphics card's name comes with its sensors. */
  hardwareNames?: { cpu?: string | null; memory?: string | null } | null;
  time?: string;
  /** Sensor readings. While something shows them (demand "sensors": hardware card, Gaming view, sensor status, a built
   * widget with a sensor) the host reads them with every update (2 s, 5 s on battery); otherwise every 15 s for the
   * warnings. */
  sensors: Sensor[];
  /** Why sensors are missing (German host text, shown through t()): some hardware sensors are not accessible, or
   * "Die Sensoren antworten nicht." after three updates in a row in which the reading hung or failed. */
  sensorError?: string;
  /** Unix time in ms of the last successful sensor reading (missing before the first): the age of `sensors`. */
  sensorsAt?: number | null;
  /** True while sensors are shown (demand "sensors") and the newest successful reading is older than 10 s (a reading
   * that hangs or fails): the values are old and are shown greyed with their time. Never true while nothing shows
   * sensors (they are read slowly on purpose then). */
  sensorsStale?: boolean;
  /** The activity reading (foreground, idle time) did not answer three updates in a row; the values are old. */
  activityStale?: boolean;
  /** `levels`: the host reads levels, so a session without `heard` is silent. Missing: nobody knows, a running stream
   * (`playing`) has to stand in. */
  audio?: { devices: AudioDevice[]; sessions: AudioSession[]; levels?: true };
  audioError?: string;
  media?: Media;
  mediaError?: string;
  oledActive: boolean;
  /** The PC window has the Windows title bar (window mode: setup before a screen is chosen, "Handy & Tablet", full
   * screen off, a missing panel); false or missing: borderless full screen on the panel, where the strip at the top edge
   * moves the window (shell/WindowGrip.tsx). Never sent to a phone or tablet. */
  titleBar?: boolean;
  monitors: Monitor[];
  haStatus: string;
  /** States read from Home Assistant on the last connect (one line per rule). */
  haCheck?: string[];
  /** Controllable Home Assistant entities (lights, switches, scenes …) and calendars with live state. */
  /** Controllable Home Assistant entities; attributes holds only what the finer controls need (see haControls.ts).
   * Only the entities widgets show (reported with "ha.watch", haInterest.ts) and every calendar; all of them until the
   * interface reported its list. Pickers read the full list with "ha.controls" (useHaCatalog). Changes come as a patch
   * at most every 250 ms. */
  haControls?: import("./haControls").HaControl[];
  network?: { connected: boolean; name?: string; wireless?: boolean; linkMbps?: number | null; downBytes?: number | null; upBytes?: number | null; pingRouter?: number | null; pingInternet?: number | null; lossPercent?: number | null };
  codex: AgentState;
  claude: AgentState;
  /** Another number whenever "agents.activity" has something new (a task began, waits, goes on or ended): read it again then.
   * Between two numbers only the stretches that still go on grow. It begins again with every start of EmberDeck. */
  agentActivity?: number;
  /** attention: what Windows reports for interruptions (SHQueryUserNotificationState): "busy" (an app wants no
   * interruptions), "fullscreen" (Direct3D full screen), "presentation", "quiet" (focus or quiet time), "normal". */
  /** `processes`: only the entries of settings.gameProcesses that run now (lower case, without ".exe", sorted), never
   * the names of all programs. Read only while such names are set, from a process list at most 10 s old (game detection
   * reads one every few seconds). `foreground` and `idleSeconds` come with every update (the mode triggers and
   * "Entwicklung" compare against `foreground`). `attention` is "normal" while EmberDeck's own deck is in front. `front`: the program
   * in front for cards that follow it (WidgetConfig.programs), lower case without ".exe"; null while none does. */
  activity?: { foreground: string; idleSeconds: number; processes: string[]; front?: string | null; attention?: "normal" | "busy" | "fullscreen" | "presentation" | "quiet" | "unknown" };
  resources?: { workingSetMB: number; cpuSeconds: number };
  /** Updates from the GitHub releases (host UpdateService). Error texts are German host texts. */
  update?: UpdateState;
  /** Only on a phone or tablet with the right "PC-Aktionen": the update it may confirm (host RemoteUpdateOffer), missing while
   * there is none. `update` itself never leaves the PC. */
  updateOffer?: UpdateOffer;
  /** Windows protection and EmberDeck parts it blocks (host SecurityCheck); missing until the first check ran. */
  security?: SecurityReport;
  /** Music sleep timer (host SleepTimerService). */
  sleepTimer?: import("./featureConfig").SleepTimerState;
  /** Drives, wireless device batteries and power plans: only while something on screen shows them (demand.ts). */
  storage?: import("./featureConfig").StorageState;
  batteries?: import("./featureConfig").BatteryState;
  powerPlan?: import("./featureConfig").PowerPlanState;
  /** The top programs while a hardware detail view is open (demand "processes", host ProcessSampler): names, processor
   * share, private working set, graphics load and video memory; never paths, command lines or window titles. */
  processes?: import("./widgets/hardware/hardwareTypes").ProcessTop;
  /** The speed test's state, from the first test of this run on (host SpeedTestService). */
  speedtest?: import("./widgets/hardware/hardwareTypes").SpeedTestState;
  /** HDR of each screen while a card shows it (demand "hdr", host HdrScreens): left to right, EmberDeck's own last; `id` as in
   * `monitors`. Missing: not read yet. Never sent to a phone or tablet, which asks "display.list". */
  hdr?: import("./hdr/hdrStates").HdrScreenState[];
  /** Captures ("Aufnahme"): the screens, what is being taken, how the last one ended. Never sent to a phone or tablet. */
  capture?: import("./capture/captureTypes").CaptureState;
  /** The notifications of phones (0.36). They stay in the memory of this PC and never go to any device or into a report. */
  phone?: import("./phone/phoneState").PhoneNotices;
  /** The files phones and tablets sent, from the first card that shows them on (demand "files"). Never to a device either. */
  files?: import("./phone/phoneState").PhoneFiles;
}
/** An EmberDeck part Windows may stop: "restart" (EmberDeck.exe: start, autostart, after updates), "cpuSensor" (the
 * service for CPU temperature and FPS), "uninstaller", "update" (the update installer), "modules" (libraries
 * EmberDeck loads), "programs" (a program started from a shortcut, game or music tile). */
export type SecurityPart = "restart" | "cpuSensor" | "uninstaller" | "update" | "modules" | "programs";
/**
 * state: "blocked" only with proof (evidence "probe": Windows refused a test start; "service": the service manager
 * logged the block; "launch": a real start failed). "suspected": it fits a block ("event": blocked earlier, "missing":
 * the file is gone). "ok": Windows lets it start. cause: who blocks it.
 */
export interface SecurityComponent {
  id: SecurityPart;
  state: "ok" | "blocked" | "suspected" | "untested" | "absent";
  evidence: "probe" | "service" | "launch" | "event" | "missing" | "none";
  cause: "smartAppControl" | "appControl" | "appLocker" | null;
  lastBlocked: string | null;
  /** File name of a blocked program (only for "programs"). */
  detail: string | null;
}
export interface SecurityReport {
  checkedAt: string;
  windows: { build: number; revision: number; version: string };
  /** reenable: how Smart App Control can be turned on again on this build ("direct" in Windows Security, "reset" only
   * by resetting Windows, "check": Windows Security shows it). */
  smartAppControl: { state: "on" | "off" | "evaluation" | "unavailable" | "unknown"; source: string; reenable: "direct" | "reset" | "check" };
  smartScreen: "on" | "off" | "unknown";
  /** Authenticode of this EmberDeck.exe. */
  signature: { state: "trusted" | "notSigned" | "untrusted" | "unknown"; publisher: string | null };
  components: SecurityComponent[];
  summary: "ok" | "attention" | "blocked";
  /** Signed and trusted while Smart App Control is off: it could be turned on again. */
  reenableHint: boolean;
}
/**
 * "auto": the host checks GitHub, and a newer signed release is downloaded and installed by itself after a short
 * countdown with "Später" (not while a game runs). "manual": only the notice; installing waits for "Jetzt
 * aktualisieren". "off": no automatic check ("Jetzt suchen" still works).
 */
export type UpdateMode = "auto" | "manual";
export const updateModes: readonly UpdateMode[] = ["auto", "manual"];

/** "Anonyme Nutzungszahlen" (host UsageStats): the decision on this PC ("usage.consent"). `prompt`: ask now (not
 * decided, in a copy that can send); `sends`: this copy sends at all (not a test, showcase, portable or Debug copy);
 * `previous`: counting was on by itself before (0.32), which the question says; `at`/`source`: when and where it was
 * decided ("setup-preselected": the installer's box, which is ticked in advance; "setup", "prompt", "settings",
 * "legacy-off"). */
export interface UsageConsentState {
  state: "unknown" | "granted" | "denied";
  at?: string | null;
  source?: string | null;
  previous?: "on" | null;
  prompt: boolean;
  sends: boolean;
}
/** The public community numbers ("usage.community"): aggregates of the counting service, fetched without any ID. */
export type CommunityNumbers =
  | { ok: true; at: string; live: number; day: number; week: number; month: number }
  | { ok: false; reason: "offline" | "unavailable" | "invalid" | "stale" };
export interface UpdateState {
  status: "idle" | "checking" | "current" | "available" | "downloading" | "verifying" | "installing" | "error";
  current: string;
  latest?: string | null;
  notes?: string | null;
  /** Release page on GitHub (opened through the host command "update.page"). */
  page?: string | null;
  error?: string | null;
  checkedAt?: string | null;
  /** Download progress of the installer in percent. */
  progress?: number | null;
  /** Installed copies update themselves; portable and test copies only get the notice. */
  canInstall: boolean;
  /** When GitHub published the release (missing = unknown: then mode "auto" never installs it by itself). */
  publishedAt?: string | null;
  /** A version whose update did not arrive (installer failed or EmberDeck came back with the old version): mode "auto"
   * does not try it again; "Jetzt aktualisieren" repairs with the kept installer. A newer release lifts it. */
  failedVersion?: string | null;
  /** "game": an automatic update found a game running right before the start and waits (the verified download stays). */
  deferred?: "game" | null;
  /** The download in the background (0.32): "loading", "ready" (verified installer on disk, installing starts at once) or
   * "failed" (tried again later; "Jetzt aktualisieren" then loads in the foreground). Missing/null: not started. */
  prepared?: "loading" | "ready" | "failed" | null;
  /** Background attempts that failed in a row (mode "auto" downloads in the foreground only after 3). */
  prepareFailures?: number;
  /** This copy is installed for the current user only (no Windows confirmation when installing). */
  perUser?: boolean;
  /** `error` is about an installation that did not happen, not about a check. */
  installFailed?: boolean;
}
/** What a phone or tablet knows of an update it may confirm (remote/UpdateCard.tsx): downloaded and verified on the PC, and not
 * coming by itself. "failed": the last attempt did not work out. `confirm`: Windows asks once at the PC (installed for all
 * users). */
export interface UpdateOffer {
  version: string;
  state: "ready" | "installing" | "failed";
  confirm: boolean;
}
export interface PendingRequest {
  key: string;
  agent: string;
  connectionId: string;
  sessionId: string;
  project: string;
  method: string;
  payload: Record<string, unknown>;
  choices: string[];
  createdAt: string;
  /** What became of it is unclear (the answer did not arrive, EmberDeck was restarted): listed for ten minutes, never
   * answerable. Requests that were answered or withdrawn leave the list at once (host RequestBroker). */
  stale: boolean;
}
export interface Notification {
  id: string;
  source: string;
  title: string;
  message: string;
  priority: string;
  time: string;
  read: boolean;
}
export interface Weather {
  provider: string;
  attribution: string;
  updatedAt: string;
  /** Set when a refresh failed and this is the last weather of the place: the reason (host text). */
  stale?: string;
  /** Only to a phone or tablet: this is what the PC had at once, and it is fetching newer weather meanwhile. */
  renewing?: boolean;
  data: {
    /** `apparent_temperature`: what it feels like (0.35.2). This and both chances of rain (percent) are missing in weather
     * kept from before; an hour or day the provider has no chance for is null. */
    current: { time: string; temperature_2m: number; weather_code: number; is_day: number; apparent_temperature?: number };
    hourly: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
      precipitation_probability?: (number | null)[];
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      /** Sunrise and sunset at the place ("2026-12-20T08:15", the place's clock) and the seconds of daylight (0.34, the
       * clock's day arc); missing in weather kept from before. */
      sunrise?: string[];
      sunset?: string[];
      daylight_duration?: number[];
      precipitation_probability_max?: (number | null)[];
    };
    current_units: { temperature_2m: string };
    /** Offset of the place's clock from UTC (Open-Meteo, timezone=auto). */
    utc_offset_seconds?: number;
  };
}
