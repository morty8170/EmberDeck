// What a phone or tablet does with each widget kind. "live": the widget itself, fed by the host with the device's
// cut-down state; it may use only the commands listed here (the host's RemoteCommands allows them for devices) and reads
// only the listed configuration fields (RemoteFieldPolicy sends them). remoteContract.test.ts compares both lists with
// the host. "pc-only": a calm surface "Auf dem PC verfügbar" with the reason instead (grants.ts), never an empty or
// invented widget. A live widget whose data areas are not all shared with the device, and a widget that only a right of
// the device makes live (the tables below: remoteLaunch, remotePcActions, remotePcControl, remoteDiscordControl,
// remoteAgentApprovals), shows "Für dieses Gerät nicht freigegeben" with the way to the switch on the PC (R43).
//
// Target state of the Android app plan (E10, rights model): every dashboard widget works on the phone, each behind its
// own right or data area. Entries marked `pendingOnDevice` are that target, but their device side is not built yet
// (lanes L8a–c): until a lane removes the marker such an entry counts as absent, so the device still shows the calm
// placeholder it shows today. `pendingOnDevice(widget)` tells the placeholder it is one of them. The marker, the
// `pending()` helper and `pendingOnDevice()` go at the integration (search "pendingOnDevice").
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
  /** DEVELOPMENT MARKER (Android app plan; removed at the integration): the target entry, not built on devices yet.
   * Counts as absent until the lane that builds it removes the marker. */
  pendingOnDevice?: true;
}
export interface PcOnlyKind { support: "pc-only"; /** Why, for readers of the code. */ why: string }
export type KindSupport = LiveKind | PcOnlyKind;

/** A right of the device that makes a kind live or gives it more (rights model): the tier "Programme starten"
 * ("launch") or a right of its own – "PC-Aktionen", "PC-Steuerung", "Discord bedienen", "KI-Freigaben". Every right of
 * its own needs the tier "Bedienen". */
export type DeviceRight = "launch" | "pcActions" | "pcControl" | "discordControl" | "agentApprovals";
/** What the device holds of each right (missing: not held). `launch`: the tier "Programme starten". */
export type DeviceGrants = Partial<Record<DeviceRight, boolean>>;

const live = (scopes: readonly Scope[], commands: readonly Command[], config: readonly (keyof WidgetConfig)[]): LiveKind => ({ support: "live", scopes, commands, config });
const pcOnly = (why: string): PcOnlyKind => ({ support: "pc-only", why });
/** DEVELOPMENT MARKER (see the top of this file): the target entry of a kind whose device side a lane still builds. Its
 * commands and configuration fields are completed by that lane when it removes the marker. */
const pending = (entry: LiveKind): LiveKind => ({ ...entry, pendingOnDevice: true });

/** Configuration fields every widget has. */
export const commonConfig: readonly (keyof WidgetConfig)[] = ["title", "cardStyle", "accent", "hideTitle"];

/** What every device gets, whatever its rights. A kind that only a right makes live is "pc-only" here and has its entry
 * in that right's table (it then shows the way to the right, never a bare "only on the PC"). */
export const remoteSupport: Record<WidgetKind, KindSupport> = {
  clock: live([], [], ["showSeconds", "showDate", "clockStyle", "clockFace", "clockNumbers", "clockHands", "timeZone", "zoneLabel"]),
  sensors: live(["system"], ["demand.set"], ["sensorIds", "display", "warning", "hardwareNames", "pollSeconds"]),
  network: live(["system"], ["demand.set", "network.ping"], []),
  storage: live(["system"], ["demand.set"], ["storageDrives", "storageWarn", "storageDetails"]),
  batteries: live(["system"], ["demand.set"], ["batteryDevices", "batteryWarn"]),
  media: live(["media"], ["media.control", "media.apps", "audio.spectrum", "spotify.read", "spotify.act"], ["idleWeather"]),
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
  game: live(["games"], ["games.library", "games.cover"], []),
  // Status and counts only: the host sends no titles, prompts, folders or output to a device (answering requests:
  // remoteAgentApprovals).
  agents: live(["agents"], ["demand.set"], ["agent"]),
  // Who is in the call, read-only (remote/RemoteWidgets.tsx); the buttons: remoteDiscordControl.
  discord: live(["discordVoice"], ["demand.set"], []),
  news: live([], ["feeds.read", "feeds.images"], ["newsFeeds", "newsLayout", "newsImages", "newsRefresh", "newsUnreadOnly"]),
  markets: live([], ["markets.quotes"], ["marketSymbols", "marketCurrency", "marketRange"]),
  github: live([], ["github.repos", "github.details", "github.stars"], ["githubRepos", "githubShow", "githubRefresh"]),
  // Shown once the device may see the area (off by default); a device never edits them.
  notes: live(["notes"], [], ["notes", "noteSize", "notePaper"]),
  checklist: live(["notes"], [], ["lists", "showDone", "showProgress"]),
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
  // The data areas decide (E10): usage limits belong to the AI agents, Windows notifications and Steam friends have
  // their own.
  // The usage limits come with the agents' state (two windows each, never plan or account; lane L8c).
  limits: live(["agents"], ["demand.set"], ["limitsAgent"]),
  // EmberDeck's notifications, read-only: titles and texts with the data area (lane L8c, remote/deviceInbox.ts).
  notifications: live(["notifications"], ["notifications.list"], []),
  // Who is online and what they play, to look at; the favourites come along, a device never changes them (lane L8c).
  friends: live(["friends"], ["steam.friends"], ["friendsFilter", "friendFavorites"]),
};

/** Kinds whose support depends on their configuration. */
export const remoteVariants = {
  "timer:sleep": live(["media"], ["sleep.start", "sleep.extend", "sleep.pause", "sleep.resume", "sleep.cancel"], ["timerMode"]),
} satisfies Record<string, KindSupport>;

/** With the tier "Programme starten" (Launch; over USB and, since ruling R44, over Wi-Fi): the shortcut tiles start saved
 * entries by id, the game tiles start games, built widgets run their actions, the media widget starts music apps, the
 * friends widget opens Steam (the host refuses whatever the PC would ask about first: "Nur am PC möglich."). */
export const remoteLaunch: Partial<Record<WidgetKind, LiveKind>> = {
  shortcuts: live([], ["shortcut.start"], ["shortcutGroup"]),
  game: live(["games"], ["games.library", "games.cover", "games.launch"], []),
  // Lane L8b completes it (the built widget's actions).
  custom: pending(live([], [], [])),
  // Lane L8b completes it: the media widget's music apps ("media.launch", "media.resume").
  media: pending(live(["media"], [], [])),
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
 * plan, OLED protection, kitchen timer and window switcher. Window titles need the data area windows, the power plan
 * the data area system (its state). */
export const remotePcControl: Partial<Record<WidgetKind, LiveKind>> = {
  timer: pending(live([], [], [])),
  windows: pending(live(["windows"], [], [])),
  controls: pending(live([], [], [])),
  oled: pending(live([], [], [])),
  dnd: pending(live([], [], [])),
  powerplan: pending(live(["system"], [], [])),
};

/** With the device's own right "Discord bedienen" (E10; the tier "Bedienen" at least): microphone, sound, joining and
 * leaving a voice channel. */
export const remoteDiscordControl: Partial<Record<WidgetKind, LiveKind>> = {
  discord: pending(live(["discordVoice"], [], [])),
};

/** With the device's own right "KI-Freigaben" (E10; the tier "Bedienen" at least): allowing or denying the requests of
 * Claude Code and Codex. */
export const remoteAgentApprovals: Partial<Record<WidgetKind, LiveKind>> = {
  // The status card's data and, one at a time, the open requests with "Ablehnen" / "Zulassen" (lane L8c,
  // remote/DeviceApprovals.tsx). It replaces the base entry, so it repeats everything of it.
  agents: live(["agents"], ["demand.set", "agents.requests", "agents.decide"], ["agent"]),
};

/** Each right's table, in the order a kind's entry is looked up. */
export const remoteGranted: Readonly<Record<DeviceRight, Partial<Record<WidgetKind, LiveKind>>>> = {
  launch: remoteLaunch, pcActions: remotePcActions, pcControl: remotePcControl, discordControl: remoteDiscordControl, agentApprovals: remoteAgentApprovals,
};
const rights = Object.keys(remoteGranted) as DeviceRight[];

/** A base entry as it counts right now: a pending one is still "pc-only" (DEVELOPMENT MARKER). */
const settled = (entry: KindSupport): KindSupport =>
  entry.support === "live" && entry.pendingOnDevice ? pcOnly("pendingOnDevice: the device side is not built yet") : entry;
/** A right's entry for a kind as it counts right now: none while pending (DEVELOPMENT MARKER). */
const grantedEntry = (right: DeviceRight, kind: WidgetKind): LiveKind | undefined => {
  const entry = remoteGranted[right][kind];
  return entry && !entry.pendingOnDevice ? entry : undefined;
};

/** Every entry with its name, as it counts right now (kinds and variants; with `granted` also each right's entries,
 * named "<kind>:<right>"), for the checks. Pending entries (DEVELOPMENT MARKER) are left out of the rights' entries and
 * count as "pc-only" among the kinds. */
export const remoteKinds = (granted = false): [string, KindSupport][] => [
  ...Object.entries(remoteSupport).map(([kind, entry]): [string, KindSupport] => [kind, settled(entry)]),
  ...Object.entries(remoteVariants),
  ...(granted ? rights.flatMap((right) => Object.keys(remoteGranted[right]).flatMap((kind): [string, KindSupport][] => {
    const entry = grantedEntry(right, kind as WidgetKind);
    return entry ? [[`${kind}:${right}`, entry]] : [];
  })) : []),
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
  const base = remoteSupport[widget.kind];
  return base ? settled(base) : pcOnly("unknown kind");
}

/** The right that makes a kind live that is "pc-only" without it, or null. Such a widget is "not-shared" without the
 * right, with the way to it (R43). Pending entries (DEVELOPMENT MARKER) give no right yet. */
export function rightFor(widget: Widget): DeviceRight | null {
  if (remoteSupport[widget.kind]?.support !== "pc-only") return null;
  return rights.find((right) => grantedEntry(right, widget.kind)) ?? null;
}

/** DEVELOPMENT MARKER (removed at the integration): the device shows this widget's calm placeholder only because its
 * target entry is not built on devices yet – whatever the device's rights, nothing makes it live today, but this update
 * will ("Kommt mit diesem Update"). */
export function pendingOnDevice(widget: Widget): boolean {
  const everything: DeviceGrants = Object.fromEntries(rights.map((right) => [right, true]));
  if (supportOf(widget, everything).support !== "pc-only") return false;
  const base = remoteSupport[widget.kind];
  return (base?.support === "live" && base.pendingOnDevice === true) || rights.some((right) => remoteGranted[right][widget.kind]?.pendingOnDevice === true);
}

export type WidgetAvailability = "live" | "pc-only" | "not-shared";

/** What the device shows for a widget. `scopes` null: not known, the widget shows what arrives. `grants` as in
 * `supportOf` (a grants object, or `launch` followed by `pcActions`). */
export function widgetAvailability(widget: Widget, scopes: readonly Scope[] | null, grants?: DeviceGrants | boolean | null, pcActions?: boolean): WidgetAvailability {
  const entry = supportOf(widget, grants, pcActions);
  if (entry.support === "pc-only") return rightFor(widget) ? "not-shared" : "pc-only";
  return scopes && !entry.scopes.every((scope) => scopes.includes(scope)) ? "not-shared" : "live";
}
