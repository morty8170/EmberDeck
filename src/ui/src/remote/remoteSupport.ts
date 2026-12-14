// What a phone or tablet does with each widget kind (phase 1). "live": the widget itself, fed by the host with the
// device's cut-down state; it may use only the commands listed here (the host's RemoteCommands allows them for devices)
// and reads only the listed configuration fields (RemoteFieldPolicy sends them). remoteContract.test.ts compares both
// lists with the host. "pc-only": a calm surface "Auf dem PC verfügbar" with the reason instead (grants.ts), never an
// empty or invented widget. A live widget whose data areas are not all shared with the device, and a widget that only a
// right of the device makes live (remoteLaunch, remotePcActions), shows "Für dieses Gerät nicht freigegeben" with the way
// to the switch on the PC (R43).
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

const live = (scopes: readonly Scope[], commands: readonly Command[], config: readonly (keyof WidgetConfig)[]): LiveKind => ({ support: "live", scopes, commands, config });
const pcOnly = (why: string): PcOnlyKind => ({ support: "pc-only", why });

/** Configuration fields every widget has. */
export const commonConfig: readonly (keyof WidgetConfig)[] = ["title", "cardStyle", "accent", "hideTitle"];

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
  // The running game, otherwise the library to look at (starting games stays on the PC).
  game: live(["games"], ["games.library", "games.cover"], []),
  // Status and counts only: the host sends no titles, prompts, folders or output to a device.
  agents: live(["agents"], ["demand.set"], ["agent"]),
  // Who is in the call, read-only: muting, channels and servers stay on the PC (remote/RemoteWidgets.tsx).
  discord: live(["discordVoice"], ["demand.set"], []),
  news: live([], ["feeds.read", "feeds.images"], ["newsFeeds", "newsLayout", "newsImages", "newsRefresh", "newsUnreadOnly"]),
  markets: live([], ["markets.quotes"], ["marketSymbols", "marketCurrency", "marketRange"]),
  github: live([], ["github.repos", "github.details", "github.stars"], ["githubRepos", "githubShow", "githubRefresh"]),
  // Shown once the device may see the area (off by default); a device never edits them.
  notes: live(["notes"], [], ["notes", "noteSize", "notePaper"]),
  checklist: live(["notes"], [], ["lists", "showDone", "showProgress"]),
  photos: live(["photos"], ["photos.list"], ["photoSource", "photoSeconds", "photoOrder", "photoTransition", "photoFit", "photoRound", "photoInfo"]),
  // The kitchen timer counts and rings on the PC; the sleep timer is a variant (timer:sleep below).
  timer: pcOnly("the kitchen timer runs, rings and notifies on the PC"),
  shortcuts: pcOnly("starting programs needs the tier Launch: see remoteLaunch"),
  windows: pcOnly("the window switcher moves windows on the PC"),
  custom: pcOnly("built widgets carry addresses, shortcuts and programs; a device gets them with an empty configuration"),
  controls: pcOnly("monitor brightness, OLED protection and do-not-disturb belong to the PC"),
  oled: pcOnly("OLED protection of the PC's monitors never acts from a device"),
  dnd: pcOnly("do-not-disturb of the PC"),
  power: pcOnly("the PC actions need the device's own grant \"PC-Aktionen\" (R42): see remotePcActions"),
  powerplan: pcOnly("switching the PC's power plan stays on the PC"),
  limits: pcOnly("usage limits of the agents are not sent to devices"),
  notifications: pcOnly("Windows notifications are not sent to devices in phase 1"),
  friends: pcOnly("Steam friends are not sent to devices"),
};

/** Kinds whose support depends on their configuration. */
export const remoteVariants = {
  "timer:sleep": live(["media"], ["sleep.start", "sleep.extend", "sleep.pause", "sleep.resume", "sleep.cancel"], ["timerMode"]),
} satisfies Record<string, KindSupport>;

/** With the tier "Programme starten" (Launch; over USB and, since ruling R44, over Wi-Fi): the shortcut tiles start saved
 * entries by id, the game tiles start games (the host refuses whatever the PC would ask about first: "Nur am PC
 * möglich."). */
export const remoteLaunch = {
  shortcuts: live([], ["shortcut.start"], ["shortcutGroup"]),
  game: live(["games"], ["games.library", "games.cover", "games.launch"], []),
} satisfies Partial<Record<WidgetKind, KindSupport>>;

/** With the device's own grant "PC-Aktionen" (ruling R42; the tier "Bedienen" at least): the PC actions widget runs
 * exactly the actions it offers on the PC (PowerWidget.tsx), each asked first in the widget as on the panel. */
export const remotePcActions = {
  power: live([], ["power.action"], ["powerAction"]),
} satisfies Partial<Record<WidgetKind, KindSupport>>;

/** Every entry with its name (kinds and variants; with `granted` also the entries of the tier Launch and of the grant
 * "PC-Aktionen"), for the checks. */
export const remoteKinds = (granted = false): [string, KindSupport][] => [...Object.entries(remoteSupport), ...Object.entries(remoteVariants),
  ...(granted ? [
    ...Object.entries(remoteLaunch).map(([kind, entry]): [string, KindSupport] => [`${kind}:launch`, entry]),
    ...Object.entries(remotePcActions).map(([kind, entry]): [string, KindSupport] => [`${kind}:pcActions`, entry]),
  ] : [])];

/** `launch`: the device has the tier Launch; `pcActions`: the grant "PC-Aktionen" with the tier "Bedienen" at least. */
export function supportOf(widget: Widget, launch = false, pcActions = false): KindSupport {
  if (widget.kind === "timer" && widget.config.timerMode === "sleep") return remoteVariants["timer:sleep"];
  if (launch && widget.kind in remoteLaunch) return remoteLaunch[widget.kind as keyof typeof remoteLaunch];
  if (pcActions && widget.kind in remotePcActions) return remotePcActions[widget.kind as keyof typeof remotePcActions];
  return remoteSupport[widget.kind] ?? pcOnly("unknown kind");
}

/** The right that makes a kind live that is PC-only without it ("launch": the tier "Programme starten", "pcActions": the
 * grant "PC-Aktionen"), or null. Such a widget is "not-shared" without the right, with the way to it (R43). */
export function rightFor(widget: Widget): "launch" | "pcActions" | null {
  if (remoteSupport[widget.kind]?.support !== "pc-only") return null;
  return widget.kind in remoteLaunch ? "launch" : widget.kind in remotePcActions ? "pcActions" : null;
}

export type WidgetAvailability = "live" | "pc-only" | "not-shared";

/** What the device shows for a widget. `scopes` null: not known, the widget shows what arrives. */
export function widgetAvailability(widget: Widget, scopes: readonly Scope[] | null, launch = false, pcActions = false): WidgetAvailability {
  const entry = supportOf(widget, launch, pcActions);
  if (entry.support === "pc-only") return rightFor(widget) ? "not-shared" : "pc-only";
  return scopes && !entry.scopes.every((scope) => scopes.includes(scope)) ? "not-shared" : "live";
}
