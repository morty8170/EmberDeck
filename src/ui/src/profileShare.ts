// What a profile carries that belongs to this PC or to the person, not to the layout. One list for both directions:
// an import keeps this PC's device settings, and an export "for sharing" leaves them out together with personal content.
import type { Profile, ShortcutStep } from "./types";
import type { AudioDeviceRef } from "./audioProfiles";
import { isCaptureKey } from "./capture/captureGrammar";
import { allPages } from "./deviceLayouts";
import { sourceNames, type Action, type CustomWidget, type DataSource } from "./custom";
import { msg, t } from "./i18n";
import { actionKinds, unknownName } from "./newer";
import { shareableUrl } from "./widgetShare";

/** Settings bound to this PC: the panel (monitor id, full screen), global hotkeys, game processes and the weather place. */
export const deviceSettings = ["displayId", "fullscreen", "hotkeys", "gameProcesses", "weather"] as const;
export type DeviceSetting = (typeof deviceSettings)[number];
/** Names of the device settings for the hint after an import (translated where shown). */
export const deviceSettingNames: Record<DeviceSetting, string> = {
  displayId: msg("Panel-Monitor"), fullscreen: msg("Vollbild"), hotkeys: msg("Tastenkürzel"), gameProcesses: msg("Spieleprozesse"), weather: msg("Wetterort"),
};

/**
 * An imported profile keeps this PC's device settings: another PC's monitor id would hide the deck after the next
 * start (and end the autostart), its hotkeys and game processes belong to that PC. The weather keeps this PC's place,
 * the unit comes with the import. Returns which settings differed and were kept.
 */
export function keepDeviceSettings(imported: Profile, current: Profile): { profile: Profile; kept: DeviceSetting[] } {
  const profile = structuredClone(imported);
  const s = profile.settings, mine = current.settings;
  const kept: DeviceSetting[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(s.displayId, mine.displayId)) { s.displayId = mine.displayId; kept.push("displayId"); }
  if (s.fullscreen !== mine.fullscreen) { s.fullscreen = mine.fullscreen; kept.push("fullscreen"); }
  if (!same(s.hotkeys, mine.hotkeys)) {
    if (mine.hotkeys === undefined) delete s.hotkeys; else s.hotkeys = structuredClone(mine.hotkeys);
    kept.push("hotkeys");
  }
  if (!same(s.gameProcesses, mine.gameProcesses)) { s.gameProcesses = [...mine.gameProcesses]; kept.push("gameProcesses"); }
  const place = (w: Profile["settings"]["weather"]) => [w.enabled, w.name, w.latitude, w.longitude];
  if (!same(place(s.weather), place(mine.weather))) {
    s.weather = { ...s.weather, enabled: mine.weather.enabled, name: mine.weather.name, latitude: mine.weather.latitude, longitude: mine.weather.longitude };
    kept.push("weather");
  }
  return { profile, kept };
}

/** Shortcut types whose target is a path or address on this PC (paths often contain the Windows user name). */
const localTargets: string[] = ["app", "folder", "script", "url"];
/** Leaves the fields this version knows. Whether a further one of a later version is personal is not known here, so it stays
 * behind, on a known kind as on an unknown one (newer.ts). A new field that may be shared belongs into these lists. */
const only = (value: object, keys: readonly string[]) => { for (const key of Object.keys(value)) if (!keys.includes(key)) delete (value as Record<string, unknown>)[key]; };
const shortcutKeys = ["id", "label", "type", "target", "icon", "group", "confirm", "steps"];
const customKeys = ["layout", "columns", "blocks"], ruleKeys = ["op", "value", "color", "hide"];
const blockKeys = ["id", "type", "label", "text", "source", "unit", "decimals", "min", "max", "size", "color", "image", "action", "longAction", "rules"];
/** What each kind has beside its kind; every source not named here has a field. */
const actionKeys: Record<Action["kind"], string> = { deck: "action", power: "action", shortcut: "id", ha: "entity", url: "url", audio: "profile" };
const sourceKeys: Partial<Record<DataSource["kind"], readonly string[]>> = { sensor: ["id"], ha: ["entity"], formula: ["expr", "vars"] };
function clearTarget<T extends Omit<ShortcutStep, "type"> & { type: string }>(shortcut: T): T {
  const newer = unknownName(shortcut.type, actionKinds);
  only(shortcut, shortcutKeys);
  if (newer || localTargets.includes(shortcut.type)) shortcut.target = "";
  return shortcut;
}

/** An audio device in a profile for sharing: only which one it was, output or microphone. The profile keeps its parts, so
 * applying it elsewhere says what was not found, and its refresh button fills in the devices of that PC. */
const sharedDevice = (flow: "Render" | "Capture"): AudioDeviceRef => ({ id: "shared", name: flow === "Render" ? t("Ausgabegerät") : t("Mikrofon") });

/** An action of a built widget or a long press, for sharing: a web link keeps only scheme, host and path (the same rule
 * as the widget export, widgetShare.ts), a Home Assistant entity is emptied (the button stays; it asks before it runs
 * after an import anyway). Undefined drops an address that cannot be read as http(s) and an action of an unknown kind. */
function shareableAction(action: Action | undefined): Action | undefined {
  if (!action || !Object.hasOwn(actionKeys, action.kind)) return undefined;
  only(action, ["kind", "confirm", actionKeys[action.kind]]);
  if (action.kind === "ha") action.entity = "";
  if (action.kind === "url") {
    const link = shareableUrl(action.url);
    if (!link) return undefined;
    action.url = link.url;
  }
  return action;
}
/** The same for a source; undefined for one of an unknown kind. */
function shareableSource(source: DataSource | undefined): DataSource | undefined {
  if (!source || !Object.hasOwn(sourceNames, source.kind)) return undefined;
  only(source, ["kind", ...(sourceKeys[source.kind] ?? ["field"])]);
  if (source.kind === "ha") source.entity = "";
  if (source.kind === "formula") for (const [name, value] of Object.entries(source.vars ?? {})) if (!shareableSource(value)) delete source.vars[name];
  return source;
}
function clearCustom(custom: CustomWidget | undefined): void {
  if (!custom) return;
  only(custom, customKeys);
  for (const block of custom.blocks) {
    only(block, blockKeys);
    block.rules?.forEach((rule) => only(rule, ruleKeys));
    if (!shareableSource(block.source)) delete block.source;
    const action = shareableAction(block.action), long = shareableAction(block.longAction);
    if (action) block.action = action; else delete block.action;
    if (long) block.longAction = long; else delete block.longAction;
  }
}

/** The public servers the settings offer for the ping (MoreSettings.tsx); an own address may belong to the home network. */
const offeredPingTargets = ["8.8.8.8", "9.9.9.9"];

/**
 * A copy for sharing (community, help forum, another person): layouts, appearance, themes and widget settings stay;
 * left out are the device settings above (weather place, monitor id, hotkeys, game processes), an own ping address,
 * program paths, arguments and addresses of shortcuts, notes, checklists, picture folders (picture frame and the
 * background of Standby), news feed addresses (they can contain access
 * parameters), GitHub repositories, Steam and Discord favourites, the audio devices of audio profiles (their Windows name
 * and id; name, view, volumes and apps of a profile stay), the battery devices and the screens (for screenshots) chosen for a widget, Home Assistant
 * entities (also in built widgets, their templates and long-press actions, whose web links keep only scheme, host and
 * path), the game library settings and an own background picture or video (its file is not part of the export anyway), also in own themes and in the look from
 * before the Christmas theme.
 */
export function shareableProfile(profile: Profile): Profile {
  const p = structuredClone(profile);
  const s = p.settings;
  s.displayId = "";
  s.fullscreen = false;
  delete s.hotkeys;
  s.gameProcesses = [];
  s.weather = { enabled: false, name: msg("Mein Standort"), latitude: 0, longitude: 0, unit: s.weather.unit };
  delete s.discordFavorites;
  delete s.discordTextFavorites;
  delete s.games;
  delete s.backgroundMedia;
  delete s.beforeSeason?.look?.backgroundMedia;
  for (const theme of s.themes ?? []) delete theme.values.backgroundMedia;
  delete s.standby?.photoSource;
  if (s.pingTarget && !offeredPingTargets.includes(s.pingTarget)) delete s.pingTarget;
  for (const shortcut of p.shortcuts) {
    clearTarget(shortcut);
    shortcut.steps?.forEach(clearTarget);
  }
  for (const audio of s.audioProfiles ?? []) {
    if (audio.output) audio.output = sharedDevice("Render");
    if (audio.input) audio.input = sharedDevice("Capture");
    for (const device of audio.devices ?? []) Object.assign(device, sharedDevice(device.flow));
  }
  // Device layouts (phone, tablet) travel along; the widgets on their own pages are cleaned like the panel's.
  for (const page of allPages(p))
    for (const w of page.widgets) {
      const c = w.config;
      delete c.notes; delete c.lists; delete c.photoSource; delete c.newsFeeds; delete c.githubRepos;
      delete c.friendFavorites; delete c.haEntities; delete c.monitorId; delete c.pinnedSession; delete c.batteryDevices;
      // A screen chosen for screenshots is one of this PC: elsewhere the card begins with the main one.
      if (c.captureKeys) c.captureKeys = [...new Set(c.captureKeys.map((key) => key.startsWith("screen:") && isCaptureKey(key) ? "screen:main" : key))];
      clearCustom(c.custom);
      const long = shareableAction(c.longPress);
      if (long) c.longPress = long; else delete c.longPress;
    }
  for (const template of s.widgetTemplates ?? []) clearCustom(template.custom);
  return p;
}
