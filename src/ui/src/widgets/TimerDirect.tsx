// The timer's direct controls on a phone or tablet (lane L9t, "Das Ding selbst ist der Knopf"): where the timer card is
// too small for its normal controls (widgets/direct/controlStyle.ts), the ring itself is the control.
// - The ring is a dial (useDirectGesture axis "angle"): turning it clockwise sets more minutes, one full turn is an hour,
//   as on a kitchen timer; its slider takes the arrow, page, Home and End keys. It waits while the timer runs.
// - A tap in its middle starts or pauses; a small ↺ in the corner resets (the sleep timer: ends).
// - Kitchen timer: the right „PC-Steuerung“ (with „Bedienen“); music sleep timer: the tier „Bedienen“. Without it a tap
//   or a turn says where on the PC it is switched on (RefusalTextContext), never a command the host would refuse. The
//   device centre's preview shows it but never sends.
// - The first time, a one-time hint under the dial says how to set the minutes (never over the ring); it goes when the
//   hint is tapped or the dial was turned.
// Loaded only where it is used (TimerWidget in extraWidgets.tsx and SleepTimerWidget in SleepTimer.tsx load it lazily), so
// the PC's panel never loads this file.
import { useContext, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { locale, t } from "../i18n";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { OwnDuration } from "../OwnDuration";
import { OWN_MAX_SLEEP_SECONDS } from "../ownLength";
import { SleepFade, useSleepFade, useSleepLeft, useSleepRecent } from "../SleepTimer";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { useDirectGesture } from "./direct/useDirectGesture";
import "./timerDirect.css";

/** The one-time hint of the dial. */
export const TIMER_DIAL_HINT = "timer-dial";
/** Minutes per full turn of the dial (a kitchen timer's hour). */
const TURN = 60;

const canControl = (link: LinkState | null) => link?.tier === "control" || link?.tier === "launch";
/** Kitchen timer: „PC-Steuerung“ with „Bedienen“ or more; the sleep timer: „Bedienen“ or more. */
const mayUse = (link: LinkState | null, need: "pcControl" | "control") => canControl(link) && (need === "control" || link?.pcControl === true);
/** "25:00", "1:05:00". */
const clock = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

/** A device action behind its right: without it the way to it (toast), in the preview nothing. */
function useGuard(need: "pcControl" | "control", method: string) {
  const link = useLinkState();
  const { toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const allowed = mayUse(link, need);
  const guard = (action: () => void) => () => {
    if (!allowed) { toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    if (hostRole() !== "remote") return;
    action();
  };
  /** Opening a picker sends nothing, so the device centre's preview opens it as well (its Start then sends nothing either,
   * TimerWidget.startOwn and SleepDial.startOwn); without the right the way to it, as for every action. */
  const open = (action: () => void) => () => {
    if (!allowed) { toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    action();
  };
  return { allowed, guard, open };
}

export interface TimerDialProps {
  /** The middle's big time and its small line under it. */
  time: string;
  status: string;
  /** The ring's filled part, 0…1 (the time left of the set length, or the set minutes of one turn). */
  fill: number;
  /** The dial's minutes, its range and steps. */
  minutes: number;
  min: number;
  max: number;
  step?: number;
  dialLabel: string;
  /** While true the dial waits (the timer runs). */
  running: boolean;
  /** The middle's action: its name and whether it shows "pause". */
  toggleLabel: string;
  pauseIcon: boolean;
  resetLabel: string;
  /** Nothing to reset (the sleep timer does not run). */
  resetDisabled?: boolean;
  ringing?: boolean;
  /** Which right the actions need and the command whose refusal names the way. */
  need: "pcControl" | "control";
  method: string;
  /** The minutes are only chosen on this page (the sleep timer starts with them), nothing is sent for them. */
  localMinutes?: boolean;
  onMinutes: (minutes: number) => void;
  onToggle: () => void;
  onReset: () => void;
  /** A small button in the corner opposite the ↺ opens the picker for an own length ("Eigene Zeit"); it waits while the timer runs. */
  onOwn?: () => void;
  ownLabel?: string;
}

/** The dial: the ring (a slider), the middle (start/pause) and the small ↺. */
export function TimerDial(p: TimerDialProps) {
  const { allowed, guard, open } = useGuard(p.need, p.method);
  const hint = useOnceHint(TIMER_DIAL_HINT, allowed && !p.running);
  const dial = useDirectGesture({
    disabled: p.running,
    drag: { axis: "angle", turn: TURN, value: p.minutes, min: p.min, max: p.max, step: p.step ?? 1, label: p.dialLabel,
      valueText: (value) => t("{value} Minuten", { value }), onChange: () => undefined,
      onCommit: (minutes) => {
        if (allowed) dismissHint(TIMER_DIAL_HINT);
        if (p.localMinutes) p.onMinutes(minutes);
        else guard(() => p.onMinutes(minutes))();
      } },
  });
  const middle = useDirectGesture({ onTap: guard(p.onToggle), label: p.toggleLabel });
  const turning = dial.dragValue;
  const fill = turning !== null ? Math.min(1, turning / TURN) : Math.max(0, Math.min(1, p.fill));
  const time = turning !== null ? clock(turning * 60) : p.time;
  return <>
    <div className="timer-dial" data-running={p.running || undefined} {...dial.surface}
      style={{ ...dial.surface.style, ["--fill" as string]: `${Math.round(fill * 360)}deg` }}>
      <div className="timer-dial-ring" {...dial.slider} />
      <button className="timer-dial-middle" {...middle.surface} {...middle.button}>
        {/* Longer than "25:00" ("120:00", "1:05:00"): a smaller share of the dial (timerDirect.css). */}
        <strong aria-live="off" data-long={time.length > 5 || undefined}>{time}</strong>
        <small role={p.ringing ? "alert" : undefined}>{p.status}</small>
        <span className="timer-dial-icon" aria-hidden="true">{p.pauseIcon ? <Pause size={16} /> : <Play size={16} />}</span>
      </button>
    </div>
    {p.onOwn && <button type="button" className="timer-dial-own" aria-label={p.ownLabel} title={p.ownLabel} aria-haspopup="dialog" disabled={p.running} onClick={open(p.onOwn)}>
      <Timer size={18} aria-hidden="true" />
    </button>}
    <button type="button" className="timer-dial-reset" aria-label={p.resetLabel} title={p.resetLabel} disabled={p.resetDisabled} onClick={guard(p.onReset)}>
      <RotateCcw size={18} aria-hidden="true" />
    </button>
    {hint.visible && <div className="timer-dial-hint"><HintChip text={t("Dreh am Ring, um die Minuten zu stellen.")} onDismiss={hint.dismiss} /></div>}
  </>;
}

/** The music sleep timer as a dial: choose the minutes, the middle starts; while it runs the middle pauses or goes on
 * and ↺ ends it. The chosen minutes stay on this page only (the preview never writes the panel's storage). */
export function SleepDial() {
  const { run, toast } = useDeckActions();
  const state = useSnapshotOf("sleepTimer").sleepTimer;
  const left = useSleepLeft();
  const [minutes, setMinutes] = useState(30);
  const [fade] = useSleepFade();
  const on = state?.active && left !== null ? state : null;
  const start = async () => {
    if (await run("sleep.start", { mode: "time", minutes, fade })) toast(t("Die Musik stoppt in {n} Minuten.", { n: minutes }));
  };
  const endsAt = on?.endsAt && !on.paused ? new Date(on.endsAt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) : null;
  const status = !on ? t("Sleep-Timer") : on.paused ? t("Angehalten") : on.fading ? t("Wird leiser …")
    : on.mode === "track" ? t("Nach diesem Titel") : endsAt ? t("Stoppt um {time}", { time: endsAt }) : t("Läuft");
  // "Eigene Zeit": hours and minutes beyond the dial's range (5 minutes to 3 hours); the length starts the timer at once.
  const [own, setOwn] = useState(false);
  const [recent, remember] = useSleepRecent();
  const startOwn = async (seconds: number) => {
    setOwn(false);
    if (hostRole() !== "remote") return; // the device centre's preview shows the picker and never sends
    remember(seconds);
    if (await run("sleep.start", { mode: "time", minutes: seconds / 60, fade })) toast(t("Die Musik stoppt in {n} Minuten.", { n: seconds / 60 }));
  };
  return <><TimerDial time={on ? clock(left ?? 0) : clock(minutes * 60)} status={status}
    fill={on ? (on.total > 0 ? (left ?? 0) / on.total : 0) : minutes / TURN}
    minutes={minutes} min={5} max={180} step={5} dialLabel={t("Sleep-Timer-Minuten")} running={!!on}
    toggleLabel={!on ? t("Sleep-Timer {n} Minuten starten", { n: minutes }) : on.paused ? t("Sleep-Timer fortsetzen") : t("Sleep-Timer anhalten")}
    pauseIcon={!!on && !on.paused} resetLabel={t("Sleep-Timer beenden")} resetDisabled={!on} need="control" method="sleep.start" localMinutes
    onMinutes={setMinutes}
    onToggle={() => void (!on ? start() : run(on.paused ? "sleep.resume" : "sleep.pause"))}
    onReset={() => void run("sleep.cancel")} ownLabel={t("Eigene Zeit")} onOwn={() => setOwn(true)} />
    {own && <OwnDuration title={t("Eigene Zeit")} subtitle={t("Wie lange soll die Musik noch laufen?")} fields="hm" max={OWN_MAX_SLEEP_SECONDS} initial={minutes * 60}
      recent={recent} startLabel={t("Starten")} onStart={(seconds) => void startOwn(seconds)} onClose={() => setOwn(false)} extra={<SleepFade hint />} />}</>;
}
