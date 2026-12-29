// A level that is set on its own surface, on a phone or tablet: the volume card (VolumeDirect.tsx) and every channel of the
// mixer (MixerDirect.tsx). The surface is the slider – its fill is the value, from below on a high one and from the left on
// a wide one – and a tap mutes. What a change shows at once, what the PC gets of it and how often is the same for all:
// - A change stays on the surface until Windows confirms it (at most HOLD_MS).
// - While the finger moves, at most one volume per SEND_MS goes to the PC, the last one always. All of them go to what the
//   finger came down on: headphones that become the output meanwhile keep their volume, and are shown when it lifts.
// - Without the tier "Bedienen" a touch names the way to it and sends nothing; the device centre's preview never sends.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useDeckActions, useProfile } from "../DeckContext";
import { percentSign, t } from "../i18n";
import { percent } from "../numberFormat";
import { throttleLatest } from "../latestWins";
import { viewportForm } from "../remote/device";
import { useControlHint, useMayControl } from "../remote/deviceControl";
import { hostRole } from "../transport";
import type { WidgetKind } from "../types";
import { parts, type LevelAxis } from "./audioShape";
import { controlModeOf, useControlStyleInfo, type CardSize } from "./direct/controlStyle";
import { useDirectGesture } from "./direct/useDirectGesture";
import { faint } from "./firstAudio";
import { useTapTarget } from "./tapTarget";
import "./audioLevel.css";

const HOLD_MS = 1500, SEND_MS = 140;

/** The device centre's preview shows the controls but never acts on the PC. */
export const sends = () => hostRole() === "remote";

/** How the card is used and its measured size. On a phone the thing itself is always the control; a tablet card with room
 * for `need` has its buttons, and so has a phone's when the person asks for them (`asked`: „Knöpfe wie am PC“). */
export function useLevelStyle(kind: WidgetKind, ref: RefObject<HTMLElement | null>, need: CardSize) {
  const layout = useProfile().deviceLayouts?.[0], form = layout?.form ?? viewportForm(window.innerWidth, window.innerHeight);
  const { style, size } = useControlStyleInfo(kind, ref, { ...need, asked: form === "phone" });
  return { buttons: style === "normal", asked: controlModeOf(layout) === "buttons", width: size?.width ?? 0, height: size?.height ?? 0 };
}

/** A value shown at once after a change, until the PC's pushed value moves or HOLD_MS pass. */
function useHeld<T>(pushed: T): [T | null, (value: T) => void] {
  const [held, setHeld] = useState<T | null>(null);
  const timer = useRef(0);
  useEffect(() => { setHeld(null); }, [pushed]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hold = (value: T) => {
    setHeld(value);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHeld(null), HOLD_MS);
  };
  return [held, hold];
}

export interface LevelOptions {
  /** Whose level it is (an output, a program): a finger sets only the one it came down on. */
  target?: string;
  /** What the PC says: percent and mute. */
  pct: number;
  mute: boolean;
  /** The slider's name. */
  label: string;
  axis: LevelAxis;
  /** A new volume also unmutes (the output, as in Windows); an app or a microphone stays muted. */
  unmutes?: boolean;
  setVolume: (volume: number) => void;
  setMute: (mute: boolean) => void;
  onHold?: () => void;
  /** The volume was changed here (a one-time hint has done its work). */
  onChanged?: () => void;
}

export function useLevel({ target, pct, mute, label, axis, unmutes, setVolume, setMute, onHold, onChanged }: LevelOptions) {
  const { toast } = useDeckActions();
  const mayControl = useMayControl();
  const controlHint = useControlHint();
  const [heldVolume, holdVolume] = useHeld(pct);
  const [heldMute, holdMute] = useHeld(mute);
  const latest = useRef({ target, setVolume }), held = useRef(target);
  latest.current = { target, setVolume };
  const send = useMemo(() => throttleLatest((v: number) => { if (held.current === latest.current.target) latest.current.setVolume(v / 100); }, SEND_MS), []);
  useEffect(() => () => send.cancel(), [send]);
  const allowed = () => { if (!mayControl) toast(controlHint); return mayControl; };
  const value = heldVolume ?? pct;
  const commit = (v: number) => {
    if (dragging && held.current !== target) return;
    if (!allowed()) return;
    onChanged?.();
    holdVolume(v);
    if (unmutes) holdMute(false);
    if (!sends()) return;
    send.cancel();
    setVolume(v / 100);
  };
  const { surface, slider, dragging, dragValue } = useDirectGesture({ onLongPress: onHold, drag: {
    axis, value, min: 0, max: 100, step: 1, label, valueText: (v) => percent(v), onChange: (v) => { if (mayControl && sends()) send(v); }, onCommit: commit,
  } });
  const muted = (heldMute ?? mute) && !(unmutes && dragging);
  const toggle = () => { if (allowed()) { holdMute(!muted); if (sends()) setMute(!muted); } };
  // A button on the surface is touched on the surface, too.
  const finger = useTapTarget(target), touched: typeof surface = { ...surface, onPointerDown: (event) => { held.current = target; finger.down(); surface.onPointerDown(event); } };
  return { surface: touched, slider, axis, dragging, muted, mayControl, controlHint, value, shown: mayControl ? dragValue ?? value : pct,
    toggle: finger.tap(toggle), /** For a button that sets this level. */ set: (v: number) => finger.tap(() => commit(v)) };
}
export type Level = ReturnType<typeof useLevel>;

/** The surface with its fill, the value's slider and `children` over them. `tap`: a tap anywhere mutes – a button as large
 * as the surface, with this name. */
export function LevelSurface({ level, className, tap, children }: { level: Level; className: string; tap?: string; children: ReactNode }) {
  return <div className={`level ${className}`} data-axis={level.axis} data-muted={level.muted || undefined} data-readonly={!level.mayControl || undefined}
    data-dragging={level.dragging || undefined} {...level.surface} style={{ ...level.surface.style, ["--fill" as string]: `${level.shown}%` }}>
    <div className="level-bar" {...level.slider}><span /></div>
    {tap && <button type="button" className="level-tap" aria-pressed={level.muted} aria-label={tap} onClick={level.toggle} />}
    {children}
  </div>;
}

/** The same surface before the PC has said anything about its level: faint, for nobody to touch. */
export function WaitingSurface({ axis, className, children }: { axis: LevelAxis; className: string; children: ReactNode }) {
  return <div className={`level ${className}`} data-axis={axis} style={faint} aria-hidden="true">{children}</div>;
}

/** The value: the number, or the word "Stumm". While a finger sets it, always the number. Without a level only its place. */
export function LevelValue({ level }: { level?: Level }) {
  return !level ? <strong className="level-number">{"\u00a0"}</strong> : level.muted && !level.dragging ? <strong className="level-word">{t("Stumm")}</strong>
    : <strong className="level-number" aria-hidden="true">{level.shown}<small>{percentSign()}</small></strong>;
}

/** A name on a card. `cut`: some names of the card do not fit whole – then a word too long for its line ends with "…"
 * instead of breaking inside or being cut off (the whole name is the control's name and tooltip). */
export function LevelName({ name, cut }: { name: string; cut?: boolean }) {
  return cut ? name.split(/\s+/).map((word, i) => <Fragment key={i}>{i > 0 && " "}{parts(word).map((part, j) => <span key={j} className="level-part">{part}</span>)}</Fragment>) : name;
}
