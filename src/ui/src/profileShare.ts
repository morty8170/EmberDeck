// What a profile carries that belongs to this PC or to the person, not to the layout. One list for both directions:
// an import keeps this PC's device settings, and an export "for sharing" leaves them out together with personal content.
import type { PageOptions, Profile, Shortcut, ShortcutStep } from "./types";
import type { AudioDeviceRef } from "./audioProfiles";
import { isCaptureKey } from "./capture/captureGrammar";
import { storedPages } from "./deviceLayouts";
import { sourceNames, type Action, type Block, type CustomWidget, type DataSource, type Rule } from "./custom";
import { msg, t } from "./i18n";
import "./locales/en-claude-options";
import "./locales/en-steps";
import { namedShortcuts } from "./ownEntries";
import { bareName, fileName, longestName } from "./pathNames";
import { shareableUrl } from "./widgetShare";
import { stepProblem } from "./actions/stepCheck";

/** Settings bound to this PC: the panel (monitor id, full screen), global hotkeys, game processes and the weather place, and what its
 * person allowed EmberDeck to do by itself: read Discord's text channels, ask for the limits of their Claude plan, install updates. */
export const deviceSettings = ["displayId", "fullscreen", "hotkeys", "gameProcesses", "weather", "discordText", "claudeLimitsAuto", "updateMode"] as const;
export type DeviceSetting = (typeof deviceSettings)[number];
/** Names of the device settings for the hint after an import (translated where shown). */
export const deviceSettingNames: Record<DeviceSetting, string> = {
  displayId: msg("Panel-Monitor"), fullscreen: msg("Vollbild"), hotkeys: msg("Tastenkürzel"), gameProcesses: msg("Spieleprozesse"), weather: msg("Wetterort"),
  discordText: msg("Discord-Textkanäle"), claudeLimitsAuto: msg("Limits von selbst aktualisieren"), updateMode: msg("Updates"),
};
/** What the options of the fixed pages say about the look (true), and about the person: a key used once, hints taken away. */
const pageFields: Record<keyof Required<PageOptions>, boolean> = { gamingStats: true, gamingLibrary: true, gamingQuick: true, mediaOutput: true, discordTiles: true, standbyWeather: true,
  standbyCalendar: true, standbyStatus: true, standbySeconds: true, gamingClip: false, codexHintOff: false, claudeHintOff: false };
const personPages = (Object.keys(pageFields) as (keyof PageOptions)[]).filter((field) => !pageFields[field]);

type Settings = Profile["settings"];
function put<K extends keyof T, T extends object>(to: T, key: K, value: T[K] | undefined): void { if (value === undefined) delete to[key]; else to[key] = structuredClone(value); }
/** What this person used, allowed or took away stands in place of what the file says about its own person; without `mine` (nobody can
 * read this PC's profile) nothing of it is there. */
function keepPerson(s: Settings, mine?: Settings): void {
  for (const key of ["securityHintDismissed", "discordText", "claudeLimitsAuto"] as const) put(s, key, mine?.[key]);
  const pages = { ...s.pages };
  for (const key of personPages) put(pages, key, mine?.pages?.[key]);
  put(s, "pages", Object.keys(pages).length ? pages : undefined);
}
/** For a file that is taken over where this PC's profile cannot be read (onboarding/fileMarks.ts): its yes to anything and its hints
 * taken away go. How far its setup came and how updates are installed stay: here nothing else says it. */
export function withoutPerson(profile: Profile): Profile { keepPerson(profile.settings); return profile; }

/**
 * An imported profile keeps this PC's device settings: another PC's monitor id would hide the deck after the next
 * start (and end the autostart), its hotkeys and game processes belong to that PC. The weather keeps this PC's place,
 * the unit comes with the import. What the person has seen, used and allowed stays theirs: nobody's file says yes for them.
 * Returns which settings differed and were kept.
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
  if (!!s.discordText !== !!mine.discordText) kept.push("discordText");
  if (!!s.claudeLimitsAuto !== !!mine.claudeLimitsAuto) kept.push("claudeLimitsAuto");
  if ((s.updateMode ?? "auto") !== (mine.updateMode ?? "auto")) kept.push("updateMode");
  put(s, "updateMode", mine.updateMode);
  put(s, "onboarding", mine.onboarding);
  keepPerson(s, mine);
  return { profile, kept };
}

/** Leaves the fields this version knows. Whether a further one of a later version is personal is not known here, so it stays
 * behind, on a known kind as on an unknown one (newer.ts). A new field that may be shared belongs into these lists. */
const only = (value: object, keys: readonly string[]) => { for (const key of Object.keys(value)) if (!keys.includes(key)) delete (value as Record<string, unknown>)[key]; };
/** Every field of a type, whether it may be shared: the compiler asks for a new one here, so none is left out by forgetting it. */
const shared = <T,>(fields: Record<keyof Required<T>, boolean>) => Object.entries(fields).filter(([, may]) => may).map(([field]) => field);
const customKeys = shared<CustomWidget>({ layout: true, columns: true, blocks: true }), ruleKeys = shared<Rule>({ op: true, value: true, color: true, hide: true });
const blockKeys = shared<Block>({ id: true, type: true, label: true, text: true, source: true, unit: true, decimals: true, min: true, max: true, size: true, color: true, image: true, sign: true, word: true, action: true,
  longAction: true, rules: true });
/** What each kind has beside its kind; every source not named here has a field. */
const actionKeys: Record<Action["kind"], string> = { deck: "action", power: "action", shortcut: "id", ha: "entity", url: "url", audio: "profile" };
const sourceKeys: Partial<Record<DataSource["kind"], readonly string[]>> = { sensor: ["id"], ha: ["entity"], formula: ["expr", "vars"] };
/** Kinds of a shortcut or step whose target means the same on every PC and says nothing about its person. */
const openTargets = new Set(["hotkey", "audio", "package", "settings", "tool", "capture", "media", "volume", "mic", "sleeptimer", "dnd", "power", "view", "speedtest", "emberdeck", "discord", "wait"]);
/** The power plans Windows ships (PowerPlanService.cs); an own plan's id belongs to one PC. */
const windowsPlans = ["next", "381b4222-f694-41f0-9685-ff5bb260df2e", "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c", "a1841308-3541-4fab-bc81-f71556f20b4a", "e9a42b02-d5df-448d-aa00-03f14749eb61"];
/** The words some kinds take instead of a screen or a timer. */
const openWords: Record<string, string> = { hdr: "all", brightness: "all", oled: "auto", timer: "auto" };
/** The rest names a path, an address, a text, a device, a home, a channel or a person: emptied, and so is what a kind of a newer
 * version holds, or a known one that is not complete (nobody can say what stands there). An empty target stays in the profile
 * as a step to choose again; the host never runs it. */
const staysOpen = ({ type, target }: { type: string; target: string }) => openTargets.has(type) || (Object.hasOwn(openWords, type) && openWords[type] === target)
  || (type === "theme" && target.startsWith("preset:")) || (type === "powerplan" && windowsPlans.includes(target.toLowerCase()));
/** What a step has, and what only a tile has: free words the person sees and shares knowingly. */
const stepKeys = ["type", "target", "value", "confirm"], shortcutKeys = [...stepKeys, "id", "label", "icon", "sign", "own", "group", "steps"];
/** The Windows tiles: only tiles, never a step, so the check of steps does not know them. */
const windowsTiles = ["audio", "display", "discord"];
function clearTarget(shortcut: Omit<ShortcutStep, "type"> & { type: string }, tile: boolean): void {
  const all = shortcut as unknown as Record<string, unknown>;
  only(shortcut, tile ? shortcutKeys : stepKeys);
  if (typeof all.confirm !== "boolean") delete all.confirm;
  // The steps of a chain are looked at one by one.
  const keeps = tile && shortcut.type === "system" ? windowsTiles.includes(shortcut.target) : staysOpen(shortcut) && !stepProblem({ ...shortcut, steps: undefined });
  if (!keeps) shortcut.target = "";
  // A chosen screen is one of this PC: elsewhere the main one.
  if (keeps && shortcut.type === "capture" && typeof all.value === "string") all.value = "screen:main";
  // A Windows tile has no value; that of a Discord button is the channel's number (which button it was stays).
  if (!keeps || shortcut.type === "system" || shortcut.type === "discord") delete all.value;
}

/** The names of the devices in Home Assistant by their ids. */
export type Homes = ReadonlyMap<string, string>;

/** Kinds whose button the shortcut editor calls by something of this PC or its home (editor/shortcuts/steps.ts `say`): what such a
 * button is called in a shared copy (as actions/catalogue.ts does), and the name the editor gave it, if that can be told now. A
 * program's and a web page's name stay: they only say what to choose there. */
const namedByPc: Record<string, { usual: string; given: (step: Pick<ShortcutStep, "target" | "value">, homes?: Homes) => string | undefined }> = {
  folder: { usual: msg("Ordner öffnen"), given: ({ target }) => fileName(target) },
  file: { usual: msg("Datei öffnen"), given: ({ target }) => fileName(target) },
  script: { usual: msg("Skript ausführen"), given: ({ target }) => bareName(target) },
  audiodevice: { usual: msg("Audiogerät wechseln"), given: ({ value }) => (typeof value === "string" ? value : undefined) },
  ha: { usual: msg("Home Assistant schalten"), given: ({ target }, homes) => homes?.get(target) },
};
/** The editor gave this name. A name the person typed stays. Where that cannot be told, because nobody knows what the device is
 * called now, it goes: the switch promises that no device is in the copy. */
const givenName = (label: string | undefined, target: string, name: string | undefined) => name === undefined || [name, target].some((one) => one.slice(0, longestName) === label);
/** Asked before the targets are emptied. */
function clearName(shortcut: Shortcut, homes?: Homes): void {
  // Several steps are called by the first one that does something.
  const first = shortcut.steps?.find(({ type }) => type !== "wait") ?? shortcut.steps?.[0] ?? shortcut;
  if (!Object.hasOwn(namedByPc, first.type) || typeof first.target !== "string" || !first.target) return;
  const { usual, given } = namedByPc[first.type]!;
  if (givenName(shortcut.label, first.target, given(first as ShortcutStep, homes))) shortcut.label = t(usual);
}
/** The same for a part of a built widget that shows or switches a device in Home Assistant (editor/custom/things.ts). */
function clearHomeName(block: Block, homes?: Homes): void {
  const does = block.action?.kind === "ha" ? block.action.entity : "", target = does || (block.source?.kind === "ha" ? block.source.entity : "");
  if (block.label && target && givenName(block.label, target, homes?.get(target))) block.label = does ? t(namedByPc.ha!.usual) : t("Home Assistant");
}
/** A part of a built widget is called like the shortcut it starts (editor/custom/ownEntry.ts), so it follows a name that went.
 * `was` and `now`: the same shortcuts before and after, in the same order. */
export function followNames(custom: CustomWidget | undefined, was: readonly Shortcut[], now: readonly Shortcut[]): void {
  for (const block of custom?.blocks ?? [])
    for (const action of [block.action, block.longAction]) {
      const at = action?.kind === "shortcut" ? was.findIndex(({ id }) => id === action.id) : -1;
      if (at >= 0 && block.label && block.label === was[at]!.label.slice(0, longestName)) block.label = now[at]!.label;
    }
}

/** What the buttons of an own widget do, for its file (editor/widgetFile.ts): the same rules as in a profile without personal content.
 * `emptied`: something of it belongs to this PC or to its person, and is missing now. */
export function shareableShortcuts(shortcuts: readonly Shortcut[], homes?: Homes): { shortcuts: Shortcut[]; emptied: boolean } {
  const targets = (one: Shortcut) => (one.steps ?? [one]).map(({ target }) => !!target);
  const shared = structuredClone(shortcuts) as Shortcut[];
  for (const one of shared) { clearName(one, homes); clearTarget(one, true); one.steps?.forEach((step) => clearTarget(step, false)); delete one.group; delete one.own; }
  return { shortcuts: shared, emptied: shared.some((one, i) => { const now = targets(one); return targets(shortcuts[i]!).some((had, at) => had && !now[at]); }) };
}

/** An audio device in a profile for sharing: only which one it was, output or microphone. The profile keeps its parts, so
 * applying it elsewhere says what was not found, and its refresh button fills in the devices of that PC. */
const sharedDevice = (flow: "Render" | "Capture"): AudioDeviceRef => ({ id: "shared", name: flow === "Render" ? t("Ausgabegerät") : t("Mikrofon") });

/** An action of a built widget or a long press, for sharing: a web link keeps only scheme, host and path (the same rule
 * as the widget export, widgetShare.ts), a Home Assistant entity is emptied (the button stays). Where it came from stays
 * behind: whoever takes the file over marks it anew. Undefined drops an address that cannot be read as http(s) and an action of an unknown kind. */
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
function clearCustom(custom: CustomWidget | undefined, homes?: Homes): void {
  if (!custom) return;
  only(custom, customKeys);
  for (const block of custom.blocks) {
    only(block, blockKeys);
    clearHomeName(block, homes);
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
 * program paths, arguments and addresses of shortcuts with the names buttons got from a folder, a file, a script or a device, the programs a shortcut card follows with their buttons and the ones a mixer always or
 * never shows, notes, checklists, picture folders (picture frame and the
 * background of Standby), news feed addresses (they can contain access
 * parameters), GitHub repositories, Steam and Discord favourites, the audio devices of audio profiles (their Windows name
 * and id; name, view, volumes and apps of a profile stay), the battery devices and the screens (for screenshots) chosen for a widget, Home Assistant
 * entities (also in built widgets, their templates and long-press actions, whose web links keep only scheme, host and
 * path), the game library settings and an own background picture or video (its file is not part of the export anyway), also in own themes and in the look from
 * before the Christmas theme.
 */
export function shareableProfile(profile: Profile, homes?: Homes): Profile {
  const p = structuredClone(profile);
  const s = p.settings;
  s.displayId = "";
  s.fullscreen = false;
  delete s.hotkeys;
  s.gameProcesses = [];
  s.weather = { enabled: false, name: msg("Mein Standort"), latitude: 0, longitude: 0, unit: s.weather.unit };
  delete s.onboarding;
  delete s.updateMode;
  keepPerson(s);
  if (s.pages) only(s.pages, Object.keys(pageFields));
  delete s.discordFavorites;
  delete s.discordTextFavorites;
  delete s.games;
  delete s.backgroundMedia;
  delete s.beforeSeason?.look?.backgroundMedia;
  for (const theme of s.themes ?? []) delete theme.values.backgroundMedia;
  delete s.standby?.photoSource;
  delete s.musicAppsHidden;
  if (s.pingTarget && !offeredPingTargets.includes(s.pingTarget)) delete s.pingTarget;
  for (const shortcut of p.shortcuts) {
    clearName(shortcut, homes);
    clearTarget(shortcut, true);
    shortcut.steps?.forEach((step) => clearTarget(step, false));
  }
  for (const audio of s.audioProfiles ?? []) {
    if (audio.output) audio.output = sharedDevice("Render");
    if (audio.input) audio.input = sharedDevice("Capture");
    for (const device of audio.devices ?? []) Object.assign(device, sharedDevice(device.flow));
  }
  // Device layouts (phone, tablet) travel along; the widgets on their pages, shown or not, are cleaned like the panel's.
  for (const page of storedPages(p))
    for (const w of page.widgets) {
      const c = w.config;
      delete c.notes; delete c.lists; delete c.photoSource; delete c.newsFeeds; delete c.githubRepos;
      delete c.friendFavorites; delete c.haEntities; delete c.monitorId; delete c.pinnedSession; delete c.batteryDevices; delete c.programs; delete c.programsOff;
      delete c.mixerPinned; delete c.mixerHidden; delete c.musicAppsHidden;
      // A screen chosen for screenshots is one of this PC: elsewhere the card begins with the main one.
      if (c.captureKeys) c.captureKeys = [...new Set(c.captureKeys.map((key) => key.startsWith("screen:") && isCaptureKey(key) ? "screen:main" : key))];
      followNames(c.custom, profile.shortcuts, p.shortcuts);
      clearCustom(c.custom, homes);
      const long = shareableAction(c.longPress);
      if (long) c.longPress = long; else delete c.longPress;
    }
  for (const template of s.widgetTemplates ?? []) { followNames(template.custom, profile.shortcuts, p.shortcuts); clearCustom(template.custom, homes); }
  // The buttons of a program stay behind with it: nothing in this copy names them.
  const named = namedShortcuts(p);
  p.shortcuts = p.shortcuts.filter(({ id, own }) => !own || named.has(id));
  return p;
}
