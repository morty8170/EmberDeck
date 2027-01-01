// Every command the host accepts, with its arguments and its answer: the typed side of the host's allowlist
// (MainWindow.Commands() in src/EmberDeck/MainWindow.Bridge.cs). `call` (bridge.ts) and `run` (DeckContext) take only
// these names, so a misspelt command, a wrong field or a field of the wrong type is a compiler error.
// bridgeContract.test.ts compares this list with the host's table in both directions and reads it from this text:
// one entry per command, two spaces in, the name in quotes ("name": …); commands whose answer depends on the arguments
// list one variant per kind ("discord.action", "github.details", "spotify.read"), and the arguments pick it.
// Answers come as the host serialises them (camelCase, missing values as null). No runtime code: types only.
import type { AppInfo } from "./DeckContext";
import type { UiErrorReport } from "./errorReport";
import type { AudioProfile, AudioProfileResult } from "./audioProfiles";
import type { CaptureItem, CaptureMode, CaptureQuality, CaptureSettings, DeviceCaptured, DeviceCaptures, DeviceClips } from "./capture/captureTypes";
import type { FeedCheck, SymbolHit } from "./FeatureSettings";
import type { PhoneFolder } from "./phone/phoneState";
import type { PowerPlanState, SleepTimerState } from "./featureConfig";
import type { DemandTopic } from "./featureHooks";
import type { ReportPreview, ReportRequest, VerboseState } from "./report/types";
import type { PowerAction } from "./power";
import type { RemoteDiagnosticsView } from "./remote/diagnostics";
import type { ApprovalChoice, DeviceNotification, DeviceRequest } from "./remote/deviceInbox";
import type { FpsPermitResult } from "./FpsPermit";
import type { SensorServiceResult } from "./sensorService";
import type { HardwareHistory, HistoryGroup, SpeedTestHistory, SpeedTestStart } from "./widgets/hardware/hardwareTypes";
import type { LibraryEntry } from "./gameLibrary";
import type { Owned, Suggestion } from "./GamesLibrary";
import type { IssueRow, Listing, PullRow, ReleaseRow, ReposResult, RunRow, Template } from "./GitHubWidget";
import type { Certificate, CertificatePin } from "./HaCertificate";
import type { HaControl } from "./haControls";
import type { NewsResult, QuoteResult } from "./InfoWidgets";
import type { Integrations } from "./Integrations";
import type { CalendarResult, WindowEntry } from "./extraWidgets";
import type { KitchenTimers } from "./kitchenTimer";
import type { NativeLook } from "./shell/nativeLook";
import type { DisplayList } from "./remote/displays";
import type { HdrScreenState } from "./hdr/hdrStates";
import type { MusicApp } from "./NowPlaying";
import type { Listing as PhotoListing } from "./PhotoFrame";
import type { Device, Playlist, SpotifyPlayer, Stale, Track } from "./Spotify";
import type { PlaylistItems } from "./spotifyPlaylist";
import type { FriendsResult } from "./SteamFriends";
import type { StepFields } from "./actions/stepCheck";
import type { WallpaperItem } from "./ThemeSettings";
import type { Channel, DiscordMessage, Messages, Server } from "./DiscordText";
import type {
  AgentActivity, AgentSetup, AgentState, AgentTurn, BackgroundMedia, DeviceLayout, DiscordRoom, InterfaceDesign, Notification, OpenPlayer, PendingRequest, Place, Profile, SecurityReport, Shortcut, Snapshot,
  Theme, UpdateState, Weather, UsageConsentState, CommunityNumbers,
} from "./types";

/** No arguments (the bridge sends `{}`). */
type None = Record<string, never> | undefined;
/** Spotify without a connected account: `connected: false` on an empty answer (missing = connected). */
type SpotifyLink = { connected?: false };

/** A profile as saved on disk (profile.json, a profile slot, a daily backup, a file). The host only checks that it is
 * JSON with `version: 1` and `layouts`; the interface repairs or checks it (loadRepairedProfile) before it uses it. */
/** How a step of a shortcut ended (host: StepState): "partial" with devices that were not there, "skipped" because one before it failed
 * or the person said no. */
export interface StepOutcome { index: number; state: "running" | "done" | "partial" | "failed" | "skipped"; error?: string | null }
/** A program or app that can be started, as a step of its own; `process`: the name it is recognised by while it is in front. */
export interface InstalledProgram { id: string; name: string; type: "app" | "package"; target: string; arguments?: string | null; workingDirectory?: string | null; process?: string | null; open: boolean }
/** A file the host has read, not checked yet, and its number for "import.dismiss". */
export interface ReadFile<T = unknown> { file: number; data: T }
export type SavedProfile = { version: 1; layouts: object; [field: string]: unknown };
/** The profile slots (ProfileSlots.List): the active one and all of them in order. */
export type ProfileSlotList = { active: string | null; items: { id: string; name: string; /** Kept automatically before a reset, a new setup or a restore. */ auto?: boolean }[] };
/** What "init" brings: everything the interface needs at start. */
export type InitResult = {
  profile: SavedProfile | null;
  snapshot: Snapshot;
  requests: PendingRequest[];
  notifications: Notification[];
  version: string;
  app: AppInfo;
  /** A profile file exists but the host could not read it (no first run then). */
  profileError: string | null;
  /** profile.json could not be read and the previous version (saved at this time) was loaded instead. */
  profileRecovered: string | null;
};
/** SteamGridDB and the own Discord application ("settings.read", "games.configure", "discord.configure"). */
export type GamesStatus = { steamGridDb: boolean; invalidKey: boolean };
export type DiscordAppStatus = { configured: boolean; consoleFallback: boolean };
/** home-assistant.json as saved (the token is never in it). */
export type HaSettings = { enabled: boolean; url: string; entities: string[]; certificate?: CertificatePin | null; [field: string]: unknown };
export type SettingsRead = {
  autostartEnabled: boolean;
  /** False in portable copies and copies with their own data folder. */
  autostartAvailable: boolean;
  ha: HaSettings | null;
  integrations: { games: GamesStatus; discord: DiscordAppStatus };
};
/** A game the host found installed (Steam, Epic, … and the ones added by hand). */
export type InstalledGame = LibraryEntry & { lastPlayed: number | null; manual: boolean };
/** Configure-Claude.ps1's answer for "claude.observe" and "claude.approvals". */
export type ClaudeHooksResult = { enabled: boolean; approvals: boolean; statusLineInstalled: boolean; preservedStatusLine: boolean; backupPath: string | null };
/** The window list of "discord.windows" (Discord and its stream windows). */
export type DiscordWindow = { id: string; title: string; process: string; minimized: boolean; /** Moved by EmberDeck ("Stream zurücklegen" puts it back). */ moved: boolean };
export type IntegrationService = "github" | "coingecko" | "twelvedata" | "steam" | "spotify";
/** "Freigaben": the answer to an agent's request (the host checks key, session and connection). */
export type RequestAnswer = { key: string; sessionId: string; connectionId: string; choice: string; answers?: Record<string, { answers: string[] }>;
  /** Claude's multiple-choice questions (AskUserQuestion): the chosen labels per question, in the order of the questions. */
  selections?: string[][] };
export type GitHubDetailPart = "issues" | "mine" | "pulls" | "runs" | "releases" | "templates";
export type MediaAction = "toggle" | "next" | "previous" | "seek" | "shuffle" | "repeat";
/** What the voice buttons of the Discord widget send. */
export type DiscordVoiceAction = "join" | "leave" | "mute" | "deafen";
/** A voice channel the PC saved as a favourite, as a phone or tablet gets it (`id`: a handle of its session). */
export interface DiscordFavorite { id: string; name: string; guildName: string }
/** What a phone or tablet asks about before a start with "Jedes Mal fragen", or one that came from a file
 * (RemoteCommands.Launch.cs): "chain", or any kind of the host's table (Services/Steps/StepTable.cs), also one
 * this page does not know; never a target. */
export type DeviceAskKind = string;
/** One line of the question as the PC's own question shows it (LaunchConfirmation.Rows, in the host's words): `exact`
 * a path, arguments or an address (hidden and direction characters already as [U+XXXX]); `small` text from the profile.
 * Never a typed text or an id of the PC: those by their name (threat model T2). */
export interface DeviceAskRow { label: string; value: string; exact: boolean; small: boolean }
/** The host's answer instead of a start: the device asks with the PC's rows (ruling R20), then sends the same ids again
 * with `confirmed: true` and the single-use `token` (valid about a minute, for this session and this unchanged entry).
 * `steps` with "chain", `action` (a PC action's id) with "power". Why it asks: `every`, the person's switch; `file`, all of what
 * asks came from a file, or a part. */
export interface DeviceAsk { ask: { label: string; kind: DeviceAskKind; every?: boolean; file?: "all" | "part"; steps?: number; action?: string; rows?: DeviceAskRow[]; token: string } }
/** The host's answer to a start that took a screenshot or saved a clip: the file lies on the PC, nothing of it comes here. */
export interface DeviceSaved { saved: true }
export type SpotifyPart = "player" | "queue" | "playlists" | "liked" | "recent" | "devices" | "search";
/** The finer Home Assistant controls the host knows (HomeAssistantControls.ControlCall). */
export type HaFineAction = "off" | "brightness" | "colorTemp" | "percentage" | "open" | "close" | "stop" | "position" | "temperature" | "hvacMode" | "playPause" | "next" | "previous" | "volume";
/** Whose lease a lease command ("demand.set", "audio.spectrum", "network.ping", "ha.watch") is: missing = the panel's;
 * "preview" = the live preview's frame in "Handy & Tablet", forwarded by the panel (preview/previewHost.ts, Holders in the
 * host). */
type LeaseHolder = { holder?: "preview" };

export type Commands = {
  // ---- start, profile and backups ----
  "init": { args: None; result: InitResult };
  "profile.preserve": { args: None; result: { file: string | null } };
  "profile.backup.read": { args: None; result: SavedProfile };
  "ui.error": { args: UiErrorReport; result: boolean };
  "diagnostics.export": { args: None; result: { saved: string | null } };
  "diagnostics.copy": { args: None; result: true };
  // ---- "Problem melden" (report/types.ts) ----
  /** Runs the area's checks and rules and builds the report; the host keeps it under its id until saved or copied. */
  "report.prepare": { args: ReportRequest; result: ReportPreview };
  /** Saves exactly the previewed report to Downloads and shows it selected in Explorer (null when it failed). */
  "report.save": { args: { id: string }; result: { saved: string | null } };
  /** The short summary (fits one Discord message) on the clipboard. */
  "report.copySummary": { args: { id: string }; result: true };
  /** Reads (no `on`) or switches the detailed log for the next session. */
  "report.verbose": { args: { on?: boolean } | undefined; result: VerboseState };
  // ---- "Handy & Tablet" (panel only, never from a remote device; remote/remoteApi.ts) ----
  "remote.status": { args: None; result: RemoteStatus };
  "remote.usage": { args: { usage: RemoteUsageName }; result: RemoteStatus };
  /** `interfaceId: null` chooses the adapter automatically; `enabled` is the on/off switch (Notaus). */
  "remote.configure": { args: { port?: number; interfaceId?: string | null; startHidden?: boolean; enabled?: boolean }; result: RemoteStatus };
  /** "Freien Port nehmen" while the port is taken (`reason` "portInUse" or "portReserved"): another one, unless this one is free again by
   * now. Paired devices have to be paired again. Host: RemoteController.Port.cs. */
  "remote.port.free": { args: None; result: RemoteStatus };
  "remote.firewall": { args: { action: "add" | "remove" }; result: RemoteStatus };
  /** The answer carries `pairing`. */
  "remote.pair.start": { args: None; result: RemoteStatus };
  "remote.pair.cancel": { args: None; result: RemoteStatus };
  /** `pcActions`: the grant "PC-Aktionen" (R42); `pcControl` "PC-Steuerung", `discordControl` "Discord bedienen",
   * `agentApprovals` "KI-Freigaben" (E10), `files` "Dateien an den PC senden", `phoneNotices` "Mitteilungen dieses Handys
   * zeigen" (0.36). Each takes effect from the tier "control" on. */
  "remote.device.set": { args: { id: string; name?: string; tier?: RemoteTierName; scopes?: RemoteScopeName[]; haScripts?: boolean; pcActions?: boolean; pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean; files?: boolean; phoneNotices?: boolean; layoutId?: string | null; interfaceDesign?: InterfaceDesign | null; preferredOrientation?: RemoteDeviceInfo["preferredOrientation"] }; result: RemoteStatus };
  "remote.device.identify": { args: { id: string }; result: true };
  "remote.device.remove": { args: { id: string }; result: RemoteStatus };
  "remote.device.removeAll": { args: None; result: RemoteStatus };
  /** "Per USB (Android)": the USB mode (127.0.0.1 listener and adb reverse) on or off. Switching it on with no adb found
   * starts the checked download of Google's platform-tools (the person's consent, R37); off cancels a running one. */
  "remote.usb": { args: { enabled: boolean }; result: RemoteStatus };
  /** "adb-Ordner wählen": the host's folder dialog, then the files' hashes; unchanged status when cancelled. */
  "remote.adb.choose": { args: None; result: RemoteStatus };
  /** "Android-Werkzeug laden" (retry) / "Werkzeug aktualisieren": the checked download again (status `usb.download`). */
  "remote.adb.download": { args: None; result: RemoteStatus };
  /** Ends a running download (nothing stays behind). */
  "remote.adb.cancel": { args: None; result: RemoteStatus };
  /** The automatic diagnosis: `run: true` starts the checks (the answer shows them "running"; each finished check comes
   * as the "remote" event); without it the status with the last result (`diagnostics`). */
  "remote.diagnose": { args: { run?: boolean } | undefined; result: RemoteStatus };
  // The EmberDeck app on Android over the cable (host: RemoteController.App.cs; the USB assistant calls them).
  /** Installs or updates the app on the cable device with this serial (`code`: the E-APP-… code when it failed). */
  "remote.app.install": { args: { serial: string }; result: { ok: boolean; code?: string } };
  /** Starts the app on that device with a one-time cable pairing (via "app"). */
  "remote.app.open": { args: { serial: string }; result: { ok: boolean; code?: string } };
  /** Removes the app from that device (after the person confirmed, for a signature conflict). */
  "remote.app.remove": { args: { serial: string }; result: { ok: boolean } };
  /** "App automatisch aktualisieren" (`RemoteStatus.appAutoUpdate`). */
  "remote.app.autoUpdate": { args: { on: boolean }; result: true };
  /** "Fernzugriff": `enabled` switches the VPN listener ("Zugriff über VPN erlauben"); `name` sets the PC's MagicDNS name
   * ("…ts.net", strictly checked by the host; null or "" removes it). Host: MainWindow.RemoteVpn.cs. Never from a device. */
  "remote.vpn": { args: { enabled?: boolean; name?: string | null }; result: RemoteStatus };
  /** The remote access's own firewall rule (tailnet addresses only), added or removed with Windows' confirmation. */
  "remote.vpn.firewall": { args: { action: "add" | "remove" }; result: RemoteStatus };
  /** The rights of newly paired devices: reads them, or with `set` saves them first (host: RemoteController.Defaults.cs,
   * lane L5a; normalized, "view" carries no right). `noticeSeen: true` closes the card about the one-time raise in "Handy &
   * Tablet" for good (`RemoteStatus.grantsRaised`). Never from a device. */
  "remote.defaults": { args: { set?: DeviceDefaults; noticeSeen?: boolean }; result: DeviceDefaults };
  "settings.read": { args: None; result: SettingsRead };
  "project.pick": { args: None; result: string | null };
  /** A picture as data URL, scaled to `size` px (default 256). */
  "icon.pick": { args: { size?: number } | undefined; result: string | null };
  "file.pick": { args: { kind?: string } | undefined; result: string | null };
  "icon.fromFile": { args: { path: string }; result: string | null };
  "notification.sound": { args: None; result: true };
  "profile.save": { args: Profile; result: true };
  "profile.flushed": { args: None; result: true };
  /** False when the save dialog was cancelled. */
  "profile.export": { args: Profile; result: boolean };
  "profile.import": { args: None; result: ReadFile<SavedProfile> | null };
  /** The interface is done with the file of this number ("profile.import", "json.import", "theme.import"). What no saved profile holds
   * of it does not count as foreign any more (host: ForeignSteps). Sent by `fileDone` (DeckContext), after a save. */
  "import.dismiss": { args: { file: number }; result: true };
  // ---- backgrounds, themes, fonts, hotkeys ----
  "background.pick": { args: { kind: "image" | "video" }; result: BackgroundMedia | null };
  "background.pickFolder": { args: None; result: BackgroundMedia | null };
  "background.folder": { args: None; result: string[] };
  "wallpaper.list": { args: None; result: { available: boolean; items: WallpaperItem[] } };
  "wallpaper.online": { args: { id: string; allowed: boolean }; result: { id: string; online: boolean } };
  "fonts.list": { args: None; result: string[] };
  "theme.export": { args: Theme; result: boolean };
  "json.export": { args: { kind: "widget"; name: string; data: unknown }; result: boolean };
  /** The file's JSON, checked by the interface; null when the dialog was cancelled. */
  "json.import": { args: { kind: "widget" }; result: ReadFile | null };
  "theme.import": { args: None; result: ReadFile | null };
  /** Per action "ok", "belegt" (taken by another program) or "ungültig". */
  "hotkeys.set": { args: { bindings: Record<string, string> }; result: Record<string, string> };
  "power.action": { args: { action: PowerAction }; result: boolean };
  // ---- profile slots ----
  "profiles.list": { args: None; result: ProfileSlotList };
  "profiles.create": { args: { name: string; profile: Profile; auto?: boolean }; result: ProfileSlotList };
  "profiles.switch": { args: { id: string; profile: Profile }; result: SavedProfile };
  "profiles.confirm": { args: { id: string; profile: Profile }; result: ProfileSlotList | null };
  "profiles.rename": { args: { id: string; name: string }; result: ProfileSlotList };
  "profiles.delete": { args: { id: string }; result: ProfileSlotList };
  /** Of these widget ids, the ones no saved profile state uses (their local state may go). */
  "profiles.unusedIds": { args: { ids: string[] }; result: string[] };
  "backups.list": { args: None; result: { id: string; size: number }[] };
  "backups.read": { args: { day: string }; result: SavedProfile };
  "profiles.read": { args: { id: string }; result: SavedProfile };
  // ---- audio and media ----
  /** A device, one session of it, or all sessions of a program in one command (at most 64; ended ones are skipped, no
   * error when all are gone). Unmuting: send every session of the program, the host picks those EmberDeck muted. */
  "audio.set": { args: { deviceId: string; sessionId?: string; volume?: number; mute?: boolean } | { sessions: { deviceId: string; sessionId: string; volume?: number }[]; mute?: boolean }; result: true };
  "cursor.touch": { args: None; result: true };
  "audio.default": { args: { deviceId: string }; result: true };
  /** Applies output, microphone and volumes in this order (audioProfilePayload). */
  "audio.profile": { args: Pick<AudioProfile, "name" | "output" | "input" | "devices" | "apps">; result: AudioProfileResult };
  /** `position` (seconds) only with "seek". `source`: the player shown when it was tapped (media.source); the host refuses (false)
   * when another one is shown by now. Without it (shortcuts, steps) the one shown is meant. */
  "media.control": { args: { action: MediaAction; position?: number; source?: string }; result: boolean };
  "audio.spectrum": { args: { enabled: boolean } & LeaseHolder; result: true };
  /** null: the player Windows picks again. */
  "media.source": { args: { source: string | null }; result: boolean };
  /** What every open player plays, the shown one too, in the order of `media.sessions` (host MediaPlayers.cs). The state does not carry
   * it: each question goes to that program. Ask only while the players are on the screen side by side and there is more than one, when
   * `media.sessions` or the shown title changes and every 5 s or so. For the panel alone; a phone or tablet has `sessionNames`. */
  "media.players": { args: None; result: { players: OpenPlayer[] } };
  "network.ping": { args: { enabled: boolean } & LeaseHolder; result: true };
  "weather.search": { args: { name: string }; result: Place[] };
  "weather.read": { args: Profile["settings"]["weather"]; result: Weather };
  "shortcut.run": { args: Shortcut | Pick<Shortcut, "type" | "target"> | (StepFields & { id: string; label: string }); result: true };
  /** "Ausprobieren" in the shortcut editor: runs an entry like a tap on it, with the same question, and says how each step ended in place
   * of a message (host: StepRunner.TryAsync). */
  "shortcut.try": { args: Shortcut | (StepFields & { id: string; label: string }); result: StepOutcome[] };
  /** Ends a shortcut that runs, by its id: a chain before its next step, a pause at once. False: nothing with this id runs. */
  "shortcut.cancel": { args: { id: string }; result: boolean };
  /** What the shortcut editor offers in place of a file dialog: the programs of the Start menu, the apps of Windows and what is open
   * now, open ones first (host: ProgramList). An icon only for an id of that list, or for a game: "game:" and its id. */
  "programs.list": { args: { renew?: boolean } | undefined; result: { programs: InstalledProgram[] } };
  "programs.icon": { args: { id: string }; result: string | null };
  /** A card with buttons for the program in front (WidgetConfig.programs) is on the screen, or no more. Until then the host looks for
   * nothing and tells nothing about it (Services/Steps/ProgramInFront.cs). */
  "programs.follow": { args: { shown: boolean }; result: true };
  /** A saved shortcut by its id only: the host reads type, target, arguments, start folder, script, keys and steps from
   * the saved profile. The panel may use it; a phone or tablet only with the tier "Programme starten" (over USB and
   * Wi-Fi, R44; widgets/shortcutStart.ts), every kind of tile (lane L8b). A tile with "Jedes Mal fragen"
   * answers a device with a question (DeviceAsk) until it sends the id again with `confirmed`. */
  "shortcut.start": { args: { id: string; confirmed?: boolean; token?: string }; result: true | DeviceSaved | DeviceAsk };
  /** A block of a built widget by widget and block id (`long`: its hold action): phones and tablets with "Programme
   * starten" (lane L8b, widgets/DeviceBlocks.tsx); the host takes the action from the saved profile and checks each
   * kind's own data area and right. The panel's built widgets run their blocks themselves (the host refuses it there). */
  "custom.run": { args: { widget: string; block: string; long?: boolean; confirmed?: boolean; token?: string }; result: true | DeviceSaved | DeviceAsk };
  // ---- AI agents and approvals ----
  "codex.connect": { args: None; result: AgentState };
  /** The session id. */
  "codex.start": { args: { cwd: string; prompt: string; sessionId?: string; model?: string; effort?: string }; result: string };
  "codex.interrupt": { args: { sessionId: string }; result: true };
  "codex.archive": { args: { sessionId: string }; result: true };
  /** Codex' own sign-in with ChatGPT, started from here: a page in the browser, or a page that asks for `code`. */
  "codex.login": { args: { way: "browser" | "code" }; result: { way: "browser" | "code"; code?: string | null } };
  "codex.login.open": { args: None; result: true };
  "codex.login.cancel": { args: None; result: true };
  /** The session id. */
  "claude.launch": { args: { cwd: string; prompt: string; sessionId?: string; model?: string; terminal?: boolean; effort?: string }; result: string };
  /** Claude Code's own sign-in, in its own window. */
  "claude.login": { args: None; result: { way: "window" } };
  "claude.login.cancel": { args: None; result: true };
  "claude.interrupt": { args: { sessionId: string }; result: boolean };
  "claude.observe": { args: { enabled: boolean }; result: ClaudeHooksResult };
  "claude.approvals": { args: { enabled: boolean }; result: ClaudeHooksResult };
  "agents.refresh": { args: None; result: true };
  /** Looks for the program again and asks it; what failed is in the agent's `connection`. */
  "agents.check": { args: { agent: "codex" | "claude" }; result: { setup: AgentSetup } };
  /** Opens a window with Windows' package manager for exactly this agent's official package. */
  "agents.install": { args: { agent: "codex" | "claude" }; result: { started: true } };
  /** The conversation of a task, oldest first; `more`: its beginning is left out. */
  "agents.session": { args: { agent: "codex" | "claude"; sessionId: string }; result: { turns: AgentTurn[]; more: boolean } };
  /** Takes a finished task EmberDeck started off the list (Codex: into its archive). */
  "agents.remove": { args: { agent: "codex" | "claude"; sessionId: string }; result: true };
  /** When Codex and Claude worked, waited and how it ended, in the last two hours (host AgentActivity, in memory only). Read it when
   * shown and again when the state key `agentActivity` changes, never on a timer. A phone or tablet with the data area "KI-Agenten"
   * gets it without `session`. */
  "agents.activity": { args: None; result: AgentActivity };
  "request.answer": { args: RequestAnswer; result: true };
  /** "KI-Freigaben" on a phone or tablet: the open requests of the card's agent (keys as handles of the session). */
  "agents.requests": { args: None; result: DeviceRequest[] };
  /** Allow once or decline one of them by its handle. */
  "agents.decide": { args: { request: string; choice: ApprovalChoice }; result: true };
  "requests.dismissStale": { args: None; result: true };
  "notifications.delete": { args: { id?: string } | undefined; result: true };
  /** The list "Meldungen" is open: its entries count as read. `closed`: it was closed, what was read from Claude and Codex
   * goes (host AgentNotices). */
  "notifications.read": { args: { closed?: boolean } | undefined; result: true };
  /** The notification list for a phone's or tablet's widget (data area "Meldungen"; reduced per device). */
  "notifications.list": { args: None; result: DeviceNotification[] };
  /** The notifications of phones (state "phone"), on this PC only: one leaves the deck, or all; the phone keeps its own. */
  "phone.delete": { args: { id?: string } | undefined; result: true };
  "phone.read": { args: None; result: true };
  /** Where files of phones go; without `action` only the answer. "choose" asks in a window of Windows. */
  "phone.folder": { args: { action?: "choose" | "standard" | "open" }; result: PhoneFolder };
  /** The host keeps "Timer" (finished timer) and "Kurse" (price alert of the Markets widget) as source, both with normal
   * priority (NotificationCenter.FromInterface); anything else becomes "Hardware" with high priority. */
  "notification.add": { args: { id: string; source: "Timer" | "Kurse"; title: string; message: string }; result: true };
  // ---- notes and checklists from a phone or tablet (right "Bedienen", data area "Notizen") ----
  /** A new task in a checklist of the device's pages: without `list` in its first one, made when there is none. */
  "lists.add": { args: { widget: string; list?: string; text: string }; result: { list: string; id: string } };
  "lists.tick": { args: { widget: string; list: string; item: string; done: boolean }; result: true };
  "notes.add": { args: { widget: string; title?: string; text: string }; result: { id: string } };
  // ---- Home Assistant ----
  "ha.configure": { args: { enabled: boolean; url: string; token: string; entities?: string[] }; result: true };
  "ha.test": { args: None; result: { sent: boolean; missingScript: boolean } };
  "ha.forget": { args: None; result: true };
  "ha.certificate": { args: { url: string }; result: Certificate };
  /** sha256 null forgets the confirmed certificate. */
  "ha.trust": { args: { url: string; sha256: string | null }; result: { certificate: CertificatePin | null } };
  "ha.toggle": { args: { entity: string }; result: true };
  /** A finer control (HaFineControl); the host checks the entity's domain and features. */
  "ha.call": { args: { entity: string; action: HaFineAction; value?: number | string }; result: true };
  "ha.events": { args: { days?: number }; result: CalendarResult };
  "ha.watch": { args: { entities: string[] } & LeaseHolder; result: true };
  "ha.controls": { args: None; result: HaControl[] };
  // ---- displays and system ----
  "display.apply": { args: { id: string; fullscreen: boolean }; result: true };
  /** With `value` it sets the brightness (DDC/CI, 0–100), without it reads it; null = the monitor does not say. */
  "display.brightness": { args: { id: string; value?: number }; result: number | null };
  /** The view's own brightness (0–100), or null for a view without one: the host then gives back the brightness from
   * before (unless someone changed it meanwhile). Result: the brightness set, null when nothing was set. */
  "display.viewBrightness": { args: { id: string; value: number | null }; result: number | null };
  /** Whether the black OLED cover is on afterwards. */
  "oled.toggle": { args: { id?: string; key?: number; exitOnInput?: boolean }; result: boolean };
  /** The PC's monitors for the PC controls ("Monitor 2", which is the main one, which EmberDeck is on) and the OLED
   * cover; a phone or tablet gets handles as ids and, naming its OLED widget, the monitor that widget would cover. */
  "display.list": { args: { widget?: string; hdr?: boolean } | undefined; result: DisplayList };
  /** HDR of exactly this screen on or off; the answer is what was read afterwards. While it runs the state key "hdr" says `busy`. */
  "display.hdr": { args: { id: string; on: boolean }; result: Pick<HdrScreenState, "id" | "state" | "reason" | "busy"> };
  /** "Nicht stören" from a phone or tablet: the host asks the panel to switch it in the profile (event "dnd"). */
  "dnd.set": { args: { on: boolean }; result: true };
  // ---- the kitchen timers (host TimerService, MainWindow.PcControl.cs; a device names its widget instead of the id) ----
  /** `running` (a device's Standby page, naming its notifications card): the timers that run on the PC, without id and name. */
  "timer.read": { args: { widget?: string; running?: boolean } | undefined; result: KitchenTimers };
  /** Starts it or lets a paused one go on; `dnd`: the widget's "Nicht stören" while it runs (on only if it was off);
   * `dndOn`: the panel's live "Nicht stören" (missing: the saved one, as for a device). */
  "timer.start": { args: { id: string; dnd?: boolean; dndOn?: boolean }; result: KitchenTimers };
  "timer.pause": { args: { id: string }; result: KitchenTimers };
  "timer.reset": { args: { id: string }; result: KitchenTimers };
  /** A new length, stopped: `minutes` (the presets) or `seconds` (an own length, 1 s to 24 h; it joins the last five own
   * lengths the timer reports as `recent`). Exactly one of them. */
  "timer.set": { args: { id: string; minutes?: number; seconds?: number }; result: KitchenTimers };
  /** More time ("+1 Minute"), running or not. */
  "timer.extend": { args: { id: string; minutes: number }; result: KitchenTimers };
  /** Ends a repeating alarm ("Alarm wiederholen, bis ich ihn beende") on the PC and every device. */
  "timer.dismiss": { args: { id: string }; result: KitchenTimers };
  /** The panel hands over a timer it kept before this start (once; the host's own state wins). */
  "timer.adopt": { args: { id: string; duration: number; end: number | null; remaining: number; dndSet: boolean; recent?: number[] }; result: boolean };
  "autostart.set": { args: { enabled: boolean }; result: true };
  "system.open": { args: { name: string }; result: true };
  "system.keyboard": { args: None; result: true };
  // ---- Discord, games, music ----
  "discord.action":
    /** "servers" and "channels" from a phone or tablet with "Discord bedienen" too (remote/DiscordSheet.tsx): there every
     * `id` is a handle of its session, and the channels are the voice (2) and stage ones (13) only. */
    | { args: { action: "servers" }; result: { guilds: Server[]; iconsPending?: boolean } }
    | { args: { action: "channels"; id: string }; result: { channels: Channel[] } }
    | { args: { action: "textChannels"; id: string }; result: { channels: Channel[] } }
    | { args: { action: "messages"; id: string }; result: Messages }
    | { args: { action: "watch"; id?: string }; result: unknown }
    /** `id` (the voice channel) only with "join". Discord's own answer (a phone or tablet gets `true`). */
    | { args: { action: DiscordVoiceAction; id?: string }; result: unknown }
    /** A phone or tablet with "Discord bedienen" (lane L8b, remote/DiscordCard.tsx): the PC's saved favourites, each
     * with a handle as `id` for "join". The panel reads its favourites from the profile. */
    | { args: { action: "favorites" }; result: { channels: DiscordFavorite[] } }
    /** From a phone or tablet (remote/DiscordSheet.tsx): a channel it was shown becomes a favourite of the PC (`on`) or stops
     * being one (`id`: its handle, RemoteCommands.Discord.cs); the answer is the new list. Refused, nothing changed. */
    | { args: { action: "favorite"; id: string; on: boolean }; result: { channels: DiscordFavorite[] } }
    /** "userMute" from a phone or tablet too (lane L9d, widgets/DiscordCallDirect.tsx): `id` the person's handle, only a
     * person of the PC's call, never the PC's own user. The PC's own two volumes stay on the PC; how loud one person is is set in Discord. */
    | { args: { action: "inputVolume" | "outputVolume"; value: number } | { action: "userMute"; id: string; mute: boolean }; result: unknown };
  /** Who sits in up to 12 voice channels (favourites), whether or not this account is in one of them; null: Discord does not tell.
   * Discord is asked only while something shows it, so useDemand("discord") before the first question, and ask again every 10 s or so
   * while the people are on the screen: an answer is up to 5 s old, and nothing is subscribed. `pictures: false` leaves out the pictures
   * (each about 15 KB); ask with them only for somebody new. A phone or tablet with the data area "Discord-Sprachkanal": `ids`
   * and every id in the answer are handles of its session, the channels those it was given (the call, favourites, a server's list). */
  "discord.members": { args: { ids: string[]; pictures?: boolean }; result: { channels: Record<string, DiscordRoom | null> } };
  "discord.configure": { args: { clientId: string; clientSecret: string } | { remove: true }; result: DiscordAppStatus };
  "games.configure": { args: { apiKey: string } | { remove: true }; result: GamesStatus };
  "games.library": { args: None; result: InstalledGame[] };
  /** Address of the cover picture (games.emberdeck.local, else a data URI), null when there is none. */
  "games.cover": { args: { id: string }; result: string | null };
  /** Wide artwork for the Gaming page as data URI, null when there is none. */
  "games.hero": { args: { id: string }; result: string | null };
  "media.apps": { args: None; result: MusicApp[] };
  "media.launch": { args: { id: string }; result: boolean };
  "media.resume": { args: None; result: boolean };
  "fps.permit": { args: None; result: FpsPermitResult };
  "sensor.startService": { args: None; result: SensorServiceResult };
  "games.launch": { args: { id: string }; result: true };
  "discord.windows": { args: None; result: DiscordWindow[] };
  "windows.list": { args: None; result: WindowEntry[] };
  "windows.focus": { args: { id: string }; result: true };
  "windows.move": { args: { id: string; monitorId: string }; result: true };
  "discord.move": { args: { id: string; monitorId: string; reserveBottom?: number }; result: { onDashboard: boolean } };
  "discord.restore": { args: None; result: true };
  // ---- the window, updates, security ----
  "window.minimize": { args: None; result: true };
  "window.toggle": { args: None; result: true };
  "window.drag": { args: None; result: true };
  /** A text field or dialog has the focus: the panel takes the keyboard while `needed`. */
  "window.keyboard": { args: { needed: boolean }; result: { protectedFocus: boolean } };
  /** The colours of the theme on screen, for the questions the host asks in windows of its own. */
  "window.look": { args: NativeLook; result: true };
  "window.close": { args: None; result: true };
  "update.check": { args: None; result: UpdateState };
  /** `automatic`: started by the countdown of mode "auto". `version`: exactly this one or none. A phone or tablet with
   * "PC-Aktionen" confirms the version it was offered (Snapshot.updateOffer) and gets only `status` back; the host decides the
   * rest (RemoteCommands.Update.cs). */
  "update.install": { args: { automatic?: boolean; version?: string } | undefined; result: Pick<UpdateState, "status"> & Partial<UpdateState> };
  "update.page": { args: None; result: true };
  /** "Anonyme Nutzungszahlen" (host UsageStats): the decision on this PC (file usage-consent, never the profile,
   * so a profile switch, a restored backup or an import can never switch it on). */
  "usage.consent": { args: None; result: UsageConsentState };
  /** An answer of the person: the one-time question ("prompt") or the settings switch ("settings"). */
  "usage.consent.set": { args: { choice: "granted" | "denied"; source: "prompt" | "settings" }; result: UsageConsentState };
  /** The public community numbers (aggregates only, fetched by the host without any ID). */
  "usage.community": { args: None; result: CommunityNumbers };
  "app.uninstall": { args: { deleteData: boolean }; result: { started: boolean } };
  "security.check": { args: None; result: SecurityReport };
  "security.open": { args: None; result: { opened: boolean } };
  /** A topic the interface shows right now (a lease, renewed while shown). */
  "demand.set": { args: { topic: DemandTopic; enabled: boolean } & LeaseHolder; result: true };
  /** "Min/Max zurücksetzen": the temperatures' lowest and highest values start over (Sensor.min/max). */
  "sensors.resetRange": { args: None; result: true };
  // ---- Hardware detail views (widgets/hardware/, host MainWindow.Hardware.cs) ----
  /** One group's series of the last hour (host SensorHistory, in memory only): shared times, a value null at a gap;
   * at most 360 points (`points`). */
  "hardware.history": { args: { group: HistoryGroup; points?: number }; result: HardwareHistory };
  /** Starts the speed test (one at a time; a second start fails with "Es läuft schon eine Messung."). On a connection
   * Windows counts as metered nothing starts without `confirmMetered`. Its state follows as the state key "speedtest". */
  "speedtest.start": { args: { confirmMetered?: boolean; libreSpeed?: boolean }; result: SpeedTestStart };
  "speedtest.cancel": { args: None; result: true };
  /** The stored results, newest first (the last 50, speedtest-history.json). */
  "speedtest.history": { args: None; result: SpeedTestHistory };
  "power.plans": { args: None; result: PowerPlanState };
  "power.setPlan": { args: { id: string }; result: PowerPlanState };
  // ---- captures (capture/, host MainWindow.Capture.cs): pictures and files stay on the PC, only ids travel ----
  /** Takes a screenshot; answers at once, the state key "capture" says the rest. `key`: "screen:…" of a card, else the screen of
   * the window in front. */
  "capture.shot": { args: { key?: string }; result: true | DeviceCaptured };
  /** Lets the person choose an area or a window with the mouse, on the PC's other screens; the state says the rest. With a game in front it
   * is the whole screen of the game. "capture.cancel" ends the choosing. */
  "capture.area": { args: None; result: true };
  "capture.cancel": { args: None; result: true };
  /** How these keys stand, as a phone or tablet is told (it names only its widget: the PC takes the keys from the saved profile). */
  "capture.read": { args: { keys?: string[]; games?: boolean }; result: DeviceCaptures };
  /** Saves the seconds until now as a clip; answers at once like a screenshot. `seconds`: 15, 30, 60, 120 or 300, else the longest kept. */
  "capture.clip": { args: { seconds?: number }; result: true | DeviceCaptured };
  /** Whether the last seconds are kept: the person's answer. "last": as it was before it was switched off. A phone or tablet may only say "off",
   * "last" (once somebody at the PC has said yes) and "ask", which the PC's own page never says: the question comes up here. */
  "capture.replay": { args: { mode: CaptureMode | "last" | "ask" }; result: true | DeviceClips };
  /** The person closed the question a phone or tablet asked for without a yes ("capture.ask"): that device asks no more for a while. */
  "capture.notNow": { args: None; result: true };
  /** Saves what could not be saved; false: still not. */
  "capture.retry": { args: None; result: boolean };
  /** Throws away what could not be saved. */
  "capture.discard": { args: None; result: true };
  /** The last 24, newest first. */
  "capture.list": { args: None; result: { items: CaptureItem[] } };
  /** "open": with the program Windows uses for it; "folder": in Explorer. */
  "capture.open": { args: { id: string; how: "open" | "folder" }; result: true };
  /** False: another program holds the clipboard. */
  "capture.copy": { args: { id: string }; result: boolean };
  /** Into the recycle bin; false: there is none for it and it is still there. `permanent`: for good, only after a yes to that. */
  "capture.delete": { args: { id: string; permanent?: boolean }; result: boolean };
  /** Asks for a folder with Windows' own dialog (or goes back to Windows' folder) and saves what waits; null: cancelled. */
  "capture.folder": { args: { kind: "shot" | "clip"; reset?: boolean }; result: CaptureSettings | null };
  /** That folder in Explorer. */
  "capture.openFolder": { args: { kind: "shot" | "clip" }; result: true };
  /** The key of a connected screen for a card, a new one when no card has chosen it before. */
  "capture.screen": { args: { monitorId: string }; result: { key: string } };
  /** What holds for every capture on this PC (capture.json, never the profile). */
  "capture.settings": { args: None; result: CaptureSettings };
  /** What is not named stays. `clipScreen`: "auto" or the key of a screen (capture.screen). `clipLength`: how many seconds the shortcut
   * for clips saves, null: everything that is kept. */
  "capture.configure": { args: { copy?: boolean; clipScreen?: string; quality?: CaptureQuality; sound?: boolean; hotkeys?: { shot?: string | null; clip?: string | null }; clipLength?: number | null }; result: CaptureSettings };
  // ---- picture frame and sleep timer ----
  "photos.pickFolder": { args: None; result: { id: string; name: string; kind: "folder" | "files" } | null };
  "photos.pickFiles": { args: None; result: { id: string; name: string; kind: "folder" | "files" } | null };
  "photos.list": { args: { id: string }; result: PhotoListing };
  "photos.info": { args: { url: string }; result: { name: string; taken?: number | null } | null };
  "sleep.start": { args: { mode: "time" | "track"; minutes: number; fade: number }; result: SleepTimerState };
  "sleep.pause": { args: None; result: SleepTimerState };
  "sleep.resume": { args: None; result: SleepTimerState };
  "sleep.extend": { args: { minutes: number }; result: SleepTimerState };
  "sleep.cancel": { args: None; result: SleepTimerState };
  // ---- online services (optional) ----
  "feeds.test": { args: { url: string }; result: FeedCheck };
  "feeds.read": { args: { feeds: { id: string; url: string }[]; refresh?: number; images?: boolean; force?: boolean }; result: NewsResult };
  /** Picture address per news item id (null: none). */
  "feeds.images": { args: { ids: string[] }; result: Record<string, string | null> };
  "markets.search": { args: { kind: "crypto" | "stock"; query: string }; result: { items: SymbolHit[]; error?: string } };
  "markets.quotes": { args: { symbols: { kind: "crypto" | "stock"; symbol: string }[]; currency: string; range: string; charts?: boolean }; result: QuoteResult };
  "github.check": { args: { repo: string }; result: { ok: boolean; fullName?: string; error?: string } };
  "github.repos": { args: { repos: string[]; refresh?: number; force?: boolean }; result: ReposResult };
  "github.details":
    | { args: { repo: string; part: "issues" | "mine" }; result: Listing<IssueRow> }
    | { args: { repo: string; part: "pulls" }; result: Listing<PullRow> }
    | { args: { repo: string; part: "runs" }; result: Listing<RunRow> }
    | { args: { repo: string; part: "releases" }; result: Listing<ReleaseRow> }
    | { args: { repo: string; part: "templates" }; result: Listing<Template> };
  "github.stars": { args: { repo: string }; result: { complete: boolean; reason?: string; points?: { date: string; stars: number }[] } };
  /** The address of GitHub's prefilled issue form (opened in the browser). */
  "github.issueUrl": { args: { repo: string; title: string; body: string; template?: string; labels?: string[]; fields?: Record<string, string> }; result: { url: string } };
  "github.createIssue": { args: { repo: string; title: string; body: string; labels?: string[] }; result: { number: number; url: string } };
  "games.refresh": { args: None; result: InstalledGame[] };
  "games.scanFolder": { args: None; result: { canceled: boolean; suggestions: Suggestion[] } };
  "games.pick": { args: None; result: Suggestion | null };
  "games.owned": { args: None; result: Owned };
  "games.install": { args: { appId: string }; result: true };
  "discord.openChannel": { args: { guildId: string; channelId: string }; result: true };
  "steam.friends": { args: None; result: FriendsResult };
  "steam.open": { args: { action: "profile" | "chat"; id: string } | { action: "friends" }; result: true };
  /** Waits (up to 5 minutes) for the sign-in in the browser; the new Spotify status. */
  "spotify.signIn": { args: None; result: Integrations["spotify"] };
  /** Without a connected account every part answers with its empty state and `connected: false` (no error). */
  "spotify.read":
    | { args: { part: "player"; query?: string }; result: SpotifyPlayer & SpotifyLink }
    | { args: { part: "queue"; query?: string }; result: { current?: Track | null; items: Track[] } & SpotifyLink }
    | { args: { part: "playlists"; query?: string }; result: { items: Playlist[] } & Stale & SpotifyLink }
    | { args: { part: "liked" | "recent"; query?: string }; result: { items: Track[] } & Stale & SpotifyLink }
    | { args: { part: "devices"; query?: string }; result: { items: Device[] } & SpotifyLink }
    /** The cover of the title Spotify plays, in the largest size of at most 640 px (a data URI), and which title that is. */
    | { args: { part: "art"; query?: string }; result: { name?: string | null; cover?: string | null } & SpotifyLink }
    /** `playlists` is missing when the query is empty or longer than 100 characters. */
    | { args: { part: "search"; query?: string }; result: { items: Track[]; playlists?: Playlist[] } & SpotifyLink }
    | { args: { part: "playlist"; query?: string }; result: PlaylistItems<Track> & SpotifyLink };
  "spotify.act": {
    args: { action: "play"; uri?: string; uris?: string[]; context?: string } | { action: "queue" | "like" | "unlike"; uri?: string } | { action: "device"; id?: string; play?: boolean };
    result: true;
  };
  "integrations.status": { args: None; result: Integrations };
  "integrations.set": { args: { service: IntegrationService; key?: string; steamId?: string; clientId?: string; remove?: boolean; all?: boolean; /** Spotify only: start the check of the settings; the result arrives with the next status. */ check?: boolean }; result: Integrations };
};

export type Command = keyof Commands;
export type CommandArgs<K extends Command> = Commands[K]["args"];
/** Every answer the command can give (all variants). */
export type CommandResult<K extends Command> = Commands[K]["result"];
type Choose<V, A> = V extends { args: infer VA; result: infer R } ? (A extends VA ? R : never) : never;
/** The answer to these arguments: for commands with variants, the one whose arguments match; arguments that fit no
 * single variant (a part chosen at runtime, e.g. `{ part }` with `part: SpotifyPart`) get every possible answer. */
export type ResultOf<K extends Command, A> = [Choose<Commands[K], A>] extends [never] ? CommandResult<K> : Choose<Commands[K], A>;
type AllKeys<T> = T extends unknown ? keyof T : never;
/** The arguments as given, with every field the command does not know turned into `never` (a misspelt or stale field
 * is an error, also when the arguments come from a variable). Loose arguments are left as they are. */
export type Exact<A, T> = object extends T ? A : A & Record<Exclude<keyof A, AllKeys<T>>, never>;
/** Commands that may be sent without arguments. */
export type OptionalArgsCommand = { [K in Command]: Record<never, never> extends CommandArgs<K> ? K : undefined extends CommandArgs<K> ? K : never }[Command];

// ---- "Handy & Tablet": phones and tablets as an EmberDeck screen (host: MainWindow.Remote.cs) ----
export type RemoteUsageName = "panel" | "devices" | "both";
export type RemoteTierName = "view" | "control" | "launch";
/** A device's page held one way (host: ScreenSide): its size and the edges it keeps free, in CSS pixels. */
export interface DeviceScreenSide { w: number; h: number; top: number; right: number; bottom: number; left: number }
/** A device's whole screen upright (`w` never more than `h`) and its page for each way it has been held (missing: not seen
 * yet); `bars`: the page stands between a browser's bars. For the preview only (host: DeviceScreen, remote/screenReport.ts). */
export interface DeviceScreenInfo { w: number; h: number; bars: boolean; portrait?: DeviceScreenSide | null; landscape?: DeviceScreenSide | null }
/** The data areas (host: RemoteScopes; the same list as remote/scopes.ts `Scope`). */
export type RemoteScopeName = "system" | "media" | "weather" | "games" | "homeAssistant" | "agents" | "calendar" | "notes" | "photos" | "notifications" | "discordVoice" | "friends" | "windows";
export interface RemoteDeviceInfo {
  id: string; name: string; form: "phone" | "tablet"; tier: RemoteTierName; scopes: RemoteScopeName[];
  /** Grants of their own: Home Assistant scripts and scenes, and "PC-Aktionen" (R42); both need the tier "control". */
  haScripts: boolean; pcActions: boolean; layoutId: string | null;
  viewport: { w: number; h: number; dpr: number; platform?: "ios" | "android" | null; screen?: DeviceScreenInfo | null } | null;
  connected: boolean; secure: boolean; pairedAt: string; lastSeen: string;
  /** "PC-Steuerung", "Discord bedienen", "KI-Freigaben" (E10; need the tier "control"). The host always sends them;
   * optional only for data written before they existed. */
  pcControl?: boolean; discordControl?: boolean; agentApprovals?: boolean;
  /** "Dateien an den PC senden" (0.36; needs the tier "control"). */
  files?: boolean;
  /** "Mitteilungen dieses Handys zeigen" (0.36): a switch of its own for this device, in no default and in no simple answer. */
  phoneNotices?: boolean;
  /** Per pairing, even when two devices use the same layout. Null follows the PC. */
  interfaceDesign?: InterfaceDesign | null;
  /** Initial layout editor orientation. Null follows the viewport; never locks the device. */
  preferredOrientation?: "portrait" | "landscape" | null;
  /** What the device last said it runs as ("app 1.0.0 · WebView 124"; null: a browser or not known). Display only. */
  lastClient?: string | null;
  /** The EmberDeck app on it is older than the one this EmberDeck ships: plugging the phone in brings the update. */
  appOutdated?: boolean;
  /** The EmberDeck app on it does not know the PC's present Wi-Fi address: plugging the phone in once gives it. */
  appAddressOld?: boolean;
}
/** The rights a newly paired device gets ("remote.defaults"; host: RemoteDefaults.ToJson, remote.json "deviceDefaults").
 * Never `phoneNotices`: that is switched on per device only. Every right of its own needs the tier "control"; the host turns them off for "view". */
export interface DeviceDefaults {
  tier: RemoteTierName; scopes: RemoteScopeName[]; haScripts: boolean; pcActions: boolean; pcControl: boolean; discordControl: boolean; agentApprovals: boolean;
  files: boolean;
}
/** The EmberDeck app on one Android device on the cable (host: AndroidAppStates). "unavailable": this EmberDeck build has
 * no APK. */
export type RemoteAppStateName = "missing" | "current" | "outdated" | "newer" | "installing" | "failed" | "unavailable";
/** Host: AndroidAppState. `installed`/`shipped`: version codes (`installed` null: none or not known); `code`: the last
 * E-APP-… code or null. */
export interface RemoteAppState { state: RemoteAppStateName; installed?: number | null; shipped: number; code?: string | null }
export interface RemoteStatus {
  usage: RemoteUsageName; enabled: boolean; listening: boolean;
  address: string | null; port: number;
  /** The adapter chosen in remote.json (an id of `interfaces`); null = chosen automatically. */
  interfaceId: string | null;
  /** Why the server is not listening: "off" | "publicProfile" | "addressChanged" | "noFirewallRule" | "portInUse" | "portReserved" | "noAddress" | "notAvailable" | null */
  reason: string | null;
  /** Who has the port while one of the listeners cannot have it: another EmberDeck, or a program by its name (null: Windows does not
   * say). Null or absent: nobody Windows can name. */
  portHolder?: { emberDeck: boolean; name: string | null } | null;
  firewall: "ok" | "missing" | "unknown"; category: "private" | "public" | "domain" | "unknown";
  isolated: boolean; startHidden: boolean;
  /** `vpnUrl`: the same pairing over the remote access's VPN listener while it runs (the dialog offers the choice). */
  pairing: { url: string; code: string; expires: string; manualExpires: string; vpnUrl?: string | null } | null;
  /** What became of the device that used the last pairing window (host: RemotePairStates): "asking" – the PC asks in its own
   * window; "declined" – the person said no there; "ended" – no answer came, or the device could not be saved. Null while no
   * device did, once it is in `devices`, and as soon as another window is opened or this one is ended. */
  pairingState?: "asking" | "declined" | "ended" | null;
  /** Which screen the phone says it shows while the window is open (host: RemotePairSteps, the page: remote/pairStep.ts):
   * "home" – the way to the Home Screen, "code" – the Home Screen app waits for the code. A hint for the dialog's pages. */
  pairingStep?: "home" | "code" | null;
  devices: RemoteDeviceInfo[];
  /** Adapters with a private LAN address the server could listen on (for `remote.configure` `interfaceId`). */
  interfaces: { id: string; name: string; address: string }[];
  /** When the server came back on another address than before (ISO time): paired devices still look for the old one,
   * so they need pairing again. Null again after the next `remote.pair.start` or pairing. */
  addressChangedAt: string | null;
  usb: RemoteUsbStatus;
  /** The automatic diagnosis (remote/diagnostics.ts; "remote.diagnose"): checks of the last run, the server's refusals
   * and the phones' start reports. Absent from a host without it. */
  diagnostics?: RemoteDiagnosticsView | null;
  /** "App automatisch aktualisieren" (remote.json "appAutoUpdate", on by default; "remote.app.autoUpdate"). */
  appAutoUpdate: boolean;
  /** How many paired devices the one-time raise of the rights gave more on the update (everything allowed, F2), while
   * the card about it in "Handy & Tablet" is not closed (`remote.defaults` `noticeSeen`); null: no card. */
  grantsRaised?: number | null;
  /** The optional remote access over a private VPN ("Fernzugriff"). Absent from a host without it. */
  vpn?: RemoteVpnStatus | null;
}
/** The remote access over a private VPN of the Tailscale kind (host: RemoteVpnInfo). EmberDeck never asks Tailscale: the
 * adapter and its address come from Windows' adapter list. `reason` while not listening: "off" | "noVpnAdapter" |
 * "noVpnAddress" | "noFirewallRule" | "portInUse" | "portReserved" | "addressChanged" | "notAvailable" | null (starting).
 * `address`: the tailnet address in use, else the one it would use. `category`: the Tailscale adapter's Windows profile
 * (information only, the VPN listener does not need "Privat"). `name`: the MagicDNS name the person set, or null. */
export interface RemoteVpnStatus {
  enabled: boolean; listening: boolean; address: string | null; reason: string | null;
  firewall: "ok" | "missing" | "unknown"; category: "private" | "public" | "domain" | "unknown";
  adapterFound: boolean; adapterUp: boolean; name: string | null;
}
/** The USB mode (Android over the cable): a second listener on 127.0.0.1 and adb reverse (host: AdbBridge). */
export interface RemoteUsbStatus {
  /** Switched on in remote.json ("Per USB (Android)"). */
  enabled: boolean;
  /** The 127.0.0.1 listener runs; otherwise `reason`: "portInUse" | "portReserved" | "notAvailable" | null (off). */
  listening: boolean;
  reason: string | null;
  /** "unknown" until adb was looked for; "hashChanged": the chosen folder's files changed (choose it again);
   * "versionMismatch": an adb of another version runs its server (e.g. Android Studio's); "failed": adb did not start. */
  adb: "ok" | "missing" | "hashChanged" | "versionMismatch" | "failed" | "unknown";
  /** Where adb was found: the chosen folder, EmberDeck's own download, the Android SDK, a known install place (winget,
   * scoop, Chocolatey) or PATH. */
  source: "chosen" | "emberdeck" | "androidSdk" | "installed" | "path" | null;
  /** Devices adb lists with their state (an emulator on this PC counts like the cable). "wireless": a transport through
   * the network (Wi-Fi debugging, an mDNS service) – listed, never forwarded, so it can never open a secure session
   * ("Nur per USB-Kabel."). `model`: adb's model name, cleaned (the name suggested for the pairing). `reversed`:
   * EmberDeck's adb reverse rule stands for exactly this device (only then is the pairing page opened on it). `wide`: that
   * rule listens on every address of the phone, not only on its own 127.0.0.1 – the phone's adb could not set the
   * loopback rule (H-I1); the diagnosis then warns with usb-reverse "reverse-wide". */
  devices: { serial: string; state: "device" | "unauthorized" | "offline" | "wireless"; model?: string | null; reversed?: boolean; wide?: boolean;
    /** The EmberDeck app on this device (cable devices only; null: not looked at). */
    app?: RemoteAppState | null }[];
  /** At least one device reaches EmberDeck (adb reverse holds). */
  reverse: boolean;
  /** The download of Google's platform-tools: running (bytes so far / in all), failed with its reason ("offline",
   * "manifest", "redirect", "size", "checksum", "archive", "signature", "disk", "failed") or done. Absent: none. */
  download?: { state: "running" | "failed" | "done"; done: number; total: number; error: string | null } | null;
  /** The last time EmberDeck opened the pairing page on a phone: `ok` – Android took the intent; `state` – what came of it
   * (host: RemoteUsbOpenStates); `code` – the server's refusal code for "refused" (host: RemoteRefusalCodes), else null. */
  opened?: { serial: string; ok: boolean; state: RemoteUsbOpenState; code?: string | null } | null;
}
/** "opening": asked, the server waits for the browser's request (host: RemoteController.OpenWindow, 12 s);
 * "confirmed": the page this opening sent paired over the cable with exactly its one-time secret (the PC now asks with
 * the comparison code); "loaded": a page went out on the loopback listener, but not yet proven to be this phone's (a
 * second phone on the cable, a browser on the PC); "refused": it refused the page (`code`); "noResponse": no request
 * came in time (a browser that blocks it or asks which app opens the link, another app took the link, the adb rule was
 * gone – it is set again); while the cable secret holds (120 s) a later page or pairing still changes "noResponse" and
 * "refused"; "failed": Android did not take the intent, or adb failed. */
export type RemoteUsbOpenState = "opening" | "confirmed" | "loaded" | "refused" | "noResponse" | "failed";

/** A task, a tick, a note or a Discord favourite from a phone or tablet, checked and given its ids by the host
 * (RemoteCommands.Entries.cs, RemoteCommands.Discord.cs). `listTitle`: the card has no list yet, its first task makes this one. */
export type DeviceEntry =
  | { op: "task"; widget: string; list: string; listTitle?: string; item: { id: string; text: string } }
  | { op: "tick"; widget: string; list: string; item: { id: string; text: string }; done: boolean }
  | { op: "note"; widget: string; note: { id: string; title: string; text: string } }
  | { op: "discordFavorite"; on: true; channel: { id: string; name: string; guildId: string; guildName: string } }
  | { op: "discordFavorite"; on: false; channel: { id: string } };

/** Host → interface events (MainWindow Emit, StatePublisher). */
export type Events = {
  /** The full state (first update after start or a reload). */
  "snapshot": Snapshot;
  /** Only the changed top-level keys of the regular update; null removes a key. */
  "delta": Record<string, unknown>;
  /** Some top-level keys right away (media, audio, Discord, Home Assistant …). */
  "patch": Partial<Snapshot>;
  "requests": PendingRequest[];
  "notifications": Notification[];
  /** The window closes: save what still waits and answer with "profile.flushed". */
  "flush": null;
  "hotkey": { action: string };
  /** The displays changed (the next update carries them as well); nothing in the interface listens to it. */
  "monitors": Snapshot["monitors"];
  /** 24 bands of the default output (0–1), about 20 times a second while asked for ("audio.spectrum"). */
  "spectrum": number[];
  "discordText": { evt: string; message: DiscordMessage };
  /** The status of "Handy & Tablet" after every change. */
  "remote": RemoteStatus;
  /** Open the pairing, the window "Handy & Tablet" ("center") or its settings page (from the notification area). */
  "remote.open": { target: "pair" | "center" | "settings" };
  /** The kitchen timers after every change (host TimerService; timerAlarm.ts). */
  "timers": KitchenTimers;
  /** A kitchen timer or a phone asks the panel to switch "Nicht stören" on or off (it belongs to the profile). */
  "dnd": { on: boolean };
  /** A step of a shortcut began or ended, wherever it was started (host: StepRunner.Progress). */
  "step": { id: string | null; index: number; count: number; state: StepOutcome["state"] };
  /** The step "Theme wechseln" of a shortcut asks the panel for a theme by its id (shell/useThemeStep.ts). */
  "theme": { id: string };
  /** The person said yes to the question before a start, on the PC or on a device. `steps`: everything the question showed, as the
   * host read it, without marks; what came from a file among it is their own now. `off`: "Nicht mehr fragen" was ticked, so the
   * switch of the entry `id` goes off (shell/useAgreedSteps.ts). */
  "agreed": { id: string | null; steps: StepFields[]; off: boolean };
  /** "Am PC fragen" on a phone or tablet: the question about the last seconds comes up on the dashboard (capture/ClipAsk.tsx), for so many
   * `seconds` at most. */
  "capture.ask": { device: string; seconds: number };
  /** A phone or tablet adds to a card or ticks a task: write it into the profile and save at once, the device's answer waits
   * for that (devices/deviceEntries.ts). */
  "device.entry": DeviceEntry;
};
export type EventName = keyof Events;

/** The saved profile as RemoteProjection.Profile cuts it for one device: the views' layouts with allowlisted widget
 * fields, at most the device's own layout, shortcuts as what the tile shows, settings reduced to what the device needs
 * (missing ones are PC-only). Not a full Profile: the device fills the gaps from its defaults and checks it like any
 * profile from outside. */
export type RemoteProfile = {
  version: 1;
  layouts: Partial<Profile["layouts"]>;
  deviceLayouts?: DeviceLayout[];
  shortcuts: Pick<Shortcut, "id" | "label" | "icon" | "group">[];
  settings: Partial<Profile["settings"]>;
};
/** Host → phone or tablet only: the device's RemoteSession sends them on its socket (RemoteHub decides when), never
 * through Emit (no panel event). A device also gets its own projected "snapshot", "delta" and "patch" and, while it
 * holds the spectrum lease, "spectrum" of Events; never "requests", "notifications", "flush", "hotkey", "monitors" or
 * "discordText". */
export type RemoteEvents = {
  /** The saved profile as this device may see it, after a change on the PC or another layout assignment; `layout` is the
   * id of the device layout it carries (null: none assigned, or it is gone). */
  "profile": { profile: RemoteProfile; layout: string | null };
};
export type RemoteEventName = keyof RemoteEvents;
/** The PC's window → the page of its own live preview (preview/previewHost.ts); no host sends them. */
export type PreviewEvents = {
  /** The pages of another device follow: the page starts over, nothing the one before left there stays. */
  "restart": null;
};
