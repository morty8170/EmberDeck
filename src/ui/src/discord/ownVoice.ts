// The person's own voice: Discord's microphone and sound and, where that is what mutes them, the microphone of Windows. Every
// place that shows or switches them – the large key, "Ton aus", the own face, a row in a sheet, the hotkey's card – is one
// switch: it flips at once, and what the PC says next confirms or corrects it. A flip remembers the state it was made from and
// is spent as soon as that changes, so opening or closing one of the places never resets it. One that nothing confirms ends by
// itself: Discord's own shortcut may have undone it, and then the PC has nothing new to say.
import { useContext, useEffect, useSyncExternalStore } from "react";
import { useDeckActions, useSnapshot, useSnapshotStore } from "../DeckContext";
import { t } from "../i18n";
import { micMuteCalls } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import type { AudioDevice, DiscordState } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { micView, windowsMics, type MicTurn } from "./micTruth";

/** Whether this device may switch the PC's Discord: the right "Discord bedienen" with "Bedienen" or more. */
export const mayControlDiscord = (link: LinkState | null) => link?.discordControl === true && (link.tier === "control" || link.tier === "launch");
/** Why this device may only look at Discord (the way to the right), or null: it may switch it. The panel always may. */
export function useDiscordRefusal(): string | null {
  const allowed = mayControlDiscord(useLinkState()), refusal = useContext(RefusalTextContext);
  return hostRole() === "panel" || allowed ? null : refusal?.("discord.action") ?? t("Für dieses Gerät nicht freigegeben.");
}

/* ---------------- the switches ---------------- */

type Switch = "mute" | "deaf" | "windows";
/** `basis`: the state it was made from, as the PC pushed it. `mics`: the microphones of Windows it is about. */
interface Flip { value: boolean; basis: string; mics?: string[] }
/** How long a flip waits for the PC to confirm it (ms). */
const FLIP_MS = 5000;
/** The microphones of Windows this key muted: they are opened again with it, others the person muted stay as they are. */
let hushed: string[] = [];
let flips: Readonly<Partial<Record<Switch, Flip>>> = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => flips;
function flip(which: Switch, next?: Flip) {
  if (!flips[which] && !next) return;
  flips = { ...flips, [which]: next };
  if (next) window.setTimeout(() => { if (flips[which] === next) flip(which); }, FLIP_MS);
  for (const listener of listeners) listener();
}
/** Tests only: no flip of one test reaches the next. */
export function forgetOwnVoiceForTests() { flips = {}; hushed = []; for (const listener of listeners) listener(); }

const capture = (devices: readonly AudioDevice[] | undefined) => devices?.filter((one) => one.flow === "Capture");
const basisOf = (devices: readonly AudioDevice[] | undefined) => (devices ?? []).map((one) => `${one.id}:${one.mute}:${one.active}:${!!one.communications}`).join("|");
/** Levels and volumes change many times a minute; the key only asks which microphones there are and whether they are muted. */
const sameMics = (a?: readonly AudioDevice[], b?: readonly AudioDevice[]) => a === b || (!!a && !!b && basisOf(capture(a)) === basisOf(capture(b)));

/** How long a tap that switches the sound on waits for Discord to say so (ms). */
const HEARD_MS = 1200;

/** What the large key shows and does (micTruth.ts), and Discord's sound. `refusal`: why this device may only look at Discord. */
export function useOwnVoice(discord: DiscordState | undefined) {
  const { run, toast } = useDeckActions(), store = useSnapshotStore(), refusal = useDiscordRefusal(), mayAudio = useMayControl(), audioHint = useControlHint();
  const pushed = useSnapshot((s) => s.audio?.devices, sameMics), now = useSyncExternalStore(subscribe, read, read), audio = discord?.audio;
  const basis: Record<Switch, string> = { mute: `${!!audio?.mute}`, deaf: `${!!audio?.deaf}`, windows: basisOf(capture(pushed)) };
  const { mute, deaf, windows } = basis;
  useEffect(() => { for (const [which, is] of Object.entries({ mute, deaf, windows }) as [Switch, string][]) if (now[which] && now[which].basis !== is) flip(which); }, [now, mute, deaf, windows]);
  const own = (which: Switch) => (now[which]?.basis === basis[which] ? now[which].value : undefined);
  const muted = own("mute") ?? !!audio?.mute, off = own("deaf") ?? !!audio?.deaf, still = own("windows");
  const devices = still === undefined ? pushed : pushed?.map((one) => (now.windows!.mics!.includes(one.id) ? { ...one, mute: still } : one));
  const view = micView({ audio: devices && { devices, sessions: [] }, discord: discord && { ...discord, audio: audio && { ...audio, mute: muted, deaf: off } } });

  const inDiscord = async (which: "mute" | "deaf", value: boolean) => {
    flip(which, { value, basis: basis[which] });
    if ((await run("discord.action", { action: which === "mute" ? "mute" : "deafen" })) === undefined) flip(which);
  };
  const inWindows = async (value: boolean, usual?: true) => {
    const wanted = windowsMics(pushed, usual ? undefined : audio, value), mics = value ? wanted : [...wanted, ...(pushed ?? []).filter((one) => hushed.includes(one.id) && !wanted.includes(one))];
    hushed = value ? mics.filter((one) => !one.mute).map(({ id }) => id) : [];
    flip("windows", { value, basis: basis.windows, mics: mics.map(({ id }) => id) });
    const done = await Promise.all(micMuteCalls(mics, value).map((args) => run("audio.set", args)));
    if (done.some((one) => one === undefined)) flip("windows");
  };
  /** Discord has said that its sound is on again (or does not say). */
  const heard = () => new Promise<void>((done) => {
    const deafened = () => !!store.get().discord?.audio?.deaf;
    if (!deafened()) { done(); return; }
    const end = () => { stop(); window.clearTimeout(timer); done(); }, stop = store.subscribe(() => { if (!deafened()) end(); }), timer = window.setTimeout(end, HEARD_MS);
  });
  /** Does what the key says, all of it or nothing: a tap that solves only half would leave the person unheard. */
  const turn = ({ mute: byMute, sound, windows: to, usual }: MicTurn) => {
    if ((byMute || sound) && refusal) { toast(refusal); return; }
    if (to !== undefined && !mayAudio) { toast(audioHint); return; }
    if (hostRole() === "preview") return;
    void (async () => {
      if (sound) await inDiscord("deaf", !off);
      if (!byMute) return;
      // Who hears nothing counts as muted in Discord as well. Only what is still muted when the sound is back is switched over,
      // or the tap that should let the person speak would mute them.
      if (sound) { await heard(); if (!store.get().discord?.audio?.mute) return; }
      await inDiscord("mute", !muted);
    })();
    if (to !== undefined) void inWindows(to, usual);
  };
  /** Whether this device may not do what a tap would. */
  const closed = (turn: MicTurn) => (!!(turn.mute || turn.sound) && !!refusal) || (turn.windows !== undefined && !mayAudio);
  return {
    view, refusal,
    /** The state it all stands for, with what was just switched here, and how to switch: for a key with other words (the Gaming page). */
    state: { audio: devices && { devices, sessions: [] }, discord: discord && { ...discord, audio: audio && { ...audio, mute: muted, deaf: off } } }, turn, closed,
    /** Discord's own switch alone (the own face, a small switch that says no more than that). */
    muted, tap: () => turn(view.turn),
    locked: closed(view.turn),
    off, turnSound: () => turn({ sound: true }),
  };
}
export type OwnVoice = ReturnType<typeof useOwnVoice>;
