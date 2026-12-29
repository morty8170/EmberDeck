// Audio profiles (pure logic, no React): saved sets of output device, microphone, device volumes and app volumes,
// stored in settings.audioProfiles. The host applies them ("audio.profile", AudioProfile.cs) in a fixed order and
// reports devices it did not find, apps without sound and steps Windows refused. A profile can belong to one view:
// switching to that view applies it.
import { msg } from "./i18n";
import { appKey } from "./mixer";
import { modes, type AudioDevice, type AudioSession, type Mode } from "./types";

export type AudioDeviceRef = { id: string; name: string };
export type AudioDeviceLevel = AudioDeviceRef & { flow: "Render" | "Capture"; volume?: number; mute?: boolean };
export type AudioAppLevel = { name: string; volume?: number; mute?: boolean };
export interface AudioProfile {
  id: string;
  name: string;
  /** Becomes the Windows default output (all roles). */
  output?: AudioDeviceRef;
  /** Becomes the Windows default microphone (all roles, including calls). */
  input?: AudioDeviceRef;
  devices?: AudioDeviceLevel[];
  /** By process name; every audio session of the app (Discord, browsers have several). */
  apps?: AudioAppLevel[];
  /** Applied when the dashboard switches to this view. At most one profile per view. */
  mode?: Mode;
}
/** Same limits as the host (AudioProfile.Validate). */
export const audioProfileLimits = { profiles: 12, name: 60, devices: 16, apps: 32 } as const;
export type CaptureParts = { output: boolean; input: boolean; volumes: boolean; apps: boolean };
export type AudioProfileResult = { applied: number; missing: string[]; idle: string[]; failed: string[] };

/** The programs a profile saves although they are silent right now: voice chat, music players, browsers, recording. */
export const usualApps = /^(discord(ptb|canary)?|teamspeak|ts3client_win(32|64)|mumble|zoom|ms-teams|teams|slack|skype|telegram|whatsapp|signal|spotify|applemusic|music\.ui|deezer|tidal|vlc|foobar2000|musicbee|aimp|itunes|amazon ?music|youtube ?music|qobuz|winamp|mpc-hc(64)?|potplayer(mini)?64|chrome|msedge|firefox|opera|opera_gx|brave|vivaldi|arc|obs(64)?|steam)$/i;
/** Background tools: never saved, even while they play. */
const tools = /rgb|wallpaper|lively|nvcontainer|nvidia|radeon|amdrs|steelseries|sonar|razer|synapse|icue|corsair|logi|ghub|armoury|aura|nahimic|realtek|dolby|sonic ?studio|systemklänge|system sounds|audiodg|explorer|shellexperiencehost|searchhost|widgets|gamebar|xboxpcapp/i;
/** EmberDeck's own sounds, in the web view of this or another copy. */
const ownSound = (s: AudioSession) => s.owner !== undefined && appKey(s.owner) === "emberdeck";
/** Every program a profile saves, with its sessions. Not the mixer's rule (mixer.ts), which goes by what is
 * heard at the moment: a profile is meant for later. */
function savedApps(all: readonly AudioSession[]): AudioSession[][] {
  const sessions = all.filter((s) => !ownSound(s)), playing = new Set(sessions.filter((s) => s.playing).map((s) => appKey(s.name))), groups = new Map<string, AudioSession[]>();
  for (const s of sessions) {
    const key = appKey(s.name);
    if (usualApps.test(key) || (playing.has(key) && !tools.test(key))) groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  // One value per program: of the output Windows names first.
  return [...groups.values()].map((group) => group.filter((s) => s.deviceId === group[0].deviceId));
}

const level = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
const ref = (d: AudioDevice): AudioDeviceRef => ({ id: d.id, name: d.name });

/** A profile from the current audio state: the parts chosen, device volumes of the default output and microphone,
 * and the apps people adjust (no RGB tools or driver helpers). */
export function captureAudioProfile(audio: { devices: AudioDevice[]; sessions: AudioSession[] } | undefined, name: string, parts: CaptureParts, id: string): AudioProfile {
  const devices = audio?.devices ?? [];
  const output = devices.find((d) => d.flow === "Render" && d.active);
  const input = devices.find((d) => d.flow === "Capture" && d.active);
  const profile: AudioProfile = { id, name: name.trim().slice(0, audioProfileLimits.name) };
  if (parts.output && output) profile.output = ref(output);
  if (parts.input && input) profile.input = ref(input);
  if (parts.volumes) {
    const levels = [output, input].filter((d): d is AudioDevice => !!d).map((d) => ({ ...ref(d), flow: d.flow, volume: level(d.volume), mute: d.mute }));
    if (levels.length) profile.devices = levels;
  }
  if (parts.apps) {
    const apps = savedApps((audio?.sessions ?? []).filter((s) => s.pid !== 0)).map((group): AudioAppLevel => ({ name: group[0].name, volume: level(Math.max(...group.map((s) => s.volume))), mute: group.every((s) => s.mute) }));
    if (apps.length) profile.apps = apps.slice(0, audioProfileLimits.apps);
  }
  return profile;
}

/** True when the profile changes anything at all (a profile without parts is not saved). */
export const audioProfileHasParts = (p: AudioProfile) => !!(p.output || p.input || p.devices?.length || p.apps?.length);

const text = (v: unknown, max: number) => typeof v === "string" && v.length > 0 && v.length <= max;
const optionalLevel = (v: unknown) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1);
const optionalFlag = (v: unknown) => v === undefined || typeof v === "boolean";
const validRef = (v: unknown) => !!v && typeof v === "object" && text((v as AudioDeviceRef).id, 300) && text((v as AudioDeviceRef).name, 200);
export function validAudioProfile(v: unknown): v is AudioProfile {
  const p = v as AudioProfile;
  return !!p && typeof p === "object" && text(p.id, 64) && text(p.name, audioProfileLimits.name)
    && (p.output === undefined || validRef(p.output)) && (p.input === undefined || validRef(p.input))
    && (p.devices === undefined || (Array.isArray(p.devices) && p.devices.length <= audioProfileLimits.devices
      && p.devices.every((d) => validRef(d) && (d.flow === "Render" || d.flow === "Capture") && optionalLevel(d.volume) && optionalFlag(d.mute))))
    && (p.apps === undefined || (Array.isArray(p.apps) && p.apps.length <= audioProfileLimits.apps
      && p.apps.every((a) => !!a && typeof a === "object" && text(a.name, 100) && optionalLevel(a.volume) && optionalFlag(a.mute))))
    && (p.mode === undefined || (modes as readonly string[]).includes(p.mode));
}
/** For the profile check: valid profiles, unique ids, at most one per view. */
export function validAudioProfiles(v: unknown): boolean {
  if (v === undefined) return true;
  if (!Array.isArray(v) || v.length > audioProfileLimits.profiles || !v.every(validAudioProfile)) return false;
  const list = v as AudioProfile[];
  const withMode = list.filter((p) => p.mode).map((p) => p.mode);
  return new Set(list.map((p) => p.id)).size === list.length && new Set(withMode).size === withMode.length;
}
/** Repair: keeps the valid profiles (first of a repeated id), and a view only for the first profile that claims it. */
export function keepAudioProfiles(v: unknown): AudioProfile[] {
  const ids = new Set<string>(), views = new Set<string>();
  const kept: AudioProfile[] = [];
  for (const item of Array.isArray(v) ? v : []) {
    let ok = false;
    try { ok = validAudioProfile(item); } catch { ok = false; }
    if (!ok || ids.has(item.id) || kept.length >= audioProfileLimits.profiles) continue;
    ids.add(item.id);
    const profile: AudioProfile = { ...item };
    if (profile.mode && views.has(profile.mode)) delete profile.mode;
    if (profile.mode) views.add(profile.mode);
    kept.push(profile);
  }
  return kept;
}

/** What the host receives: the profile without its id and view. */
export function audioProfilePayload(p: AudioProfile) {
  return { name: p.name, ...(p.output ? { output: p.output } : {}), ...(p.input ? { input: p.input } : {}),
    ...(p.devices?.length ? { devices: p.devices } : {}), ...(p.apps?.length ? { apps: p.apps } : {}) };
}
/** The profile that belongs to a view, if any. */
export const audioProfileForMode = (list: AudioProfile[] | undefined, mode: Mode) => list?.find((p) => p.mode === mode);
/** Gives a view to one profile and takes it from any other (one profile per view); undefined removes it. */
export function assignMode(list: AudioProfile[], id: string, mode: Mode | undefined): AudioProfile[] {
  return list.map((p) => {
    if (p.id === id) { const next = { ...p }; if (mode) next.mode = mode; else delete next.mode; return next; }
    if (mode && p.mode === mode) { const next = { ...p }; delete next.mode; return next; }
    return p;
  });
}
/** The message after applying, as text keys with placeholders (translated where shown). */
export function audioProfileMessage(name: string, result: AudioProfileResult | null | undefined): { text: string; vars: Record<string, string> }[] {
  const out: { text: string; vars: Record<string, string> }[] = [{ text: msg("Audioprofil „{name}“ angewendet."), vars: { name } }];
  if (!result) return out;
  if (result.missing.length) out.push({ text: msg("Nicht gefunden: {list}."), vars: { list: [...new Set(result.missing)].join(", ") } });
  if (result.idle.length) out.push({ text: msg("Ohne Ton übersprungen: {list}."), vars: { list: result.idle.join(", ") } });
  if (result.failed.length) out.push({ text: msg("Windows hat abgelehnt: {list}."), vars: { list: result.failed.join(", ") } });
  return out;
}
