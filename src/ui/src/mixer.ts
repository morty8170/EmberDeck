// The rule of the mixer: which programs it shows, who sits where, and one level for a program with several sessions. Pure: no
// React, no clock. What was heard, says the host (AudioHeard), with every session.
//
// - A program exists once, however many outputs or sessions it has; its parts (a launcher's window, Windows' web view inside
//   an app) belong to it.
// - "Nur Wichtiges" (default) shows the running game, what is heard or was heard in the last five minutes, and what the person
//   pinned. Being a well-known program is no reason. "Alle Apps" shows every program with a session.
// - The row has no gaps: the output, then the programs directly beside each other, then whatever is free, the microphone last.
//   Who stays keeps the order, a new one comes after the last one. Only when places are short a more important one takes the
//   place of the least important one: what you hear wins, also before a silent pin.
import type { AudioDevice, AudioSession, Widget, WidgetConfig } from "./types";

export type MixerMode = "smart" | "all";
export interface MixerChoice { mode?: MixerMode; pinned?: string[]; hidden?: string[] }
/** The choice a mixer card holds; without a card "Nur Wichtiges". */
export const choiceOf = (config: Pick<WidgetConfig, "mixerMode" | "mixerPinned" | "mixerHidden"> = {}): MixerChoice => ({ mode: config.mixerMode, pinned: config.mixerPinned, hidden: config.mixerHidden });

/** What a saved list may hold; a longer one would cost the whole card when the profile is loaded (validMixerList). */
const NAMES = 60, LETTERS = 80;
/** Same key for every session of an app, also for the names in saved lists. */
export const appKey = (name: string) => name.trim().toLowerCase().slice(0, LETTERS);
export const validMixerList = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= NAMES && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= LETTERS));

/** Windows' web view is a part of many programs: its name says nothing about one of them. */
const shared = (key: string) => key === "msedgewebview2";
/** Background tools by name; the host marks Windows' own programs. The three words that also sit in names of real programs
 * count only in their real forms. */
export const helper = /rgb|wallpaper|lively|nvcontainer|nvidia|radeon|amdrs|steelseries|sonar(?!r)|razer|synapse|icue|corsair|^logi(?=$|[ ._-]|options|overlay|tech|capture|bolt|tune)|ghub|armoury|(?:^|asus)aura(?=$|[ ._-]|sync|service|wallpaper)|nahimic|realtek|dolby|sonic ?studio|audiodg|explorer|shellexperiencehost|searchhost|widgets|gamebar|xboxpcapp/i;

/** One entry of the mixer. `names`: the keys that reach it in a saved list, `save`: the name a new choice is saved under. */
export interface Program {
  key: string; names: string[]; save: string; title: string; icon?: string | null; sessions: AudioSession[];
  heard?: "now" | "recent"; mic: boolean; mute: boolean; game: boolean; helper: boolean; system: boolean;
}

/** Every program with a session, in Windows' order. `levels`: the host reads levels. Without them a running stream stands for
 * "heard" as well (what was heard before still counts); never decided by "nobody is heard", which is what a quiet evening
 * looks like. */
export function programs(sessions: readonly AudioSession[], levels = true): Program[] {
  const found = new Map<string, Program>();
  for (const s of sessions) {
    const save = (s.owner ?? s.name).trim().slice(0, LETTERS), key = s.system ? "system" : appKey(save), own = appKey(s.name), heard = !levels && s.playing ? "now" : s.heard;
    let p = found.get(key);
    if (!p) found.set(key, p = { key, names: [appKey(save)], save, title: s.title || save, icon: s.icon, sessions: [], mic: false, mute: false, game: false, helper: helper.test(save), system: !!s.system });
    p.sessions.push(s);
    if (!p.names.includes(own) && !(s.owner && shared(own))) p.names.push(own);
    p.icon ??= s.icon;
    p.game ||= !!s.game; p.helper ||= !!s.helper; p.mic ||= !!s.mic;
    if (heard === "now" || !p.heard) p.heard = heard ?? p.heard;
  }
  for (const p of found.values()) p.mute = level(p.sessions).mute;
  return [...found.values()];
}

const placeIn = (list: string[] | undefined, p: Program) => (list ?? []).findIndex((name) => p.names.includes(appKey(name)));
export type ProgramState = "kept" | "hidden" | "automatic";
export const stateOf = (p: Program, choice: MixerChoice): ProgramState => placeIn(choice.pinned, p) >= 0 ? "kept" : placeIn(choice.hidden, p) >= 0 ? "hidden" : "automatic";
export function isShown(p: Program, choice: MixerChoice): boolean {
  const state = stateOf(p, choice);
  if (state !== "automatic") return state === "kept" && p.sessions.length > 0;
  return p.sessions.length > 0 && (choice.mode === "all" || (!p.system && (p.game || (!p.helper && !!p.heard))));
}

export type Why = "kept" | "hidden" | "muted" | "game" | "call" | "now" | "recent" | "silent";
/** Why it is there or not, the first that fits. */
export function why(p: Program, choice: MixerChoice): Why {
  const state = stateOf(p, choice);
  return state !== "automatic" ? state : p.mute ? "muted" : p.game ? "game" : p.mic && !p.helper ? "call" : p.heard ?? "silent";
}

/** The order of a card that has none yet: pinned ones as the person chose them, the game, A to Z, the system sounds. */
export function inOrder(list: readonly Program[], choice: MixerChoice): Program[] {
  const group = (p: Program) => { const kept = placeIn(choice.pinned, p); return kept >= 0 ? kept : p.game ? NAMES : p.system ? NAMES + 2 : NAMES + 1; };
  return [...list].sort((a, b) => group(a) - group(b) || a.title.localeCompare(b.title, undefined, { sensitivity: "base" }) || (a.key < b.key ? -1 : 1));
}
/** The programs a mixer with this choice shows, in the order they would have at first. */
export const mixer = (sessions: readonly AudioSession[], choice: MixerChoice = {}, levels = true): Program[] => inOrder(programs(sessions, levels).filter((p) => isShown(p, choice)), choice);

/** Who gets a place when there are too few; lower is more important. */
export function rank(p: Program, choice: MixerChoice): number {
  const kept = stateOf(p, choice) === "kept";
  if (p.heard === "now" && !p.mute) return kept ? 0 : p.game ? 1 : p.mic ? 2 : 3;
  return p.game ? 4 : p.heard ? 5 : kept ? 6 : 7;
}
/** Programs by key, from left to right. */
export type Seats = string[];
/** Who stays keeps the order and the row closes where one left; a new one comes after the last one, and only a strictly more
 * important one takes an occupied seat: the one of the least important. */
export function seat(before: Seats, apps: readonly Program[], choice: MixerChoice, room: number): Seats {
  const of = new Map(apps.map((p) => [p.key, p])), seats = before.filter((key) => of.has(key)).slice(0, room);
  const waiting = apps.filter((p) => !seats.includes(p.key)).map((p, i) => ({ p, i, r: rank(p, choice) })).sort((a, b) => a.r - b.r || a.i - b.i);
  // A card with nobody on it: the most important ones, seated in the first order.
  if (!seats.length) {
    const best = new Set(waiting.slice(0, room).map(({ p }) => p));
    return apps.filter((p) => best.has(p)).map((p) => p.key);
  }
  const rankAt = (i: number) => rank(of.get(seats[i])!, choice);
  for (const { p, r } of waiting) {
    if (seats.length < room) { seats.push(p.key); continue; }
    let least = 0;
    for (let i = 1; i < seats.length; i++) if (rankAt(i) >= rankAt(least)) least = i;
    if (r < rankAt(least)) seats[least] = p.key;
  }
  return seats;
}
/** Who gets a place first when a card has to say how many fit (a phone's or tablet's): the ones `seat` would keep. */
export function byImportance(apps: readonly Program[], choice: MixerChoice, before: Seats): Program[] {
  const at = (p: Program) => { const i = before.indexOf(p.key); return i < 0 ? before.length + apps.indexOf(p) : i; };
  return [...apps].sort((a, b) => rank(a, choice) - rank(b, choice) || at(a) - at(b));
}

/** From this many places on the microphone has the last one; the smallest card has the output and one program, so no place
 * ever changes between the two. */
const MIC_FROM = 3;
export interface CardPlaces { seats: Seats; mic: boolean; more: number; /** How many columns the row is divided into, all equally wide; what is not taken stays free before the microphone. */ slots: number }
/** What a card with `capacity` places shows. `titled`: "+N" stands in the title line and costs no place; without one a place is
 * kept for it. */
export function card(apps: readonly Program[], choice: MixerChoice, capacity: number, hasMic: boolean, titled = true, before: Seats = []): CardPlaces {
  const mic = hasMic && capacity - (titled ? 0 : 1) >= MIC_FROM, places = capacity - 1 - (mic ? 1 : 0), strip = !titled && apps.length > places, room = Math.max(0, strip ? places - 1 : places);
  const seats = seat(before, apps, choice, room), more = apps.length - seats.length;
  return { seats, mic, more, slots: Math.min(capacity, Math.max(5, 1 + seats.length + (mic ? 1 : 0) + (strip ? 1 : 0))) };
}
/** The channels of a phone's or tablet's card in the order they get a place: the first `n` are the ones a card with `n` shows. */
export const channelOrder = <T>(output: T, apps: readonly T[], mic: T | undefined): T[] => [output, ...apps.slice(0, MIC_FROM - 2), ...(mic === undefined ? [] : [mic]), ...apps.slice(MIC_FROM - 2)];

/** A tap in the list of programs. A choice always goes back to automatic, whatever the sound did meanwhile; only an automatic
 * program gets a new one. */
export function tap(p: Program, choice: MixerChoice): MixerChoice {
  const without = (list: string[] = []) => list.filter((name) => !p.names.includes(appKey(name)));
  const next = { mode: choice.mode, pinned: without(choice.pinned), hidden: without(choice.hidden) };
  if (stateOf(p, choice) === "automatic") {
    const list = isShown(p, choice) ? next.hidden : next.pinned;
    list.push(p.save);
    list.splice(0, list.length - NAMES);
  }
  return next;
}
/** The pinned and hidden programs without a session, by name. */
export function closedApps(open: readonly Program[], choice: MixerChoice): Program[] {
  const known = new Set(open.flatMap((p) => p.names)), closed = new Map<string, Program>();
  for (const name of [...(choice.pinned ?? []), ...(choice.hidden ?? [])]) {
    const key = appKey(name);
    if (!known.has(key) && !shared(key) && !closed.has(key)) closed.set(key, { key, names: [key], save: name, title: name.trim(), sessions: [], mic: false, mute: false, game: false, helper: false, system: false });
  }
  return inOrder([...closed.values()], {});
}

type Level = Pick<AudioSession, "volume" | "mute" | "playing" | "lead"> & Partial<Pick<AudioSession, "id" | "deviceId">>;
/** The one level of an entry and the session it is `from`: the one heard last (the host marks it), else the loudest running
 * one, else the one on the usual output, else the loudest. Muted: every running one is. */
export function level(sessions: readonly Level[], usual?: string): { volume: number; mute: boolean; from?: string } {
  const loudest = (list: readonly Level[]) => list.length ? list.reduce((a, b) => (b.volume > a.volume ? b : a)) : undefined;
  const running = sessions.filter((s) => s.playing), lead = sessions.find((s) => s.lead) ?? loudest(running) ?? loudest(sessions.filter((s) => s.deviceId === usual)) ?? loudest(sessions);
  return { volume: lead?.volume ?? 0, mute: running.length ? running.every((s) => s.mute) : !!lead?.mute, from: lead?.id };
}
/** New volumes in the proportions of `start`, when the level shown then was `shown`; from 0 all get the new one. */
export const spread = (start: readonly number[], shown: number, target: number): number[] =>
  start.map((volume) => Math.round(Math.min(1, Math.max(0, shown < .005 ? target : volume * target / shown)) * 100) / 100);

/** A program's name of one word, as Windows has it ("RocketLeague", "ts3client_win64"), with places to break: before a
 * capital or a number inside it and after "_". */
export const loose = (name: string) => (/\s/.test(name) ? name : name.replace(/\p{Ll}(?=[\p{Lu}\d])|_(?=.)/gu, "$&\u200b"));
/** A device's name with the places where Windows' long German words may go on in the next line ("Laut-sprecher"). For the eye only. */
export const softName = (name: string) => name.replace(/(Laut)(?=sprecher)|(Kopf)(?=hörer)|(Mikro)(?=fon)/g, "$&\u00ad");
/** A Windows endpoint name such as "Lautsprecher (Demo Headset)" as its name and its device; the brackets at the end may
 * hold brackets themselves ("Digital Output (2- Demo(R) Audio)"). Without such brackets the whole name, no device. */
export function deviceNameParts(name: string): { main: string; detail: string | null } {
  const text = name.trim();
  if (!text.endsWith(")")) return { main: text, detail: null };
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ")") depth++;
    else if (text[i] === "(" && --depth === 0) {
      const main = text.slice(0, i).trim(), detail = text.slice(i + 1, -1).trim();
      return main && detail ? { main, detail } : { main: text, detail: null };
    }
  }
  return { main: text, detail: null };
}
const outputs = (devices: readonly AudioDevice[]) => devices.filter((d) => d.flow === "Render");
/** An output in a word or two: its device, or where several outputs belong to the same one (a headset program's), what is its
 * own: "Chat". */
export function outputName(device: AudioDevice, devices: readonly AudioDevice[]): string {
  const own = deviceNameParts(device.name), same = outputs(devices).map((d) => deviceNameParts(d.name)).filter((d) => own.detail && d.detail === own.detail).map((d) => d.main.split(/\s+/));
  if (same.length < 2) return own.detail ?? own.main;
  const words = own.main.split(/\s+/);
  let start = 0;
  while (start < words.length - 1 && same.every((other) => other[start] === words[start])) start++;
  return words.slice(start).join(" ");
}
/** What the fader "Ausgabe" really moves: `only` that output while calls go to another one, else the device's name where there
 * are several. */
export function outputLine(devices: readonly AudioDevice[]): { name: string; only: boolean } | null {
  const all = outputs(devices), out = all.find((d) => d.active);
  if (!out || all.length < 2) return null;
  const calls = all.find((d) => d.communications);
  return { name: outputName(out, devices), only: !!calls && calls !== out };
}
/** The outputs a program plays on right now; none when it is only the usual one. */
export function outputsOf(p: Program, devices: readonly AudioDevice[]): string[] {
  const on = outputs(devices).filter((d) => p.sessions.some((s) => s.playing && s.deviceId === d.id));
  return on.some((d) => !d.active) ? on.map((d) => outputName(d, devices)) : [];
}

/** The microphones "Mikro stumm" covers: the default one and, when Windows uses another for calls (communications
 *  role: Discord, Teams), that one too. Muted only when every one of them is muted; never "muted" while one is open. */
export function microphones(devices: AudioDevice[] = []): { devices: AudioDevice[]; muted: boolean } {
  const capture = devices.filter((d) => d.flow === "Capture");
  const found = [capture.find((d) => d.active), capture.find((d) => d.communications)];
  const mics = found.filter((d, i): d is AudioDevice => !!d && found.indexOf(d) === i);
  return { devices: mics, muted: mics.length > 0 && mics.every((d) => d.mute) };
}

/** The audio.set arguments that bring every one of these microphones to `mute`. */
export const micMuteCalls = (mics: AudioDevice[], mute: boolean) => mics.filter((d) => d.mute !== mute).map((d) => ({ deviceId: d.id, mute }));

/** How wide an upright channel is at least where several share a card, on the PC as on a device (px): more than a finger, and the usual
 * names fit in two lines. */
export const COLUMN_LEAST = 58;
/** And at most (px), however few there are: what is left stays free before the microphone. Larger text (`text`: the person's font
 * size) gets as much more. */
export const columnMost = (text = 1): number => Math.round(100 * Math.max(1, text));
/** How many strips a card has room for, at least the output and one program. Only the width counts, so a taller card never
 * shows fewer channels. A strip needs more than COLUMN_LEAST only with larger text (the names have a little room to spare) and where
 * the row is too low for a name in two lines (`low`). */
export function mixerStripCapacity(width: number, gap: number, text = 1, low = false): number {
  const minimum = (low ? 62 : COLUMN_LEAST) * Math.max(1, .4 + .6 * text);
  return Math.max(2, Math.floor((width + gap) / (minimum + gap)));
}

/** − and + of a volume: to the next multiple of 5 % below or above (47 % → 45 % or 50 %), within 0-100 % (`most`: 1). */
export function volumeStep(value: number, direction: -1 | 1, most = 1): number {
  const pct = Math.round(value * 100);
  const next = direction > 0 ? (Math.floor(pct / 5) + 1) * 5 : (Math.ceil(pct / 5) - 1) * 5;
  return Math.min(Math.round(most * 100), Math.max(0, next)) / 100;
}

/** Whose app choice a mixer without a card of its own uses: the mixer widget it was opened from, else one on the current page,
 * else any. */
export function mixerSelection(all: readonly Widget[], page: readonly Widget[], from: string | null): Widget | undefined {
  return all.find((w) => w.kind === "mixer" && w.id === from) ?? page.find((w) => w.kind === "mixer") ?? all.find((w) => w.kind === "mixer");
}
