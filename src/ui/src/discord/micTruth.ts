// Whether the person can be heard, the one truth for every large microphone key: Discord's own (the Discord page, window and
// cards) and the one of Windows "für alle Programme" (the Gaming page). Nobody may believe to be heard who is not, or the other
// way round, so it looks at everything that can silence them: the microphone in Windows, and in Discord its own switch, its
// sound (Discord mutes who hears nothing) and the server. A key says "Stumm" with the place that mutes, and a tap lifts exactly
// that (`lift`). What this device cannot know (without the data area "Medien") it does not claim.
//
//   const truth = micTruth(snapshot);   // { heard, by: "windows" | "discord" | "both" | null, … }
//
// micView is what the key of Discord says about it. Pure: no page, tested in micTruth.test.ts.
import { msg } from "../i18n";
import { microphones } from "../mixer";
import type { AudioDevice, DiscordState, Snapshot } from "../types";
import "../locales/en-discord37";

/** The microphones Windows gives to programs. "partly": the usual one and the one for calls differ, one of them is muted.
 * "none": there is no microphone. "unknown": the PC has not said (yet, or not to this device). */
export type WindowsMic = "open" | "muted" | "partly" | "none" | "unknown";
/** What a tap does: Discord's switches turned over (`mute`, `sound`), the microphones of Windows (windowsMics) brought to
 * `windows` (true: muted; `usual`: whatever Discord uses). None of them: nothing helps here. */
export interface MicTurn { mute?: true; sound?: true; windows?: boolean; usual?: true }
export interface MicTruth {
  /** Others can hear the person, as far as the PC has said. */
  heard: boolean;
  /** Where they are muted. null: nowhere – or there is no microphone at all (`windows` is "none", `heard` false). */
  by: "windows" | "discord" | "both" | null;
  windows: WindowsMic;
  /** What in Discord mutes them: its switch, its sound that is off, or the server, which only the server undoes. */
  discord: "mute" | "sound" | "server" | null;
  /** What lifts exactly that; empty where nothing here can. */
  lift: MicTurn;
}

/** The microphone chosen in Discord. A device gets it as the handle of the same one in `audio` (RemoteProjection.cs), the panel
 * Discord's own id, with the names of all where Windows has another. */
interface ChosenInput { device_id?: string; available_devices?: { id: string; name: string }[] }
/** "usual": Discord takes one of the two Windows gives to programs (mixer.ts microphones), or nothing is asked about Discord.
 * undefined: nobody knows which one it uses. */
const chosenIn = (mics: readonly AudioDevice[], audio: DiscordState["audio"]): AudioDevice | "usual" | undefined => {
  const { device_id: id, available_devices: all } = (audio?.input ?? {}) as ChosenInput;
  if (!audio || id === "default" || id === "communications") return "usual";
  const name = all?.find((one) => one.id === id)?.name;
  return mics.find((one) => one.id === id || one.name === name);
};
const capture = (devices: readonly AudioDevice[]) => devices.filter((one) => one.flow === "Capture"), usual = (devices: readonly AudioDevice[]) => microphones([...devices]).devices;
/** Whether Windows lets the person be heard. `devices`: missing while the PC has not said. `audio`: in Discord – the microphone
 * chosen there decides. Where that is not known only what is true of every microphone is said. */
export function windowsMic(devices: readonly AudioDevice[] | undefined, audio?: DiscordState["audio"]): WindowsMic {
  if (!devices) return "unknown";
  const all = capture(devices), chosen = chosenIn(all, audio), mics = chosen === "usual" ? usual(devices) : chosen ? [chosen] : all, off = mics.filter((one) => one.mute).length;
  return !mics.length ? "none" : off === mics.length ? "muted" : !off ? "open" : chosen ? "partly" : "unknown";
}
/** The microphones a tap switches in Windows: to let the person speak only the one Discord uses, where that is known; to mute them
 * "für alle Programme" the usual ones as well. */
export function windowsMics(devices: readonly AudioDevice[] = [], audio: DiscordState["audio"], mute: boolean): AudioDevice[] {
  const chosen = chosenIn(capture(devices), audio), others = usual(devices);
  return !chosen || chosen === "usual" ? others : mute ? [...others.filter((one) => one !== chosen), chosen] : [chosen];
}

/** The person's own voice in the call: the server muted it, or they may only listen there. */
const silenced = ({ user, voice }: DiscordState) => {
  const own = voice?.voice_states?.find((one) => one.user.id === user?.id)?.voice_state;
  return !!(own?.mute || own?.deaf || own?.suppress);
};

/** `everywhere`: Discord's switches count outside a call, too (its own key: they hold for the next call). Else only in a call:
 * outside one nobody hears the person there, and other programs do not ask Discord. */
export function micTruth({ audio, discord }: Pick<Snapshot, "audio" | "discord">, { everywhere = false } = {}): MicTruth {
  const own = discord?.ready && (everywhere || discord.voice?.id) ? discord : undefined, windows = windowsMic(audio?.devices, own?.audio), off = windows === "muted";
  const inDiscord = !own ? null : silenced(own) ? "server" : own.audio?.deaf ? "sound" : own.audio?.mute ? "mute" : null;
  const by = off && inDiscord ? "both" : off ? "windows" : inDiscord ? "discord" : null;
  const lift: MicTurn = inDiscord === "server" ? {} : { ...(own?.audio?.mute ? { mute: true as const } : {}), ...(own?.audio?.deaf ? { sound: true as const } : {}), ...(off ? { windows: false, ...(own ? {} : { usual: true as const }) } : {}) };
  return { heard: !by && windows !== "none", by, windows, discord: inDiscord, lift };
}

/* ---------------- what Discord's key says ---------------- */

/** `title`, `short` (for a small key) and `note` are German (msg), shown through t(). */
export interface MicView { muted: boolean; title: string; short: string; note: string; turn: MicTurn }
const micro = msg("Mikro"), stumm = msg("Stumm"), on = msg("Mikro an");

/** The key of Discord: its own switch, or without Discord the microphone of Windows, for every program. */
export function micView(snapshot: Pick<Snapshot, "audio" | "discord">): MicView {
  const { discord } = snapshot, ready = !!discord?.ready && !!discord.audio;
  const { windows, by, discord: why, lift } = micTruth({ audio: snapshot.audio, discord: ready ? discord : undefined }, { everywhere: true });
  if (windows === "none") return { muted: true, title: msg("Kein Mikrofon"), short: micro, note: msg("Windows findet keines"), turn: {} };
  if (!ready) {
    if (windows === "unknown") return { muted: false, title: msg("Mikrofon"), short: micro, note: msg("Zustand nicht bekannt"), turn: {} };
    if (by) return { muted: true, title: msg("Mikrofon stumm"), short: stumm, note: msg("in Windows, für alle Programme"), turn: lift };
    return { muted: false, title: msg("Mikrofon an"), short: on, note: windows === "partly" ? msg("Ein Mikrofon ist in Windows stumm") : msg("in Windows, für alle Programme"), turn: { windows: true } };
  }
  if (by) return { muted: true, title: stumm, short: stumm, turn: lift, note: why === "server" ? msg("vom Server stummgeschaltet") : why === "sound" ? msg("weil der Ton aus ist · Tippen: beides an")
    : by === "both" ? msg("in Discord und Windows · Tippen: wieder sprechen") : by === "windows" ? msg("in Windows stumm · Tippen: einschalten") : msg("Tippen: wieder sprechen") };
  // Discord sends only while a key is held (the panel knows; a device gets no more than the switches).
  const held = (discord.audio as { mode?: { type?: string } }).mode?.type === "PUSH_TO_TALK";
  return { muted: false, title: windows === "unknown" ? msg("In Discord an") : on, short: on, turn: { mute: true },
    note: windows === "partly" ? msg("Ein Mikrofon ist in Windows stumm") : held ? msg("Push-to-Talk: zum Sprechen Taste halten") : discord.voice?.id || windows === "unknown" ? msg("Tippen schaltet stumm") : msg("gilt auch vor dem Beitreten") };
}
