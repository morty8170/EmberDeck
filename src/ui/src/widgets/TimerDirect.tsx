// The timer on a phone or tablet: the time in its ring, the buttons beside or under it, at every size of a card – one look
// for the kitchen timer and the music sleep timer. timerPlan.ts says where everything stands, here it is measured and drawn.
// - The ring is the control itself ("Das Ding selbst ist der Knopf"): a tap starts, pauses, goes on and ends the alarm;
//   turning it while the timer stands sets the minutes (a full turn is an hour, as on a kitchen timer); holding it opens
//   all functions where the card has no room for them. A small card is the ring alone, and a button only: it does not
//   turn, so a swipe over it still turns the page. Each gesture has a control of its own as well: buttons, the slider's
//   keys, a button only the keyboard and screen readers see.
// - Kitchen timer: the right „PC-Steuerung“ (with „Bedienen“); music sleep timer: the tier „Bedienen“. Without it a tap or
//   a turn says where on the PC it is switched on (RefusalTextContext), never a command the host would refuse. Ending an
//   alarm needs no right: the device then only silences itself. The device centre's preview shows all of it, never sends.
// - The first time, a one-time hint under the timer says how to set the minutes, where the card has the room; it goes when
//   it is tapped or the ring was turned.
// Loaded only where it is used (TimerWidget in extraWidgets.tsx, SleepTimerWidget in SleepTimer.tsx), never on the panel.
import { useContext, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Bell, BellOff, MoonStar, Music2, Pause, Play, RotateCcw, Square, Timer, Volume1, type LucideIcon } from "lucide-react";
import { timeOfDay } from "../calendarTime";
import { useDeckActions, useSnapshotOf } from "../DeckContext";
import { t, tIn } from "../i18n";
import { hereAt } from "../hostClock";
import type { KitchenTimer } from "../kitchenTimer";
import { OWN_MAX_SLEEP_SECONDS, ownWords } from "../ownLength";
import { OwnDuration } from "../OwnDuration";
import type { LinkState } from "../remote/remoteLink";
import { useLinkState } from "../remote/useLink";
import { SleepFade, useSleepFade, useSleepLeft, useSleepRecent } from "../SleepTimer";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { levelZoom } from "./direct/controlStyle";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { useDirectGesture } from "./direct/useDirectGesture";
import { lettersOf, widthInEm } from "./letterWidths";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { cornerOf, FINGER, ICON, picks, pointOn, SMALLEST, SPACE, timerFace, timerLayout, type FaceLine, type KeyBox, type KeyWords, type Ring, type TimerBox, type TimerEm, type TimerWords } from "./timerPlan";
import "./timerDirect.css";

/** The one-time hint of the ring. */
export const TIMER_DIAL_HINT = "timer-dial";
/** Minutes per full turn of the ring (a kitchen timer's hour). */
const TURN = 60;
/** So long after an alarm ended (here or on the PC) a tap was still meant for it and starts nothing (ms). */
const CALM_MS = 450;

// ---- What a timer shows and can do ----

type Phase = "ready" | "running" | "paused" | "ringing";
/** A button: what it says (a label's wordings, the longest first, or a number with its unit) and does. */
interface Key extends KeyWords {
  icon?: LucideIcon;
  /** The other word that stands in this place („Pause“, „Fortsetzen“): the place looks the same with both. */
  also?: string;
  /** Its name where the label alone says too little. */
  name?: string;
  pressed?: boolean;
  disabled?: boolean;
  opens?: boolean;
  press: () => void;
}
/** A line under the time with its symbols. */
interface Line extends Omit<FaceLine, "icons"> { signs?: readonly LucideIcon[] }
interface StageProps {
  phase: Phase;
  time: string;
  /** The filled part of the ring, 0…1: the time left, or the set minutes of one turn. */
  share: number;
  /** Under the time: beside buttons, and on a card that is the button itself. */
  lines: readonly Line[];
  brief: readonly Line[];
  /** The state in words for screen readers. */
  said: string;
  keys: { idle: readonly Key[]; busy: readonly Key[]; end?: Key };
  /** The minutes the ring sets while the timer stands. */
  dial?: { label: string; value: number; min: number; max: number; step?: number; clock: (seconds: number) => string; allowed: boolean; set: (minutes: number) => void };
  /** Opens all functions. */
  onAll?: () => void;
  /** There is more in the sheet than the buttons a large card shows. */
  extra?: boolean;
  /** Every button shows (the sheet). */
  all?: boolean;
}

const canControl = (link: LinkState | null) => link?.tier === "control" || link?.tier === "launch";
/** A device action behind its right (above): without it the way to it (toast), in the preview nothing. */
function useGuard(need: "pcControl" | "control", method: string) {
  const link = useLinkState(), refusal = useContext(RefusalTextContext), { toast } = useDeckActions();
  const allowed = canControl(link) && (need === "control" || link?.pcControl === true);
  const open = (action: () => void) => () => { if (allowed) action(); else toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); };
  return {
    allowed,
    guard: (action: () => void) => open(() => { if (hostRole() === "remote") action(); }),
    /** Opening a picker sends nothing, so the preview opens it as well (its Start then sends nothing either). */
    open,
  };
}

// ---- Measuring ----

interface Room extends TimerBox { font: string }
/** The timer's room, its text size and its font. The room is the card's own at every level of its body
 * (remote/fitLevel.ts): measured in a smaller level's larger px it would never fit the full one again. */
function useRoom(root: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 180, height: 180, scale: 1, font: "sans-serif" });
  const read = useEffectEvent(() => {
    const el = root.current;
    if (!el?.clientWidth || !el.clientHeight) return;
    const style = getComputedStyle(el), zoom = levelZoom(el);
    const next: Room = { width: Math.round(el.clientWidth * zoom), height: Math.round(el.clientHeight * zoom),
      scale: Number(style.getPropertyValue("--font-scale")) || 1, font: style.fontFamily };
    setRoom((old) => old.width === next.width && old.height === next.height && old.scale === next.scale && old.font === next.font ? old : next);
  });
  // After every drawing as well: another font or text size changes no box.
  useLayoutEffect(() => { read(); });
  useLayoutEffect(() => {
    if (!root.current || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(() => read());
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [root]);
  return room;
}

const weights = { time: 650, line: 560, label: 620 } as const;
/** Text widths in the timer's font. */
const emOf = (font: string): TimerEm => (text, kind) => widthInEm(text, weights[kind], font);
/** How far below the middle of their line a font draws its digits (em): the time stands in the middle of the ring with every font. */
function digitDrop(font: string): number {
  const m = lettersOf("0", weights.time, font), drop = m ? (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent - m.actualBoundingBoxAscent) / 200 : 0;
  return Math.abs(drop) < .3 ? drop : 0;
}

// ---- Drawing ----

/** The ring's line: its track, the filled part and, while a finger can turn it, a knob where the minutes end. */
function RingLine({ ring, share, knob }: { ring: Ring; share: number; knob: number | null }) {
  const { w, h, line } = ring, r = (h - line) / 2, low = h - line / 2, high = line / 2, at = knob === null ? null : pointOn(ring, knob);
  const path = `M${w / 2} ${high}H${w - h / 2}A${r} ${r} 0 0 1 ${w - h / 2} ${low}H${h / 2}A${r} ${r} 0 0 1 ${h / 2} ${high}Z`;
  return <svg viewBox={`0 0 ${w} ${h}`} fill="none" strokeWidth={line} strokeLinecap="round" aria-hidden="true">
    <path className="timer-track" d={path} />
    {share > .004 && <path className="timer-fill" d={path} pathLength={1} strokeDasharray={`${Math.min(1, share)} 2`} />}
    {at && <circle className="timer-knob" cx={at.x} cy={at.y} r={line / 2 + Math.min(3.5, line * .4)} />}
  </svg>;
}

/** A control's name: with what it shows, or voice control does not find it. */
const nameWith = (name: string, shown?: string) => !shown || name.toLocaleLowerCase().includes(shown.toLocaleLowerCase()) ? name : `${shown}, ${name}`;

function TimerButton({ item, box, gap, main }: { item: Key; box: KeyBox; gap: number; main: boolean }) {
  const Icon = item.icon, shown = box.wording < 0 ? undefined : item.also ? item.label?.[0] : item.label?.[box.wording], name = item.name ?? item.label?.[0];
  // The hit area takes half of the gap on every side (a see-through border, timerDirect.css).
  return <button type="button" data-main={main || undefined} data-look={box.look} aria-label={name && nameWith(name, shown)} title={name && !shown ? name : undefined}
    aria-pressed={item.pressed} aria-haspopup={item.opens ? "dialog" : undefined} disabled={item.disabled} onClick={item.press}
    style={{ left: box.x - gap / 2, top: box.y - gap / 2, width: box.w + gap, height: box.h + gap, borderWidth: gap / 2, borderRadius: cornerOf(box.h) + gap / 2, fontSize: box.font || undefined }}>
    {item.number ? <><b>{item.number[0]}</b>{" "}<small style={{ fontSize: box.small }}>{item.number[1]}</small></>
      : <>{Icon && <Icon size={box.icon} aria-hidden="true" />}{shown && <span>{shown}</span>}</>}
  </button>;
}

/** The timer in the room it has. */
function Stage({ phase, time, share, lines, brief, said, keys, dial, onAll, extra = false, all = false }: StageProps) {
  const root = useRef<HTMLDivElement>(null), id = useId(), room = useRoom(root);
  const em = useMemo(() => emOf(room.font), [room.font]);
  const words = (key: Key): KeyWords => key.number ? { number: key.number } : { label: key.also && em(key.also, "label") > em(key.label![0], "label") ? [key.also] : key.label };
  const asks = JSON.stringify({ idle: keys.idle.map(words), busy: keys.busy.map(words), end: keys.end && words(keys.end) });
  const plan = useMemo(() => (box: TimerBox) => timerLayout(box, JSON.parse(asks) as TimerWords, em, all), [asks, em, all]);
  const full = useMemo(() => plan(room), [plan, room]);
  // The hint has a row of its own, where the timer keeps its look above it and the text its width.
  const hint = useOnceHint(TIMER_DIAL_HINT, !!dial?.allowed && phase === "ready"), hintText = t("Minuten am Ring einstellen");
  const lower = useMemo(() => hint.visible ? plan({ ...room, height: room.height - FINGER }) : null, [hint.visible, plan, room]);
  const hinted = lower?.keys && lower.form === full.form && lower.level === full.level && lower.size >= full.size * .8
    && em(hintText, "line") * 12 * room.scale + 44 <= room.width - 2 * full.pad;
  const layout = hinted ? lower : full, card = !layout.keys, ringing = phase === "ringing";
  const alarm = ringing && keys.end ? layout.end : null, ring = alarm?.ring ?? layout.ring, area = alarm ?? layout.keys;

  const main = phase === "ready" ? keys.idle[0] : ringing && keys.end ? keys.end : keys.busy[0];
  const more = extra || layout.level < (keys.idle.length > 6 ? 4 : 3) ? onAll : undefined;
  const turns = card ? undefined : dial;
  const gesture = useDirectGesture({
    onTap: main.press, onLongPress: more,
    drag: turns && phase === "ready" ? { axis: "angle", turn: TURN, value: turns.value, min: turns.min, max: turns.max, step: turns.step, label: turns.label,
      valueText: (value) => t("{value} Minuten", { value }), onChange: () => undefined,
      onCommit: (minutes) => { if (turns.allowed) dismissHint(TIMER_DIAL_HINT); turns.set(minutes); } } : undefined,
  });
  // A small card that rings says what the tap does, in the place of a time that is over.
  const ends = card && ringing ? keys.end?.label?.at(-1) : undefined;
  const turned = gesture.dragValue, shown = ends ?? (turned !== null && dial ? dial.clock(turned * 60) : time);

  // The time keeps the size of four digits when it gets shorter.
  const digits = ends ?? (shown.length < 5 ? "00:00" : shown.replace(/\d/g, "0")), under = card ? brief : lines;
  const asked = JSON.stringify(under.map(({ texts, icon, cut, signs }) => ({ texts, icon, cut, icons: signs?.length })));
  const face = useMemo(() => timerFace(ring, digits, JSON.parse(asked) as FaceLine[], room.scale, em, ends ? SMALLEST : undefined), [ring, digits, asked, room.scale, em, ends]);
  const inner = <>
    <strong id={`${id}-time`} aria-live="off" style={{ fontSize: face.time, translate: `0 ${(-digitDrop(room.font) * face.time).toFixed(2)}px` }}>{shown}</strong>
    {face.lines.map(({ wording, width }, i) => {
      const line = under[i], text = line.texts[wording], signs = wording >= (line.icon ?? Infinity) ? line.signs ?? [] : [];
      return <span key={i} className="timer-line" aria-hidden="true" style={{ fontSize: face.text, maxWidth: width, gap: `${SPACE}em`, marginTop: i ? undefined : face.gap }}>
        {signs.map((Sign, n) => <Sign key={n} size={face.text * ICON} />)}{text && <span>{text}</span>}
      </span>;
    })}
  </>;

  // The whole card where it is the button, and while the alarm rings; else the ring.
  const surface = gesture.surface, whole = card || ringing;
  const knob = turns && phase === "ready" ? (turned ?? turns.value) / TURN : null;
  const minutes = turns && (gesture.slider ?? { role: "slider" as const, tabIndex: -1, "aria-label": turns.label, "aria-valuemin": turns.min, "aria-valuemax": turns.max,
    "aria-valuenow": turns.value, "aria-valuetext": t("{value} Minuten", { value: turns.value }), "aria-disabled": true as const });
  const state = phase === "ready" ? "idle" : "busy", spots = alarm ? [alarm.key] : layout.keys?.[state] ?? [], buttons = alarm ? [keys.end!] : picks(layout.level, state, keys[state]);
  return <div ref={root} className="timer-stage" data-form={layout.form} data-phase={phase} data-turning={turned !== null || undefined} {...(whole ? surface : {})}
    style={{ ...(whole ? surface.style : {}), padding: layout.pad, paddingBottom: hinted ? layout.pad + FINGER : layout.pad, gap: layout.apart }}>
    <div className="timer-ring" {...(whole ? {} : surface)} style={{ ...(whole ? {} : surface.style), width: ring.w, height: ring.h }}>
      <RingLine ring={ring} share={turned !== null ? turned / TURN : share} knob={knob} />
      {minutes && <div className="timer-dial" {...minutes} />}
      {card ? <button type="button" className="timer-middle" style={{ inset: -layout.pad }} aria-label={nameWith(main.name ?? main.label?.[0] ?? "", ends)}
        aria-describedby={ends ? `${id}-state` : `${id}-time ${id}-state`} onClick={gesture.button.onClick} onContextMenu={gesture.button.onContextMenu}>{inner}</button>
        : <div className="timer-middle">{inner}</div>}
    </div>
    {area && <div className="timer-keys" style={{ width: area.w, height: area.h }}>
      {spots.map((box, i) => <TimerButton key={i} item={buttons[i]} box={box} gap={layout.keys!.gap} main={i === 0} />)}
    </div>}
    <span id={`${id}-state`} className="sr-only" role={ringing ? "alert" : undefined}>{said}</span>
    {more && <button type="button" className="timer-all" aria-haspopup="dialog" onClick={more}>{t("Alle Timer-Funktionen")}</button>}
    {hinted && <div className="timer-hint"><HintChip short={hintText} text={t("Dreh am Ring, um die Minuten zu stellen.")} onDismiss={hint.dismiss} /></div>}
  </div>;
}

/** The timer and, held or asked for, the sheet with all its functions. */
function DeviceTimer({ title, icon, extra, ...stage }: Omit<StageProps, "onAll" | "extra" | "all"> & { title: string; icon: ReactNode; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  // Started from the sheet: back to the card. (After the phase: the picker for an own length over it is closed by then.)
  const before = useRef(stage.phase);
  const changed = useEffectEvent((phase: Phase) => {
    if (before.current === "ready" && phase === "running") setOpen(false);
    before.current = phase;
  });
  useEffect(() => { changed(stage.phase); }, [stage.phase]);
  return <>
    <Stage {...stage} onAll={() => setOpen(true)} extra={!!extra} />
    {open && <WidgetSheet title={title} icon={icon} className="timer-sheet" onClose={() => setOpen(false)}>
      <div className="timer-sheet-stage"><Stage {...stage} dial={undefined} all /></div>
      {extra}
    </WidgetSheet>}
  </>;
}

const spoken = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(", ");
/** The name a person gave the card is a line of its own; without one the timer says what it is. */
const named = (name?: string): Line[] => name ? [{ texts: [name], cut: true }] : [];
const minuteKeys = (list: readonly number[], press: (minutes: number) => () => void, set?: number): Key[] =>
  list.map((n) => ({ number: [set === undefined ? `+${n}` : `${n}`, t("min")], pressed: set === undefined ? undefined : n === set, press: press(n) }));

// ---- The kitchen timer ----

export interface KitchenTimerDirectProps {
  name?: string;
  timer: KitchenTimer;
  left: number;
  alarm: boolean;
  clock: (seconds: number) => string;
  /** Its commands (extraWidgets.tsx TimerWidget). `end`: the alarm. */
  act: { start: () => void; pause: () => void; more: (minutes: number) => void; reset: () => void; set: (minutes: number) => void; own: () => void; end: () => void };
}

export function KitchenTimerDirect({ name, timer, left, alarm, clock, act }: KitchenTimerDirectProps) {
  const { allowed, guard, open } = useGuard("pcControl", "timer.start"), { duration } = timer;
  const running = timer.end !== null, phase: Phase = alarm && !(running && left > 0) ? "ringing" : running ? "running" : left < duration ? "paused" : "ready";
  // Whoever ended the alarm: the tap meant for it must not start the timer again.
  const before = useRef(phase), ended = useRef(-Infinity);
  useLayoutEffect(() => { if (before.current === "ringing" && phase !== "ringing") ended.current = performance.now(); before.current = phase; }, [phase]);
  const start = guard(() => { if (performance.now() - ended.current > CALM_MS) act.start(); });
  // The turned minutes stay until the PC has them.
  const [turned, setTurned] = useState<{ from: number; minutes: number } | null>(null);
  const waiting = turned?.from === duration && phase === "ready" ? turned.minutes : null;
  const set = (minutes: number) => guard(() => {
    const mine = { from: duration, minutes };
    setTurned(mine);
    window.setTimeout(() => setTurned((now) => now === mine ? null : now), 2000);
    act.set(minutes);
  });
  const minutes = waiting ?? Math.max(1, Math.round(duration / 60)), length = waiting === null ? duration : waiting * 60;
  const ends = timer.end === null ? "" : timeOfDay(hereAt(timer.end)), rings = t("Klingelt um {time}", { time: ends });
  const quiet: Line[] = timer.dndSet ? [{ texts: [t("Nicht stören"), ""], icon: 0, signs: [BellOff] }] : [];
  const over = t("Abgelaufen"), paused = t("Pausiert");
  const lines = [...named(name), ...(phase === "ringing" ? [{ texts: [over] }] : phase === "paused" ? [{ texts: [paused] }]
    : phase === "running" ? [{ texts: [rings, ends], icon: 1, signs: [Bell] }, ...quiet] : name ? [] : [{ texts: [t("Timer")] }])];
  const state = phase === "ringing" ? over : phase === "paused" ? paused : phase === "running" ? spoken(timer.dndSet ? t("Läuft · Nicht stören") : t("Läuft"), rings)
    : length % 60 ? ownWords(length) : t("{value} Minuten", { value: length / 60 });
  const goesOn = phase === "paused";
  return <DeviceTimer title={name || t("Timer")} icon={<Timer size={22} />} phase={phase} time={clock(phase === "ringing" ? 0 : phase === "ready" ? length : left)}
    share={phase === "ringing" ? 1 : phase === "ready" ? length / 60 / TURN : left / Math.max(1, duration)} said={spoken(name, state)}
    lines={lines} brief={[...named(name), { texts: [""], icon: 0, signs: [phase === "ringing" ? BellOff : phase === "running" ? Pause : Play] }]}
    dial={{ label: t("Timer-Minuten"), value: minutes, min: 1, max: minutes > 120 ? Math.min(24 * 60, minutes + 60) : 120, clock, allowed, set: (value) => set(value)() }}
    keys={{
      idle: [{ icon: Play, label: [t("Starten")], name: t("Timer starten"), press: start }, { icon: Timer, label: [t("Eigene Zeit")], opens: true, press: open(act.own) },
        ...minuteKeys([5, 15, 25, 45], set, length / 60)],
      busy: [{ icon: goesOn ? Play : Pause, label: [goesOn ? t("Fortsetzen") : t("Pause")], also: goesOn ? t("Pause") : t("Fortsetzen"), name: goesOn ? t("Timer fortsetzen") : undefined, press: goesOn ? start : guard(act.pause) },
        ...minuteKeys([1], (n) => guard(() => act.more(n))), { icon: RotateCcw, label: [t("Zurücksetzen")], press: guard(act.reset) },
        ...minuteKeys([1, 5, 10, 15], (n) => guard(() => act.more(n)))],
      end: { icon: BellOff, label: [t("Alarm beenden"), t("Alarm aus")], press: act.end },
    }} />;
}

// ---- The music sleep timer ----

const sleepClock = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds)), h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

/** The chosen minutes stay on this page only: nothing is sent for them, Start sends them. */
export function SleepTimerDirect({ name }: { name?: string }) {
  const { run, worked } = useDeckActions(), { sleepTimer, media } = useSnapshotOf("sleepTimer", "media");
  const { allowed, guard, open } = useGuard("control", "sleep.start");
  const left = useSleepLeft(), [fade] = useSleepFade(), [minutes, setMinutes] = useState(30), [own, setOwn] = useState(false), [recent, remember] = useSleepRecent();
  const on = sleepTimer?.active && left !== null ? sleepTimer : null, phase: Phase = !on ? "ready" : on.paused ? "paused" : "running";
  const start = async (length: number) => {
    if (await run("sleep.start", { mode: "time", minutes: length, fade })) worked(t("Die Musik stoppt in {n} Minuten.", { n: length }));
  };
  const track = async () => { if (await run("sleep.start", { mode: "track", minutes: 0, fade })) worked(t("Die Musik stoppt nach diesem Titel.")); };
  const command = (method: "sleep.pause" | "sleep.resume" | "sleep.cancel") => guard(() => void run(method));
  const longer = (n: number) => guard(() => void run("sleep.extend", { minutes: n }));
  // "Eigene Zeit": hours and minutes beyond the ring's range, with the fade-out; the length starts the timer at once.
  const startOwn = (seconds: number) => {
    setOwn(false);
    if (hostRole() !== "remote") return; // the device centre's preview shows the picker and never sends
    remember(seconds);
    void start(seconds / 60);
  };
  const after = [t("Nach diesem Titel"), t("Titelende")], ends = on?.endsAt ? timeOfDay(hereAt(on.endsAt)) : "", stops = t("Stoppt um {time}", { time: ends }), what = t("Sleep-Timer");
  const byTrack = on?.mode === "track", paused = phase === "paused", softer = t("Wird leiser …");
  const line: Line = paused ? { texts: [t("Pausiert")] } : on?.fading ? { texts: [softer] } : byTrack ? { texts: after } : on ? { texts: ends ? [stops, ends] : [t("Läuft")] } : { texts: name ? [""] : [what, ""] };
  const state = !on ? t("{value} Minuten", { value: minutes }) : paused ? t("Pausiert") : spoken(t("Läuft"), on.fading ? softer : byTrack ? on.estimated ? t("Nach diesem Titel (bis zu 1 Std., Länge unbekannt)") : after[0] : ends && stops);
  const trackKey: Key = { icon: Music2, label: after, pressed: on ? byTrack : undefined, disabled: !media?.available || !media.playing, press: guard(() => void track()) };
  return <>
    <DeviceTimer title={name || what} icon={<MoonStar size={22} />} phase={phase} time={sleepClock(on ? left ?? 0 : minutes * 60)}
      share={on ? (left ?? 0) / Math.max(1, on.total) : minutes / TURN} said={spoken(name, what, state)}
      lines={[...named(name), { ...line, icon: 0, signs: [on?.fading && !paused ? Volume1 : MoonStar] }]} brief={[...named(name), { texts: [""], icon: 0, signs: [MoonStar, phase === "running" ? Pause : Play] }]}
      dial={{ label: t("Sleep-Timer-Minuten"), value: minutes, min: 5, max: 180, step: 5, clock: sleepClock, allowed, set: setMinutes }}
      extra={<SleepFade hint />}
      keys={{
        idle: [{ icon: Play, label: [t("Starten")], name: t("Sleep-Timer {n} Minuten starten", { n: minutes }), press: guard(() => void start(minutes)) },
          { icon: Timer, label: [t("Eigene Zeit")], opens: true, press: open(() => setOwn(true)) }, ...minuteKeys([15, 30, 45, 60], (n) => () => setMinutes(n), minutes), trackKey],
        busy: [{ icon: paused ? Play : Pause, label: [paused ? t("Fortsetzen") : t("Pause")], also: paused ? t("Pause") : t("Fortsetzen"), name: paused ? t("Sleep-Timer fortsetzen") : t("Sleep-Timer anhalten"), press: command(paused ? "sleep.resume" : "sleep.pause") },
          ...minuteKeys([10], longer), { icon: Square, label: [tIn("timer", "Beenden")], name: t("Sleep-Timer beenden"), press: command("sleep.cancel") },
          ...minuteKeys([5, 10, 15, 30], longer), trackKey],
      }} />
    {own && <OwnDuration title={t("Eigene Zeit")} subtitle={t("Wie lange soll die Musik noch laufen?")} fields="hm" max={OWN_MAX_SLEEP_SECONDS} initial={minutes * 60}
      recent={recent} startLabel={t("Starten")} onStart={startOwn} onClose={() => setOwn(false)} extra={<SleepFade hint />} />}
  </>;
}
