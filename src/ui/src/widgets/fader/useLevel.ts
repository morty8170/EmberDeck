// Setting a level, the same wherever one is set – a volume at the PC, on a phone or tablet, a person's in Discord: what the hand
// does, what shows at once, and what the PC gets of it and how often.
// - Pulling is relative to the level there is: it never jumps to the finger, which could suddenly be loud. The way counts from
//   where the pull began, all of the range is as long as the fader, and at least WAY px on a low one. A tap (no more than
//   TAP_SLOP px, useDirectGesture.ts) mutes; moving across the fader first leaves the touch to the page (a page swipe).
// - Under the finger the level is drawn where the finger is, to the pixel (`drawn`); what is said and sent are whole percents.
// - A change stays until Windows confirms it (at most HOLD_MS).
// - While the finger moves, at most one volume per SEND_MS goes out, the last one always. All of them go to what the finger came
//   down on (DirectDrag.of): headphones that become the output meanwhile keep their volume, and are shown when it lifts.
// - Who may only look is told the way to the right, and nothing is sent; the device centre's preview never sends.
import { useEffect, useMemo, useRef, useState } from "react";
import { useDeckActions } from "../../DeckContext";
import { throttleLatest } from "../../latestWins";
import { percent } from "../../numberFormat";
import { useControlHint, useMayControl } from "../../remote/deviceControl";
import { hostRole } from "../../transport";
import { useDirectGesture } from "../direct/useDirectGesture";
import { useTapTarget } from "../tapTarget";

const HOLD_MS = 1500, SEND_MS = 140;
/** The finger's way for all of the range on a fader lower (or narrower) than that (px). */
const WAY = 120;

/** Which way a level runs: up and down, or sideways. */
export type LevelAxis = "x" | "y";

/** The device centre's preview shows the controls but never acts on the PC. */
export const sends = () => hostRole() !== "preview";

/** A value shown at once after a change, until the PC says the same or HOLD_MS pass. For another target nothing is held. */
function useHeld<T>(pushed: T, target?: string): [T | null, (value: T) => void] {
  const [held, setHeld] = useState<{ value: T; target?: string } | null>(null);
  const timer = useRef(0);
  useEffect(() => { setHeld((now) => (now?.value === pushed ? null : now)); }, [pushed]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const hold = (value: T) => {
    setHeld({ value, target });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHeld(null), HOLD_MS);
  };
  return [held && held.target === target ? held.value : null, hold];
}

export interface LevelOptions {
  /** Whose level it is (an output, a program, a person): a finger sets only the one it came down on. */
  target?: string;
  /** What is set now, in percent, and the most there is (100, for a person in Discord 200). */
  pct: number;
  max?: number;
  mute: boolean;
  /** The slider's name. */
  label: string;
  axis: LevelAxis;
  /** A new volume also unmutes (the output's card, as in Windows); an app, a microphone or a person stays muted. */
  unmutes?: boolean;
  /** 1 is 100 %. */
  setVolume: (volume: number) => void;
  setMute?: (mute: boolean) => void;
  onHold?: () => void;
  /** The volume was changed here (a one-time hint has done its work). */
  onChanged?: () => void;
  /** Why it may only be looked at; null: it may be set. Without it the device's right "Bedienen" decides. */
  refusal?: string | null;
}

export function useLevel({ target, pct, max = 100, mute, label, axis, unmutes, setVolume, setMute, onHold, onChanged, refusal }: LevelOptions) {
  const { toast } = useDeckActions();
  const mayUsually = useMayControl(), usualHint = useControlHint();
  const mayControl = refusal === undefined ? mayUsually : refusal === null, controlHint = refusal ?? usualHint;
  const [heldVolume, holdVolume] = useHeld(pct, target);
  const [heldMute, holdMute] = useHeld(mute, target);
  const latest = useRef({ target, setVolume });
  latest.current = { target, setVolume };
  const send = useMemo(() => throttleLatest(([v, of]: [number, string | undefined]) => { if (of === latest.current.target) latest.current.setVolume(v / 100); }, SEND_MS), []);
  useEffect(() => () => send.cancel(), [send]);
  /** Said as soon as a level would move, once per pull or key and not again at its end. */
  const told = useRef(false);
  const allowed = () => { if (!mayControl && !told.current) toast(controlHint); told.current = false; return mayControl; };
  const value = heldVolume ?? pct;
  // The value as of the last step, also before it is drawn: a fast wheel turns more than once in between.
  const now = useRef(value);
  now.current = value;
  const show = (v: number) => { now.current = v; onChanged?.(); holdVolume(v); if (unmutes) holdMute(false); };
  const commit = (v: number) => {
    if (!allowed()) return;
    show(v);
    if (!sends()) return;
    send.cancel();
    setVolume(v / 100);
  };
  const { surface, slider, dragging, dragValue, dragAt } = useDirectGesture({ onLongPress: onHold, drag: {
    of: target, axis, value, min: 0, max, step: 1, least: WAY, fine: true, label, valueText: (v) => percent(v), onChange: (v) => { if (mayControl) { if (sends()) send([v, target]); } else if (!told.current) { told.current = true; toast(controlHint); } }, onCommit: commit,
  } });
  // Who may only look pulls at nothing: the level stays, for the eye and for a screen reader.
  const pulled = dragging && mayControl, shown = mayControl ? dragValue ?? value : pct;
  const muted = (heldMute ?? mute) && !(unmutes && pulled);
  const toggle = () => { if (setMute && allowed()) { holdMute(!muted); if (sends()) setMute(!muted); } };
  /** A notch of the mouse wheel, sent as while pulling. False: nothing to set here, the wheel is the page's. */
  const nudge = (by: number) => {
    if (!mayControl) return false;
    const next = Math.min(max, Math.max(0, now.current + by));
    if (dragging || next === now.current) return true;
    show(next);
    if (sends()) send([next, target]);
    return true;
  };
  // A button on the surface is touched on the surface, too.
  const finger = useTapTarget(target), { down } = finger;
  const touched: typeof surface = { ...surface, onPointerDown: (event) => { down(event); surface.onPointerDown(event); } };
  /** Counts what buttons set, so the number shows for them as well. */
  const [steps, stepped] = useState(0);
  return { surface: touched, slider: slider && { ...slider, "aria-valuenow": shown, "aria-valuetext": percent(shown), ...(mayControl ? {} : { "aria-readonly": true as const }) }, axis, max, dragging: pulled, muted, mayControl, controlHint, value, shown, drawn: pulled ? dragAt ?? shown : shown, steps,
    toggle: finger.tap(toggle), nudge, down, /** For a button that sets this level. */ set: (v: number) => finger.tap(() => { commit(v); stepped((n) => n + 1); }) };
}
export type Level = ReturnType<typeof useLevel>;
