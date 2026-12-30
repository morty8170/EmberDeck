// What every mixer has in common (the PC's card and large mixer in Audio.tsx, the phone's and tablet's in MixerDirect.tsx):
// its channels from the live data, who sits where from one state to the next, and the peace while somebody touches it. The
// rule behind it is mixer.ts.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { t } from "../i18n";
import { choiceOf, inOrder, isShown, level, micMuteCalls, microphones, outputLine, programs, reopen, seat, seatClosed, spread, type MixerChoice, type Program as App, type Seats } from "../mixer";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import type { AudioDevice, Widget } from "../types";

/** `ended`: its last session is gone, and its fader does nothing. It "waits" a moment, because Windows closes a program's
 * sessions and opens new ones when its output changes (headphones that connect); then it is "over" and leaves. */
export interface Program extends App { ended?: "waits" | "over" }

/** The list of programs rests while a finger is on a fader and this long after; a program without a session waits as long. */
export const REST_MS = 3000;
/** One muted here stays through the pause between two videos: a browser closes its stream and opens the next one later. */
const MUTED_MS = 10_000;
/** Sessions one command may name (host). */
const SESSIONS = 64;

/** What stood there when the finger came down: every step of a drag is reckoned from it, so going to 0 and back loses
 * nothing. `from`: the session whose level was `shown`; with another one it is reckoned anew, so what the finger sets is
 * always what is shown afterwards. */
interface Start { from?: string; shown: number; volumes: Map<string, number> }
export interface Touch {
  /** Somebody touches the mixer or did a moment ago. */
  held: boolean;
  starts: Map<string, Start>;
  /** For the element around the faders. */
  on: { onPointerDownCapture: (event: { pointerId: number }) => void; onWheelCapture: () => void; onKeyDownCapture: (event: { key: string }) => void };
}
export function useTouch(): Touch {
  const [held, setHeld] = useState(false);
  const state = useRef({ timer: 0, fingers: new Set<number>(), starts: new Map<string, Start>() });
  const [on] = useState((): Touch["on"] => {
    const now = state.current;
    const hold = () => { window.clearTimeout(now.timer); setHeld(true); };
    const rest = () => { window.clearTimeout(now.timer); now.timer = window.setTimeout(() => { now.starts.clear(); setHeld(false); }, REST_MS); };
    const lift = (event: PointerEvent) => {
      now.fingers.delete(event.pointerId);
      if (now.fingers.size) return;
      window.removeEventListener("pointerup", lift, true);
      window.removeEventListener("pointercancel", lift, true);
      rest();
    };
    return {
      onPointerDownCapture: ({ pointerId }) => {
        now.fingers.add(pointerId);
        hold();
        window.addEventListener("pointerup", lift, true);
        window.addEventListener("pointercancel", lift, true);
      },
      onWheelCapture: () => { hold(); if (!now.fingers.size) rest(); },
      // Walking through with Tab touches nothing.
      onKeyDownCapture: ({ key }) => { if (key !== "Tab" && key !== "Escape") { hold(); if (!now.fingers.size) rest(); } },
    };
  });
  useLayoutEffect(() => { const now = state.current; return () => window.clearTimeout(now.timer); }, []);
  return { held, starts: state.current.starts, on };
}

/** A program's name as shown: the system sounds may break in the middle, a part of nobody we know is a "Web-App". */
export const programName = (p: Pick<Program, "title" | "system">) => p.system ? t("System\u00ADklänge") : p.title === "Web-App" ? t("Web-App") : p.title;
/** The same for a tooltip and a screen reader. */
export const spokenName = (p: Pick<Program, "title" | "system">) => programName(p).replaceAll("\u00ad", "");

export interface MixChannel {
  key: string; kind: "output" | "app" | "input";
  name: string; /** Its name for a screen reader. */ spoken: string; /** The tooltip. */ whole: string; /** The line under it. */ detail?: string; /** The slider's name. */ label: string;
  volume: number; mute: boolean; /** The session whose level it is. */ from?: string;
  deviceId?: string; program?: Program; starts?: Touch["starts"];
  /** The microphone Windows uses for calls when it is another one: "Stumm" covers it, the fader does not. */
  calls?: AudioDevice[];
}
export function outputChannel(output: AudioDevice, devices: readonly AudioDevice[]): MixChannel {
  const line = outputLine(devices), detail = line ? (line.only ? t("nur {name}", { name: line.name }) : line.name) : undefined;
  return { key: output.id, kind: "output", name: t("Ausgabe"), spoken: t("Ausgabe"), whole: [t("Ausgabe"), detail].filter(Boolean).join(", "), detail, label: detail ? `${t("Ausgabe")}, ${detail}` : t("Master-Lautstärke"),
    volume: output.volume, mute: output.mute, deviceId: output.id };
}
/** The microphones as one channel, as on the microphone tile (mixer.ts microphones): silent only when nobody can hear the person
 * any more, in calls neither. */
export function microphoneChannel({ devices: [mic, ...calls], muted }: ReturnType<typeof microphones>): MixChannel {
  return { key: mic.id, kind: "input", name: t("Mikro"), spoken: t("Mikro"), whole: t("Mikrofon"), label: t("Mikrofon-Lautstärke"), volume: mic.volume, mute: muted, deviceId: mic.id, calls };
}
/** The two channels before the PC has said anything about them: only their names count. */
export function waitingChannels(): [MixChannel, MixChannel] {
  const unknown = { id: "", name: "", flow: "Render", volume: 0, mute: false, active: true } as AudioDevice;
  return [outputChannel(unknown, []), microphoneChannel({ devices: [unknown], muted: false })];
}
export function programChannel(program: Program, touch: Touch, usual?: string, detail?: string): MixChannel {
  const spoken = spokenName(program);
  return { key: program.key, kind: "app", name: programName(program), spoken, whole: detail ? `${spoken}, ${detail}` : spoken, detail, label: t("{name} Lautstärke", { name: spoken }), ...level(program.sessions, usual), program, starts: touch.starts };
}

/** Calls `over` with the key of each of these programs once it was among them long enough. */
function useWaiting(list: readonly Program[], over: (key: string) => void) {
  const timers = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const now = timers.current;
    for (const [key, timer] of now) if (!list.some((p) => p.key === key)) { window.clearTimeout(timer); now.delete(key); }
    for (const { key, mute } of list) if (!now.has(key)) now.set(key, window.setTimeout(() => over(key), mute ? MUTED_MS : REST_MS));
  });
  useLayoutEffect(() => { const now = timers.current; return () => { for (const timer of now.values()) window.clearTimeout(timer); now.clear(); }; }, []);
}

/** The live data of a mixer with this choice: output, microphone and the programs it shows. While it is touched the programs
 * stay as they were, only their levels go on; one without a session waits a moment before it leaves. A new choice counts at
 * once. `told`: the PC has said something about its audio. */
export function useMixer(choice: MixerChoice) {
  const { audio, audioError } = useSnapshotOf("audio", "audioError"), touch = useTouch(), key = JSON.stringify(choice), [, refresh] = useReducer((n: number) => n + 1, 0);
  const devices = useMemo(() => audio?.devices ?? [], [audio]);
  const live = useMemo(() => programs(audio?.sessions ?? [], audio?.levels === true), [audio]), mics = useMemo(() => microphones(devices), [devices]);
  const last = useRef<{ key: string; apps: Program[] } | null>(null), same = last.current?.key === key, resting = touch.held && same;
  /** The ones from before, as they are now. */
  const before = same ? last.current!.apps.map((p): Program => live.find((now) => now.key === p.key) ?? { ...p, ended: p.ended ?? "waits" }) : [];
  const waiting = before.filter((p) => p.ended === "waits"), apps: Program[] = resting ? before : inOrder([...live.filter((p) => isShown(p, choice)), ...waiting], choice);
  useLayoutEffect(() => { last.current = { key, apps }; });
  useWaiting(waiting, (gone) => {
    if (last.current) last.current.apps = last.current.apps.map((p) => p.key === gone && p.ended ? { ...p, ended: "over" } : p);
    refresh();
  });
  return { devices, output: devices.find((d) => d.active && d.flow === "Render"), mic: mics.devices.length ? mics : undefined, audioError, told: !!audio || !!audioError, apps, touch, resting };
}

/** Who sat where on each card, for as long as the page lives: a card that is shown again begins with the same order. Nothing is
 * saved; the panel and a phone remember their own. */
const memory = new Map<string, Seats>();
export const seatsOf = (id: string): Seats => memory.get(id) ?? [];
export const forgetSeats = () => memory.clear();
/** The seats of a mixer from one state to the next. `from`: the card whose seats it begins with; `keep`: the mixer is that card,
 * so they are remembered for it. `key`: what may change them besides the programs (the places, the choice of all apps); a new
 * one, and a card that is shown again, close the gaps, but a size nobody saw (a card is measured more than once before its
 * first frame) counts for nothing; null: the card has no size yet, nobody sits. While the mixer rests nobody comes or goes. */
export function useSeats(from: string, key: string | null, resting: boolean, next: (before: Seats) => Seats, keep: boolean): Seats {
  const [first] = useState(() => reopen(seatsOf(from)));
  const last = useRef<{ key: string; seats: Seats } | null>(null);
  const seen = useRef(false);
  const same = last.current?.key === key, before = same || seen.current ? last.current?.seats ?? first : first;
  const seats = !same ? reopen(next(before)) : resting ? before : next(before);
  useLayoutEffect(() => { if (key === null) return; last.current = { key, seats }; if (keep) memory.set(from, seats); });
  useEffect(() => {
    if (key === null) return;
    const frame = requestAnimationFrame(() => { seen.current = true; });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return seats;
}

/** Every program of a mixer that has room for all (the PC's window, the sheet of a phone or tablet), in the order of the card it
 * belongs to; null is a place that became free (never with `closed`). Without a card it shows "Nur Wichtiges". `everything`: all
 * apps, also hidden ones, for as long as it is open. */
export function useWholeMixer(card: Widget | undefined, closed = false) {
  const [everything, setEverything] = useState(false), own = choiceOf(card?.config), choice: MixerChoice = everything ? { mode: "all", pinned: own.pinned } : own;
  const mixer = useMixer(choice), { apps, resting } = mixer;
  const seats = useSeats(card?.id ?? "", String(everything), resting, (before) => (closed ? seatClosed : seat)(before, apps, choice, Infinity), false);
  return { ...mixer, seated: seats.map((key) => apps.find((p) => p.key === key) ?? null), everything, toggle: () => setEverything((v) => !v) };
}

/** How many programs have no room on a card, for its title line (MixerHead.tsx), which Grid draws beside the card's content. */
const hidden = new Map<string, number>(), listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useMore = (id: string) => useSyncExternalStore(subscribe, () => hidden.get(id) ?? 0);
export function setMore(id: string, count: number) {
  if ((hidden.get(id) ?? 0) === count) return;
  if (count) hidden.set(id, count); else hidden.delete(id);
  for (const listener of listeners) listener();
}

/** Volume and mute of a channel. A program with several sessions gets one command for all of them, each in proportion to what
 * it had when the touch began. A device that may only look sends nothing and says where to allow it (deviceControl.ts). */
export function useChannel(channel: MixChannel) {
  const { run, toast } = useDeckActions(), mayControl = useMayControl(), hint = useControlHint();
  const refuse = () => toast(hint);
  const set = (change: { volume?: number; mute?: boolean }) => {
    if (!mayControl) { refuse(); return; }
    const { program, deviceId, starts, calls } = channel;
    if (!program) {
      if (deviceId) void run("audio.set", { deviceId, ...change });
      if (change.mute !== undefined) for (const call of micMuteCalls(calls ?? [], change.mute)) void run("audio.set", call);
      return;
    }
    if (program.ended) return;
    // Running ones first, should there ever be more than one command takes.
    const sessions = [...program.sessions].sort((a, b) => Number(!!b.playing) - Number(!!a.playing)).slice(0, SESSIONS);
    let volumes: number[] | undefined;
    if (change.volume !== undefined) {
      const known = starts?.get(channel.key), start = known && known.from === channel.from ? known : { from: channel.from, shown: channel.volume, volumes: new Map<string, number>() };
      starts?.set(channel.key, start);
      // One that opened during the drag has what the finger set by then: taken back to where the drag began.
      const since = channel.volume < .005 ? null : start.shown / channel.volume;
      for (const s of sessions) if (!start.volumes.has(s.id)) start.volumes.set(s.id, since === null ? start.shown : s.volume * since);
      volumes = spread(sessions.map((s) => start.volumes.get(s.id)!), start.shown, change.volume);
    }
    void run("audio.set", { sessions: sessions.map(({ deviceId: on, id }, i) => ({ deviceId: on, sessionId: id, ...(volumes ? { volume: volumes[i] } : {}) })), ...(change.mute === undefined ? {} : { mute: change.mute }) });
  };
  return { set, refuse, mayControl };
}
