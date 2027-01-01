// What a phone or tablet does with each widget kind. "live": the widget itself, fed by the host with the device's
// cut-down state; it may use only the commands listed here (the host's RemoteCommands allows them for devices) and reads
// only the listed configuration fields (RemoteFieldPolicy sends them). remoteContract.test.ts compares both lists with
// the host. "pc-only": a calm surface "Auf dem PC verfügbar" with the reason instead (grants.ts), never an empty or
// invented widget. A live widget whose data areas are not all shared with the device, and a widget that only a right of
// the device makes live (the tables below: remoteLaunch, remotePcActions, remotePcControl, remoteDiscordControl,
// remoteAgentApprovals), shows "Für dieses Gerät nicht freigegeben" with the way to the switch on the PC (R43).
//
// The Android app plan's rights model (E10): every dashboard widget works on the phone, each behind its own right or data
// area (lanes L8a–c); "pc-only" is left for kinds that only a right makes live (they show the way to it) and for parts of
// a widget that stay on the PC. The one kind that stays there as a whole is "phone": what a phone sent to this PC is shown to
// no other device.
import type { Command } from "../commands";
import type { Widget, WidgetConfig, WidgetKind } from "../types";
import type { Scope } from "./scopes";

export interface LiveKind {
  support: "live";
  /** The data areas the widget needs, all of them (empty: always there). */
  scopes: readonly Scope[];
  /** The commands the widget sends on a device; anything else it offers is refused by the host. */
  commands: readonly Command[];
  /** Its own configuration fields (title, card style, accent and hidden title are common to all). */
  config: readonly (keyof WidgetConfig)[];
}
export interface PcOnlyKind { support: "pc-only"; /** Why, for readers of the code. */ why: string }
export type KindSupport = LiveKind | PcOnlyKind;

/** A right of the device that makes a kind live or gives it more (rights model): the tier "Programme starten"
 * ("launch") or a right of its own – "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben", "Dateien an den PC senden". Every
 * right of its own needs the tier "Bedienen". */
export type DeviceRight = "launch" | "pcActions" | "pcControl" | "discordControl" | "agentApprovals" | "files";
/** What the device holds of each right (missing: not held). `launch`: the tier "Programme starten". */
export type DeviceGrants = Partial<Record<DeviceRight, boolean>>;

const live = (scopes: readonly Scope[], commands: readonly Command[], config: readonly (keyof WidgetConfig)[]): LiveKind => ({ support: "live", scopes, commands, config });
const pcOnly = (why: string): PcOnlyKind => ({ support: "pc-only", why });

/** Configuration fields every widget has. */
export const commonConfig: readonly (keyof WidgetConfig)[] = ["title", "cardStyle", "accent", "hideTitle"];

/** The media widget as every device gets it; with "Programme starten" the same plus starting music apps (remoteLaunch:
 * a right's entry replaces the base entry, so it repeats every base command). Its other side while nothing plays is the
 * weather card with that card's own command and data area; without the area the device's settings have no weather. */
const mediaBase = live(["media"], ["media.control", "media.source", "media.apps", "audio.spectrum", "spotify.read", "spotify.act"], ["idleWeather", "visualizer", "visualizerOff", "musicAppsHidden", "mediaSkip"]);

/** What every device gets, whatever its rights. A kind that only a right makes live is "pc-only" here and has its entry
 * in that right's table (it then shows the way to the right, never a bare "only on the PC"). */
export const remoteSupport: Record<WidgetKind, KindSupport> = {
  // The clock designs (0.34): the day arc reads sunrise and sunset with the weather; without the data area Weather the
  // device's settings carry no weather place, so the clock never asks (clock/designs.tsx) and stays live.
  clock: live([], ["weather.read"], ["showSeconds", "showDate", "clockStyle", "clockFace", "clockNumbers", "clockHands", "timeZone", "zoneLabel",
    "clockDesign", "clockColor", "clockOwnColor", "clockFontFamily", "clockHours", "clockDateStyle", "clockWeekday", "clockWeek", "clockGlow", "clockMotion",
    "clockWords", "clockWordDots", "clockWordRegional", "clockZones", "clockDial"]),
  // A row opens its detail view (widgets/hardware/): the hour of history, the top programs (demand "processes", with the
  // data area windows as well, else the list says where to share it), the network's speed test ("Bedienen" to start).
  sensors: live(["system"], ["demand.set", "network.ping", "hardware.history", "speedtest.history", "speedtest.start", "speedtest.cancel"],
    ["sensorIds", "display", "warning", "hardwareNames", "pollSeconds", "showRange"]),
  network: live(["system"], ["demand.set", "network.ping"], []),
  storage: live(["system"], ["demand.set"], ["storageDrives", "storageWarn", "storageDetails"]),
  batteries: live(["system"], ["demand.set"], ["batteryDevices", "batteryWarn"]),
  media: mediaBase,
  mixer: live(["media"], ["audio.set", "audio.default"], ["mixerMode", "mixerPinned", "mixerHidden"]),
  volume: live(["media"], ["audio.set"], []),
  micmute: live(["media"], ["audio.set"], []),
  audiodevices: live(["media"], ["audio.set", "audio.default"], []),
  // Refused while the weather is off in the PC's settings: the widget then gives way to a calm surface.
  weather: live(["weather"], ["weather.read"], []),
  // Toggles for lights, switches, fans, covers and players; other entities are shown read-only (the host decides).
  homecontrols: live(["homeAssistant"], ["ha.watch", "ha.toggle", "ha.call"], ["haEntities"]),
  // Calendars come from Home Assistant: both areas are needed.
  calendar: live(["homeAssistant", "calendar"], ["ha.events"], []),
  // The running game, otherwise the library to look at (starting games: remoteLaunch).
  game: live(["games"], ["games.library", "games.cover", "hardware.history"], []),
  // Status, counts and the times of the last two hours only: the host sends no titles, prompts, folders or output to a device
  // (answering requests: remoteAgentApprovals).
  agents: live(["agents"], ["demand.set", "agents.activity"], ["agent"]),
  // Who is in the call, read-only (remote/RemoteWidgets.tsx); the buttons: remoteDiscordControl.
  discord: live(["discordVoice"], ["demand.set"], []),
  news: live([], ["feeds.read", "feeds.images"], ["newsFeeds", "newsLayout", "newsImages", "newsRefresh", "newsUnreadOnly"]),
  markets: live([], ["markets.quotes"], ["marketSymbols", "marketCurrency", "marketRange"]),
  github: live([], ["github.repos", "github.details", "github.stars"], ["githubRepos", "githubShow", "githubRefresh"]),
  // Shown once the device may see the area (off by default); with "Bedienen" it adds and ticks, the rest stays on the PC.
  notes: live(["notes"], ["notes.add"], ["notes", "noteSize", "notePaper"]),
  checklist: live(["notes"], ["lists.add", "lists.tick"], ["lists", "showDone", "showProgress"]),
  photos: live(["photos"], ["photos.list"], ["photoSource", "photoSeconds", "photoOrder", "photoTransition", "photoFit", "photoRound", "photoInfo"]),
  // The kitchen timer needs "PC-Steuerung" (remotePcControl); the sleep timer is a variant (timer:sleep below).
  timer: pcOnly("the kitchen timer needs the right \"PC-Steuerung\": see remotePcControl"),
  shortcuts: pcOnly("starting saved tiles needs the tier \"Programme starten\": see remoteLaunch"),
  windows: pcOnly("the window switcher needs the right \"PC-Steuerung\" and the data area windows: see remotePcControl"),
  custom: pcOnly("built widgets need the tier \"Programme starten\": see remoteLaunch"),
  controls: pcOnly("brightness, OLED protection and do-not-disturb need the right \"PC-Steuerung\": see remotePcControl"),
  oled: pcOnly("OLED protection needs the right \"PC-Steuerung\": see remotePcControl"),
  dnd: pcOnly("do-not-disturb of the PC needs the right \"PC-Steuerung\": see remotePcControl"),
  power: pcOnly("the PC actions need the device's own grant \"PC-Aktionen\" (R42): see remotePcActions"),
  powerplan: pcOnly("switching the PC's power plan needs the right \"PC-Steuerung\": see remotePcControl"),
  hdr: pcOnly("HDR of the PC's screens needs the right \"PC-Steuerung\": see remotePcControl"),
  capture: pcOnly("capturing at the PC needs the right \"PC-Steuerung\": see remotePcControl"),
  phone: pcOnly("a phone's notifications and files are shown on this PC only, for good: no device ever gets them"),
  // The data areas decide (E10): usage limits belong to the AI agents, Windows notifications and Steam friends have
  // their own.
  // The usage limits come with the agents' state (two windows each, never plan or account; lane L8c).
  limits: live(["agents"], ["demand.set"], ["limitsAgent"]),
  // EmberDeck's notifications, read-only: titles and texts with the data area (lane L8c, remote/deviceInbox.ts).
  notifications: live(["notifications"], ["notifications.list"], []),
  // Who is online and what they play, to look at; the favourites come along, a device never changes them (lane L8c).
  friends: live(["friends"], ["steam.friends"], ["friendsFilter", "friendFavorites"]),
};

/** Kinds no phone or tablet ever shows, whatever its rights: nobody is offered them for one (the studio's shelf, "Neu vom PC"). */
export const neverOnDevices: ReadonlySet<WidgetKind> = new Set<WidgetKind>(["phone"]);

/** Kinds whose support depends on their configuration. */
export const remoteVariants = {
  "timer:sleep": live(["media"], ["sleep.start", "sleep.extend", "sleep.pause", "sleep.resume", "sleep.cancel"], ["timerMode"]),
} satisfies Record<string, KindSupport>;

/** With the tier "Programme starten" (Launch; over USB and, since ruling R44, over Wi-Fi): the shortcut tiles start saved
 * entries of every kind by id, the game tiles start games, built widgets run their blocks by id, the media widget starts
 * music apps, the friends widget opens Steam. What the person wants to be asked about, or a file brought, asks on the device first
 * (lane L8b, widgets/DeviceAsk.tsx). */
export const remoteLaunch: Partial<Record<WidgetKind, LiveKind>> = {
  shortcuts: live([], ["shortcut.start"], ["shortcutGroup", "shortcutIds", "shortcutShows"]),
  game: live(["games"], ["games.library", "games.cover", "games.launch", "hardware.history"], []),
  // A block runs by widget and block id ("custom.run"; the host checks each action's own data area and right); its
  // values need their data areas and only show with them. The leases of the values it shows: demand.set, network.ping.
  custom: live([], ["custom.run", "demand.set", "network.ping"], ["custom"]),
  // Every base command (this entry replaces the base one for a Launch device) plus the music apps.
  media: live(mediaBase.scopes, [...mediaBase.commands, "media.launch", "media.resume"], mediaBase.config),
  // A friend's profile or chat in Steam ("steam.open"). It replaces the base entry, so it repeats everything of it and
  // needs no more than it (lane L8c, review): the host's "steam.open" also needs the data area games, so without it the
  // card stays as for any device and only hides Steam's buttons (SteamFriends.tsx).
  friends: live(["friends"], ["steam.friends", "steam.open"], ["friendsFilter", "friendFavorites"]),
};

/** With the device's own grant "PC-Aktionen" (ruling R42; the tier "Bedienen" at least): the PC actions widget runs
 * exactly the actions it offers on the PC (PowerWidget.tsx), each asked first in the widget as on the panel. */
export const remotePcActions: Partial<Record<WidgetKind, LiveKind>> = {
  power: live([], ["power.action"], ["powerAction"]),
};

/** With the device's own right "PC-Steuerung" (E10; the tier "Bedienen" at least): brightness, "Nicht stören", power
 * plan, OLED protection, kitchen timer and window switcher, from 0.36 on HDR and capture (RemoteCommands.PcControl.cs, lane L8a). Each change names the
 * widget; the PC takes what the widget saved there (monitor, emergency key, "Nicht stören" of the timer) from its profile,
 * refuses everything while Windows is locked and shows who changed it. Window titles need the data area windows, the
 * power plan the data area system (its state). The PC controls' volume and microphone tiles need the data area media
 * (without it they show no device), their PC actions the grant "PC-Aktionen". */
export const remotePcControl: Partial<Record<WidgetKind, LiveKind>> = {
  // The same timer as on the PC (host TimerService); a device also rings for the timer it shows.
  timer: live([], ["timer.read", "timer.start", "timer.pause", "timer.reset", "timer.set", "timer.extend", "timer.dismiss"], ["timerMode"]),
  // Moving a window to another monitor stays on the PC.
  windows: live(["windows"], ["windows.list", "windows.focus"], []),
  controls: live([], ["display.list", "display.brightness", "oled.toggle", "dnd.set", "power.setPlan", "demand.set", "audio.set", "power.action"], ["controlTiles"]),
  oled: live([], ["display.list", "oled.toggle"], []),
  dnd: live([], ["dnd.set"], []),
  // Which screens there are, by place, and HDR on or off (hdr/useHdr.ts); the state key "hdr" stays on the PC.
  hdr: live([], ["display.list", "display.hdr"], []),
  // The keys of the card (capture/DeviceCapture.tsx): a tap captures at the PC and the file stays there; an area is chosen at the PC. Clips
  // are switched off, and on again once the PC has allowed them (DeviceClips.tsx).
  capture: live([], ["capture.read", "capture.shot", "capture.clip", "capture.replay"], ["captureKeys"]),
  powerplan: live(["system"], ["demand.set", "power.setPlan"], ["powerPlans"]),
};

/** With the device's own right "Discord bedienen" (E10; the tier "Bedienen" at least): microphone, sound, joining one of
 * the PC's saved favourites (or the call just left), leaving the call and muting a person of the call for the PC only
 * (remote/DiscordCard.tsx, widgets/DiscordCallDirect.tsx; a fixed list on the host). Replaces the base entry for such
 * a device, so it repeats the base command. */
export const remoteDiscordControl: Partial<Record<WidgetKind, LiveKind>> = {
  discord: live(["discordVoice"], ["demand.set", "discord.action", "discord.members"], []),
};

/** With the device's own right "KI-Freigaben" (E10; the tier "Bedienen" at least): allowing or denying the requests of
 * Claude Code and Codex. */
export const remoteAgentApprovals: Partial<Record<WidgetKind, LiveKind>> = {
  // The status card's data and, one at a time, the open requests with "Ablehnen" / "Erlauben" (lane L8c,
  // remote/DeviceApprovals.tsx). It replaces the base entry, so it repeats everything of it.
  agents: live(["agents"], ["demand.set", "agents.activity", "agents.requests", "agents.decide"], ["agent"]),
};

/** With the device's own right "Dateien an den PC senden" (0.36; the tier "Bedienen" at least) no kind becomes live: the
 * page itself sends, from its menu. 0.36 base: the files lane adds a kind here if its card offers sending. */
export const remoteFiles: Partial<Record<WidgetKind, LiveKind>> = {};

/** Each right's table, in the order a kind's entry is looked up. */
export const remoteGranted: Readonly<Record<DeviceRight, Partial<Record<WidgetKind, LiveKind>>>> = {
  launch: remoteLaunch, pcActions: remotePcActions, pcControl: remotePcControl, discordControl: remoteDiscordControl, agentApprovals: remoteAgentApprovals,
  files: remoteFiles,
};
const rights = Object.keys(remoteGranted) as DeviceRight[];

/** A right's entry for a kind, if the right has one. */
const grantedEntry = (right: DeviceRight, kind: WidgetKind): LiveKind | undefined => remoteGranted[right][kind];

/** Every entry with its name (kinds and variants; with `granted` also each right's entries, named "<kind>:<right>"), for
 * the checks. */
export const remoteKinds = (granted = false): [string, KindSupport][] => [
  ...Object.entries(remoteSupport),
  ...Object.entries(remoteVariants),
  ...(granted ? rights.flatMap((right) => Object.entries(remoteGranted[right]).flatMap(([kind, entry]): [string, KindSupport][] =>
    entry ? [[`${kind}:${right}`, entry]] : [])) : []),
];

/** The grants from the older form `(launch, pcActions)` or a grants object; null or missing holds nothing (but
 * `pcActions` of the older form). */
function grantsOf(grants: DeviceGrants | boolean | null | undefined, pcActions: boolean | undefined): DeviceGrants {
  if (grants === null || grants === undefined) return { pcActions: pcActions === true };
  return typeof grants === "object" ? grants : { launch: grants === true, pcActions: pcActions === true };
}

/** The entry the device uses for a widget. `grants`: what the device holds (DeviceGrants), or in the older form `launch`
 * (the tier "Programme starten") followed by `pcActions` (the grant "PC-Aktionen" with the tier "Bedienen" at least). */
export function supportOf(widget: Widget, grants?: DeviceGrants | boolean | null, pcActions?: boolean): KindSupport {
  if (widget.kind === "timer" && widget.config.timerMode === "sleep") return remoteVariants["timer:sleep"];
  const held = grantsOf(grants, pcActions);
  for (const right of rights) {
    const entry = held[right] ? grantedEntry(right, widget.kind) : undefined;
    if (entry) return entry;
  }
  return remoteSupport[widget.kind] ?? pcOnly("unknown kind");
}

/** The right that makes a kind live that is "pc-only" without it, or null. Such a widget is "not-shared" without the
 * right, with the way to it (R43). */
export function rightFor(widget: Widget): DeviceRight | null {
  if (remoteSupport[widget.kind]?.support !== "pc-only") return null;
  return rights.find((right) => grantedEntry(right, widget.kind)) ?? null;
}

export type WidgetAvailability = "live" | "pc-only" | "not-shared";

/** What the device shows for a widget. `scopes` null: not known, the widget shows what arrives. `grants` as in
 * `supportOf` (a grants object, or `launch` followed by `pcActions`). */
export function widgetAvailability(widget: Widget, scopes: readonly Scope[] | null, grants?: DeviceGrants | boolean | null, pcActions?: boolean): WidgetAvailability {
  const entry = supportOf(widget, grants, pcActions);
  if (entry.support === "pc-only") return rightFor(widget) ? "not-shared" : "pc-only";
  return scopes && !entry.scopes.every((scope) => scopes.includes(scope)) ? "not-shared" : "live";
}
