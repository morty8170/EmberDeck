// The volume of the player: of the program that plays, as its column in the mixer sets it (widgets/mixerChannels.ts) – which one that is,
// the PC says (Media.mixer). A browser is the whole browser, as there. Without a session in the mixer, and while nothing plays, it is the
// output's, and says so. The output's own volume is always in the layer behind the output device.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, type CSSProperties } from "react";
import { Speaker, Volume2 } from "lucide-react";
import { useDeckActions, useSnapshot, useSnapshotOf } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-media";
import { deviceNameParts, programs } from "../mixer";
import { emWidth } from "../textWidth";
import type { AudioDevice } from "../types";
import { Fader } from "../widgets/fader/Fader";
import { programChannel, REST_MS, useChannel, useTouch, type Program, type Touch } from "../widgets/mixerChannels";
import { ProgramSign } from "../widgets/ProgramSign";
import type { Opens } from "./parts";

/** Where the sound goes right now. */
export const useOutput = () => useSnapshot((s) => s.audio?.devices)?.find((device) => device.flow === "Render" && device.active);
/** A browser closes its stream between two videos: so long the fader stays the program's (a muted one longer), and does nothing. */
const MUTED_MS = 10_000;

/** The playing program as the mixer has it; null: the output's turn. Under a finger it never becomes another one. */
export function useSounding(touch: Pick<Touch, "held">): Program | null {
  const { media, audio } = useSnapshotOf("media", "audio"), [, again] = useReducer((n: number) => n + 1, 0);
  const live = useMemo(() => programs(audio?.sessions ?? [], audio?.levels === true), [audio]);
  const source = media?.available ? media.source ?? "" : null, wanted = source !== null && media?.mixer ? live.find((p) => p.key === media.mixer) ?? null : null;
  const last = useRef<{ program: Program | null; source: string | null; gone: number } | null>(null), before = last.current?.program ?? null;
  /** The one shown until now, as it is now. */
  const still: Program | null = before && (live.find((p) => p.key === before.key) ?? { ...before, ended: "waits" });
  const gone = wanted ? 0 : last.current?.gone || Date.now(), until = gone + (before?.mute ? MUTED_MS : REST_MS);
  const waits = !wanted && !!still && source === last.current?.source && Date.now() < until;
  const shown = touch.held && last.current ? still : wanted ?? (waits ? still : null);
  useLayoutEffect(() => { last.current = { program: shown, source, gone }; });
  useEffect(() => {
    if (!waits) return;
    const timer = window.setTimeout(again, until - Date.now() + 20);
    return () => window.clearTimeout(timer);
  }, [waits, until]);
  return shown;
}

function ProgramFader({ program, touch, usual }: { program: Program; touch: Touch; usual: string }) {
  const channel = programChannel(program, touch, usual), { set } = useChannel(channel);
  return <Fader name={channel.spoken} title={channel.name} label={channel.label} value={Math.round(channel.volume * 100)} muted={channel.mute} sign={<ProgramSign program={program} />} axis="x" target={channel.key}
    onVolume={(volume) => set({ volume: volume / 100 })} onMute={(mute) => set({ mute })} />;
}
/** The volume of the output device itself; a new one unmutes it, as in Windows. */
export function OutputFader({ out }: { out: AudioDevice }) {
  const { run } = useDeckActions();
  return <Fader name={t("Ausgabe")} label={t("Lautstärke der Ausgabe")} value={Math.round(out.volume * 100)} muted={out.mute} sign={<Volume2 />} axis="x" target={out.id} unmutes
    onVolume={(volume) => void run("audio.set", { deviceId: out.id, volume: volume / 100, ...(out.mute ? { mute: false } : {}) })} onMute={(mute) => void run("audio.set", { deviceId: out.id, mute })} />;
}

/** One row below the buttons: the player's volume (widgets/fader, lying), and beside it the device the sound goes to. */
export function Loudness({ output, named, onOpen }: { output: boolean; /** The device's name has room beside its sign. */ named: boolean; onOpen: Opens }) {
  const out = useOutput(), touch = useTouch(), program = useSounding(touch);
  if (!out) return null;
  // Its longest word stays whole: the letters are as large as that allows, and the name has two lines.
  const name = deviceNameParts(out.name).main, em = emWidth(600, 13), longest = Math.max(1, ...name.split(/[\s-]+/).map(em));
  return <div className="mp-loud" style={{ "--word": longest.toFixed(2) } as CSSProperties}>
    <div className="mp-fader" {...touch.on}>{program ? <ProgramFader program={program} touch={touch} usual={out.id} /> : <OutputFader out={out} />}</div>
    {output && <button type="button" className="mp-out" aria-haspopup="dialog" aria-label={t("Ausgabegerät: {name}, ändern", { name })} title={out.name} onClick={onOpen("output")}><Speaker aria-hidden="true" />{named && <span>{name}</span>}</button>}
  </div>;
}
