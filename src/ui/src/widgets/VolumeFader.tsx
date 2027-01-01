// The volume of the output as one card, the same at the PC, on a phone and on a tablet: the whole card is the fader (fader/Fader.tsx),
// up and down on a high card, sideways on a clearly wide one, and a tap mutes. The way to the mixer has a button wherever there
// is room for one (fader/volumeForm.ts). What differs is the owner's: the PC's card opens the large mixer
// (VolumePanel.tsx), a device's its sheet (VolumeDirect.tsx); so are the tiles of the PC controls.
import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { SlidersVertical, Volume, Volume1, Volume2, VolumeX } from "lucide-react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { deviceNameParts, outputLine } from "../mixer";
import { textEm, useCardRoom } from "./direct/cardRoom";
import { LevelSteps, LevelSurface, muteLabel, WaitingFader } from "./fader/Fader";
import { useLevel } from "./fader/useLevel";
import { volumeForm } from "./fader/volumeForm";
import "./volumeFader.css";

export interface VolumeFaderProps {
  onMixer: () => void;
  mixer?: RefObject<HTMLButtonElement | null>;
  root?: RefObject<HTMLDivElement | null>;
  /** Buttons instead of the tap: −, mute, + and the mixer ("Knöpfe wie am PC"). */
  asked?: boolean;
  /** From which size (px) the mixer's button may stand alone in the corner. */
  corner?: number;
  /** What a long press does. */
  onHold?: () => void;
  onChanged?: () => void;
  /** The one-time hint, where there is room for it. */
  hint?: ReactNode;
  /** One of several tiles, with their corners; `lying`: sideways at any size (in a sheet, which scrolls up and down). */
  tile?: boolean;
  lying?: boolean;
  /** Why it may only be looked at (fader/useLevel.ts). */
  refusal?: string | null;
  /** Stands on it as well, in its corner. */
  children?: ReactNode;
}

/** The usual output, undefined before anything is known and when there is none. */
export const useOutput = () => useSnapshot((s) => s.audio?.devices.find((d) => d.active && d.flow === "Render"));

export function VolumeFader({ onMixer, mixer, root: own, asked = false, corner, onHold, onChanged, hint, tile, lying, refusal, children }: VolumeFaderProps) {
  const { run } = useDeckActions(), devices = useSnapshot((s) => s.audio?.devices), output = devices?.find((d) => d.active && d.flow === "Render"), only = outputLine(devices ?? []);
  const inner = useRef<HTMLDivElement>(null), root = own ?? inner, { width, height, scale, font } = useCardRoom(root), name = t("Lautstärke"), wide = (text: string) => textEm(text, 600, font);
  const formOf = (word: string) => volumeForm(width, height, { scale, words: wide(word), asked, corner, axis: lying ? "x" : undefined }), whole = formOf(name), fits = whole.letters * wide(name) <= whole.room;
  // The smallest tiles have the symbol alone, as the others beside them.
  const form = fits ? whole : formOf(t("Audio")), bare = form.bare || (!fits && 12 * wide(t("Audio")) > form.room);
  const latest = useRef(output);
  latest.current = output;
  const level = useLevel({
    target: output?.id, axis: form.axis, pct: Math.round((output?.volume ?? 0) * 100), mute: !!output?.mute, label: name, unmutes: true, onHold, onChanged, refusal,
    // Like Windows: changing a muted output's volume unmutes it.
    setVolume: (volume) => { const o = latest.current; if (o) void run("audio.set", { deviceId: o.id, volume, ...(o.mute ? { mute: false } : {}) }); },
    setMute: (mute) => { if (output) void run("audio.set", { deviceId: output.id, mute }); },
  });
  const { muted, shown } = level, Sign = muted ? VolumeX : shown < 1 ? Volume : shown < 50 ? Volume1 : Volume2;
  // Which output it is; while calls go to another one, that this moves only this one. There whole or not at all.
  const line = only?.only ? t("nur {name}", { name: only.name }) : deviceNameParts(output?.name ?? "").main, small = Math.max(12, .84 * form.letters);
  const detail = form.detail && !!line && wide(line) * small <= form.room;
  const look = { name, title: fits ? undefined : t("Audio"), tooltip: output?.name, axis: form.axis, className: `volume-level${bare ? " bare" : ""}`, sign: form.steps ? undefined : <Volume2 />, detail: detail && line,
    style: { "--letters": `${form.letters}px`, "--sign": `${form.sign}px`, "--pad": `${form.pad}px`, "--end": form.axis === "x" && form.row ? `${((form.steps ? 3 : 0) + (form.mixer ? 1 : 0)) * 52 + form.pad}px` : undefined, "--foot": form.axis === "y" && form.row ? `${44 + 2 * form.pad}px` : `${Math.max(5, form.pad * .8)}px` } as CSSProperties };
  const label = muteLabel(t("Ausgabe"), muted), chip = form.hint && !!output && hint;
  const mixerButton = <button ref={mixer} type="button" className={`fader-button volume-mixer${form.mixer ? "" : " tucked"}`} data-place={form.mixer ?? undefined} aria-label={t("Mixer öffnen")} title={t("Mixer öffnen")} onClick={onMixer}><SlidersVertical /></button>;
  return <div ref={root} className={`volume-card volume-tile${tile ? " tiled" : ""}`}>
    {!output ? <WaitingFader {...look} /> : <LevelSurface level={level} look={look.sign ? { ...look, sign: <Sign /> } : look} tap={form.steps ? undefined : label}>
      {chip && <div className="volume-hint">{chip}</div>}
      {form.row ? <div className="volume-buttons">
        {form.steps && <LevelSteps level={level} label={name} between={<button type="button" className="fader-button" aria-pressed={muted} aria-label={label} title={label} onClick={level.toggle}><Sign /></button>} />}
        {form.mixer === "row" && mixerButton}
      </div> : null}
      {form.mixer !== "row" && mixerButton}
      {children}
    </LevelSurface>}
  </div>;
}
