// Which apps the mixer widget shows. Windows lists every program that ever opened an audio session, including RGB
// tools, wallpaper engines and driver helpers. "smart" (default) keeps the mixer to what people adjust: the running
// game, voice chat, music players, browsers and anything else that is playing right now, minus known background
// tools. Apps can be pinned or hidden from the widget itself (gear button); "all" shows every session.
import type { AudioDevice, AudioSession, Widget } from "./types";

export type MixerMode = "smart" | "all";
export interface MixerFilter { mode?: MixerMode; pinned?: string[]; hidden?: string[] }

/** Same key for every session of an app (Discord and browsers have several). */
export const appKey = (name: string) => name.trim().toLowerCase();

const relevant = /^(discord(ptb|canary)?|teamspeak|ts3client_win(32|64)|mumble|zoom|ms-teams|teams|slack|skype|telegram|whatsapp|signal|spotify|applemusic|music\.ui|deezer|tidal|vlc|foobar2000|musicbee|aimp|itunes|amazon ?music|youtube ?music|qobuz|winamp|mpc-hc(64)?|potplayer(mini)?64|chrome|msedge|firefox|opera|opera_gx|brave|vivaldi|arc|obs(64)?|steam)$/i;
const noise = /rgb|wallpaper|lively|nvcontainer|nvidia|radeon|amdrs|steelseries|sonar|razer|synapse|icue|corsair|logi|ghub|armoury|aura|nahimic|realtek|dolby|sonic ?studio|systemklänge|system sounds|audiodg|explorer|shellexperiencehost|searchhost|widgets|gamebar|xboxpcapp/i;

/** Sessions to show (in Windows' order) and how many apps were left out. `gameProcess`: process of the running game. */
export function mixerApps(sessions: AudioSession[], filter: MixerFilter = {}, gameProcess?: string): { shown: AudioSession[]; hidden: number } {
  const pinned = new Set((filter.pinned ?? []).map(appKey));
  const hiddenApps = new Set((filter.hidden ?? []).map(appKey));
  const playingApps = new Set(sessions.filter((s) => s.playing).map((s) => appKey(s.name)));
  const game = gameProcess ? appKey(gameProcess.replace(/\.exe$/i, "")) : null;
  const gameApps = new Set(game ? [game] : []);
  const show = (s: AudioSession) => {
    const key = appKey(s.name);
    if (pinned.has(key)) return true;
    if (hiddenApps.has(key)) return false;
    if (filter.mode === "all") return true;
    return gameApps.has(key) || relevant.test(key) || (playingApps.has(key) && !noise.test(key));
  };
  const shown = sessions.filter(show);
  return { shown, hidden: new Set(sessions.filter((s) => !show(s)).map((s) => appKey(s.name))).size };
}

/** One group per app and output device: some apps (Discord, browsers) have several sessions; an app routed to another
 *  output in the Windows app volume settings is its own group, so changes go to the device it plays on. */
export function appGroups<T extends Pick<AudioSession, "name" | "deviceId">>(sessions: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const session of sessions) {
    const key = `${appKey(session.name)}\n${session.deviceId}`;
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }
  return [...groups.values()];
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

/** All apps with a session, one entry per app, for the chooser on the widget. */
export function mixerAppNames(sessions: AudioSession[]): string[] {
  const names = new Map<string, string>();
  for (const s of sessions) if (!names.has(appKey(s.name))) names.set(appKey(s.name), s.name);
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}

export const validMixerList = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= 60 && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= 80));

/**
 * The strips a mixer card shows when not all fit into its `capacity` places ("+N" takes one place): leadingChannels.
 */
export function visibleMixerChannels<T extends { kind: "output" | "app" | "input" }>(channels: T[], capacity: number): T[] {
  return channels.length <= capacity ? channels : leadingChannels(channels, Math.max(1, capacity - 1));
}

/**
 * The channels that count when only `places` can show. The output always stays first (the most important fader); from
 * three places on the microphone stays last; apps fill the places in between. Without a microphone the last channel is an
 * app and never takes the output's place (until 0.26 a card with two places showed only the microphone).
 */
export function leadingChannels<T extends { kind: "output" | "app" | "input" }>(channels: T[], places: number): T[] {
  if (channels.length <= places) return channels;
  const output = channels.filter((c) => c.kind === "output").slice(0, 1);
  const input = channels.filter((c) => c.kind === "input").slice(0, 1);
  const apps = channels.filter((c) => c.kind === "app");
  const last = places - output.length >= 1 ? input : [];
  const room = Math.max(0, places - output.length - last.length);
  const shown = [...output, ...apps.slice(0, room), ...last];
  // A board without an output (Discord only): the first channels, so the card never stays empty.
  return shown.length ? shown : channels.slice(0, places);
}

/** How many strips a card has room for: the output and at least one other channel or +N. Only the width counts, so a taller
 * card never shows fewer channels. A strip gets by with 62 px, more only with larger text (`text`: the person's font size;
 * the names have a little room to spare). */
export function mixerStripCapacity(width: number, gap: number, text = 1): number {
  const minimum = 62 * Math.max(1, .4 + .6 * text);
  return Math.max(2, Math.floor((width + gap) / (minimum + gap)));
}

/** − and + on the volume tile: to the next multiple of 5 % below or above (47 % → 45 % or 50 %), within 0-100 %. */
export function volumeStep(value: number, direction: -1 | 1): number {
  const pct = Math.round(value * 100);
  const next = direction > 0 ? (Math.floor(pct / 5) + 1) * 5 : (Math.ceil(pct / 5) - 1) * 5;
  return Math.min(100, Math.max(0, next)) / 100;
}

/** Whose app choice the large mixer uses: the mixer widget it was opened from, else one on the current page, else any. */
export function mixerSelection(all: Widget[], page: Widget[], from: string | null): Widget | undefined {
  return all.find((w) => w.kind === "mixer" && w.id === from) ?? page.find((w) => w.kind === "mixer") ?? all.find((w) => w.kind === "mixer");
}