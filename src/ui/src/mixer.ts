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

/** Whose app choice the large mixer uses: the mixer widget it was opened from, else one on the current page, else any. */
export function mixerSelection(all: Widget[], page: Widget[], from: string | null): Widget | undefined {
  return all.find((w) => w.kind === "mixer" && w.id === from) ?? page.find((w) => w.kind === "mixer") ?? all.find((w) => w.kind === "mixer");
}