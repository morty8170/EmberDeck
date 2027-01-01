// The one way to set a volume (DESIGN_SYSTEM.md, "Lautstärke einstellen"): the whole surface is the fader. Its fill is the level
// with a line at its end, symbol and name lie on it, a tap mutes, and the number stands in a bubble above the finger while it is
// set. It fills the box it is put in, upright or lying, and its letters follow that box. How it is set: useLevel.ts.
//
//   <Fader name="Skyline Drift" value={64} muted={false} sign={<ProgramSign program={…} />} onVolume={(pct) => …} onMute={(mute) => …} />
//   <Fader name={person.nick} value={person.volume} max={200} muted={person.mute} face={<Avatar … />} detail={…} onVolume={…} onMute={…} />
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { Minus, Plus, VolumeX } from "lucide-react";
import { useProfile } from "../../DeckContext";
import { t } from "../../i18n";
import { volumeStep } from "../../mixer";
import { emWidth } from "../../textWidth";
import { hostRole } from "../../transport";
import { Bubble, useBubble } from "./Bubble";
import { useLevel, type Level, type LevelAxis, type LevelOptions } from "./useLevel";
import "./fader.css";

export interface FaderLook {
  /** In a word or two: in the bubble, and what screen readers call it. */
  name: string;
  /** The name as it stands on the fader, where that is another one (soft hyphens say where a word may break); `detail`: the line
   * below it. */
  title?: string;
  detail?: ReactNode;
  /** How many lines the name may have (1). Faders beside each other have the same number, so their symbols stand on one line. */
  lines?: number;
  /** A small symbol; while it is muted `mutedSign` stands there, the crossed speaker if there is none. */
  sign?: ReactNode;
  mutedSign?: ReactNode;
  /** A picture instead of the symbol, as large as the caller makes it (a person's face): the level passes behind it, and it stays
   * while it is muted. */
  face?: ReactNode;
  /** "y": from below (default), "x": from the left. */
  axis?: LevelAxis;
  /** The most there is, in percent (100); above it a dashed mark shows where 100 % is. */
  max?: number;
  /** Any CSS colour for the level and its line instead of the accent. */
  tint?: string;
  /** A little lighter than the others (the output and the microphone of a mixer). */
  strong?: boolean;
  tooltip?: string;
  className?: string;
  style?: CSSProperties;
}
export interface FaderProps extends FaderLook, Pick<LevelOptions, "target" | "unmutes" | "onHold" | "onChanged" | "refusal"> {
  /** Percent, 0 to `max`. */
  value: number;
  muted?: boolean;
  /** While it is pulled about seven times a second, the last one always. */
  onVolume: (percent: number) => void;
  /** A tap; without it a tap does nothing. */
  onMute?: (muted: boolean) => void;
  /** The slider's name; else "{name} Lautstärke". */
  label?: string;
  /** What else stands on it and brings its own place, a button for example. */
  children?: ReactNode;
}

/** Its words with the space after them; over two lines a name may also break after a hyphen of its own and where its title says so
 * (a space of no width, mixer.ts loose). */
const wordsOf = (text: string, lines: number) => text.split(lines > 1 ? /(?<=[\s\u200b-])(?=[^\s\u200b-])/ : /(?<=\s)(?=\S)/).map((word) => word.replaceAll("\u200b", ""));
/** How wide a name is, in em. `fit`: in one line, or its widest piece where it has more: its letters are as large as that allows.
 * `whole`: what its lines take beside something else. */
function useNameWidth(text: string, lines: number): { fit: number; whole: number } {
  const { fontFamily } = useProfile().settings;
  return useMemo(() => {
    void fontFamily;
    const em = emWidth(600, 13), whole = em(text.replaceAll(/[\u00ad\u200b]/g, ""));
    if (lines < 2) return { fit: whole, whole };
    const fit = Math.max(...wordsOf(text, lines).flatMap((word) => word.trimEnd().split("\u00ad").map((part, i, all) => em(i < all.length - 1 ? `${part}-` : part))));
    return { fit, whole: Math.max(fit, whole / lines * 1.15) };
  }, [text, lines, fontFamily]);
}
/** The words of a name, each in one piece: a line holds whole words only, and what has no room ends with "…", also a word that is
 * too wide even in the smallest letters. One with soft hyphens may break there. */
function FaderName({ text, lines, fit }: { text: string; lines: number; fit: number }) {
  const words = wordsOf(text, lines);
  return <span className="fader-name" style={{ "--fit": fit.toFixed(2) } as CSSProperties}>{words.map((word, i) => <span key={i}><span className={lines > 1 && word.includes("\u00ad") ? "fader-word soft" : "fader-word"}>{word.trimEnd()}</span>{/\s$/.test(word) && " "}</span>)}</span>;
}
/** What stands on it (no <small> or <strong>: cards and tiles give those a size and a place of their own). The line and the grip are
 * drawn where nothing else stands; beside symbol and name the line stays at the edges, so it strikes nothing through (fader.css). */
function Face({ look: { name, title, detail, lines = 1, sign, mutedSign, face }, muted }: { look: FaderLook; muted: boolean }) {
  const text = title ?? name, { fit, whole } = useNameWidth(text, lines);
  return <div className="fader-face">
    <span className="fader-clear" aria-hidden="true" /><span className="fader-grip" aria-hidden="true" />
    {muted && <span className="fader-mute" style={{ "--name": whole.toFixed(2) } as CSSProperties}>{t("Stumm")}</span>}
    {(face ?? sign) && <span className="fader-sign" aria-hidden="true">{face ?? (muted ? mutedSign ?? <VolumeX /> : sign)}</span>}
    <span className="fader-text"><FaderName text={text} lines={lines} fit={fit} />{detail && <span className="fader-detail">{detail}</span>}</span>
  </div>;
}
/** `level`: where it is drawn, in percent of the fader to a tenth. */
const surfaceOf = ({ axis = "y", max = 100, lines = 1, tint, strong, face, className = "", style }: FaderLook, level: number) => ({
  className: `level fader${strong ? " strong" : ""}${className && ` ${className}`}`, "data-axis": axis, "data-face": face ? "" : undefined, "data-mark": max > 100 ? "" : undefined,
  style: { "--fader-level": Math.min(100, Math.round(level / max * 1000) / 10), ...(max > 100 && { "--mark": 10000 / max }), ...(lines > 1 && { "--lines": lines }), ...(tint && { "--tint": tint }), ...style } as CSSProperties,
});

/** The surface alone, for a level its owner needs as well (useLevel.ts). `tap`: what a tap does, for screen readers; without it
 * a tap does nothing. */
export function LevelSurface({ level, look, tap, children }: { level: Level; look: FaderLook; tap?: string; children?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), { surface, slider, shown, axis, max, steps } = level, own = surfaceOf({ ...look, axis, max }, level.drawn);
  const bubble = useBubble(root, { dragging: level.dragging, axis, part: Math.min(1, shown / max) }), { act } = bubble;
  const nudge = useRef(level.nudge);
  nudge.current = level.nudge;
  // The wheel, 2 % a notch; only at the PC, a phone's or tablet's page scrolls with it. A native listener, because React's is
  // passive and the page must neither scroll nor turn meanwhile.
  useEffect(() => {
    const el = root.current;
    if (!el || hostRole() !== "panel") return;
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || !nudge.current(event.deltaY < 0 ? 2 : -2)) return;
      event.preventDefault();
      act.step({ x: event.clientX, y: event.clientY });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [act]);
  const counted = useRef(steps);
  useEffect(() => { if (counted.current !== steps) { counted.current = steps; act.step(); } }, [steps, act]);
  return <div ref={root} {...own} data-muted={level.muted || undefined} data-readonly={!level.mayControl || undefined} data-dragging={level.dragging || undefined} title={look.tooltip} {...surface}
    onPointerDown={(event) => { act.follow(event); surface.onPointerDown(event); }} onPointerMove={(event) => { act.follow(event); surface.onPointerMove(event); }}
    style={{ ...surface.style, ...own.style }}>
    <div className="level-bar" {...slider} onKeyDown={(event) => { slider?.onKeyDown(event); if (event.defaultPrevented) act.step(); }} onFocus={act.focus} onBlur={act.blur}><span /></div>
    {tap && <button type="button" className="level-tap" aria-pressed={level.muted} aria-label={tap} onClick={level.toggle} />}
    <Face look={look} muted={level.muted} />
    {children}
    <Bubble bubble={bubble} value={shown} name={look.name} muted={level.muted} />
  </div>;
}

/** Named after the state shown (flipped at once), not only the pushed one. */
export const muteLabel = (name: string, muted: boolean) => (muted ? t("{name}: Stummschaltung aufheben", { name }) : t("{name} stummschalten", { name }));

/** − and + on a level, each to the next 5 %, with `between` them; only where somebody asked for buttons instead of pulling. */
export function LevelSteps({ level, label, between }: { level: Level; label: string; between?: ReactNode }) {
  const step = (way: -1 | 1) => <button type="button" className="fader-button" aria-label={way < 0 ? t("{label} verringern", { label }) : t("{label} erhöhen", { label })}
    disabled={level.mayControl && level.shown === (way < 0 ? 0 : level.max)} onClick={level.set(Math.round(volumeStep(level.value / 100, way, level.max / 100) * 100))}>{way < 0 ? <Minus /> : <Plus />}</button>;
  return <>{step(-1)}{between}{step(1)}</>;
}

export function Fader({ target, value, muted = false, onVolume, onMute, label, unmutes, onHold, onChanged, refusal, children, ...look }: FaderProps) {
  const { name, axis = "y", max } = look, called = label ?? t("{name} Lautstärke", { name });
  const level = useLevel({ target, axis, max, pct: Math.round(value), mute: muted, label: called, unmutes, onHold, onChanged, refusal, setVolume: (volume) => onVolume(Math.round(volume * 100)), setMute: onMute });
  return <LevelSurface level={level} look={look} tap={onMute && muteLabel(name, level.muted)}>{children}</LevelSurface>;
}

/** The same before anybody has said anything about its level: faint, without a number and for nobody to touch. */
export function WaitingFader(look: FaderLook) {
  return <div {...surfaceOf(look, 0)} data-waiting="" aria-hidden="true"><Face look={look} muted={false} /></div>;
}
