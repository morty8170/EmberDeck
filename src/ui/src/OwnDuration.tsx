// "Eigene Zeit": the picker for an own length of the kitchen timer (hours, minutes, seconds), of the music sleep timer
// (hours, minutes) and of a clip (minutes, seconds; capture/ClipLengths.tsx). Each field is typed (a number keyboard on a phone) or stepped with − and + (touch targets of 44 px and
// more); the stepping carries (55 s + 5 s = 1 min). Below it the last own lengths, one tap starts one. Start begins the timer
// with the length, Escape or "Abbrechen" leave it unchanged. The PC shows it as a dialog, a phone or tablet as a sheet
// (widgets/sheet/WidgetSheet.tsx); the text and the controls are the same. Start and Abbrechen stay in view at every size
// (the body scrolls, the buttons do not); wide dialogs put the fields left and the history right. Invented values only in tests.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, Clock3, Minus, Play, Plus, Timer } from "lucide-react";
import { Dialog } from "./dialogs/Dialog";
import { t } from "./i18n";
import { hostRole } from "./transport";
import { WidgetSheet } from "./widgets/sheet/WidgetSheet";
import { digitsOf, OWN_FIELD_LENGTH, ownClock, ownProblem, ownWords, secondsOf, stepped, textOf, wordsFit, type OwnField, type OwnText } from "./ownLength";
import "./ownDuration.css";

export interface OwnDurationProps {
  /** Window title and the line under it (German source; the caller says kitchen timer or sleep timer). */
  title: string;
  subtitle?: string;
  /** The fields shown: "hms" (kitchen timer), "hm" (sleep timer: whole minutes) or "ms" (a clip). */
  fields?: "hms" | "hm" | "ms";
  /** The longest length in seconds, and the shortest. */
  max: number;
  min?: number;
  /** What is said below and above them, where it is not the timers' own. */
  limits?: { short: string; long: string };
  /** What the fields start with (seconds). */
  initial: number;
  /** The last own lengths in seconds, the newest first; missing: nothing remembers them. */
  recent?: readonly number[];
  /** The Start button's name (it starts the timer with the length). */
  startLabel: string;
  /** The length is only taken over, nothing starts: a check mark instead of the play symbol. */
  takes?: boolean;
  /** A length was chosen: typed, stepped or from the history. The caller starts and closes. */
  onStart: (seconds: number) => void;
  onClose: () => void;
  /** Another setting that belongs to this start (the sleep timer's fade-out), shown above the history. */
  extra?: ReactNode;
}

/** One chip of the history: the clock always, the length in words only where it fits in full (never "1 Min 1…"); the
 *  button's accessible name carries both either way. Measured against the chip's own width, so a narrow grid cell
 *  (800 x 480, phone sheet) shows the clock alone and a roomy one both. */
function RecentChip({ seconds, onStart }: { seconds: number; onStart: (seconds: number) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [showWords, setShowWords] = useState(true);
  useLayoutEffect(() => {
    const element = button.current;
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element);
      const inner = element.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
      const parts = Array.from(element.children, (child) => child.getBoundingClientRect().width); // the icon is an SVG: no offsetWidth
      setShowWords(wordsFit(inner, parts, parseFloat(style.columnGap) || 0));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [seconds]);
  return <button ref={button} type="button" className="own-recent-button" aria-label={t("{time} starten", { time: `${ownClock(seconds)}, ${ownWords(seconds)}` })} onClick={() => onStart(seconds)}>
    <Clock3 size={18} aria-hidden="true" /><strong>{ownClock(seconds)}</strong><span data-hidden={showWords ? undefined : ""} aria-hidden={showWords ? undefined : true}>{ownWords(seconds)}</span>
  </button>;
}

const FIELD_NAME: Record<OwnField, () => string> = { h: () => t("Stunden"), m: () => t("Minuten"), s: () => t("Sekunden") };
const FIELD_SHORT: Record<OwnField, () => string> = { h: () => t("Std"), m: () => t("Min"), s: () => t("Sek") };

export function OwnDuration({ title, subtitle, fields = "hms", max, min = 1, limits, initial, recent, startLabel, takes = false, onStart, onClose, extra }: OwnDurationProps) {
  const [text, setText] = useState<OwnText>(() => textOf(Math.min(max, Math.max(0, initial))));
  const total = secondsOf(text) - (fields === "hm" ? Number(text.s) || 0 : 0);
  const problem = ownProblem(total, max, min);
  const shown = [...fields] as OwnField[];
  const ids = { h: useId(), m: useId(), s: useId() };
  const noteId = useId();
  const minutes = useRef<HTMLInputElement>(null);
  // On the PC the cursor is in the minutes ready to type; a phone keeps its keyboard away until a field is touched.
  useEffect(() => { if (hostRole() === "panel") { minutes.current?.focus(); minutes.current?.select(); } }, []);
  const set = (next: OwnText) => setText(fields === "hm" ? { ...next, s: "0" } : next);
  const step = (field: OwnField, direction: 1 | -1) => set(textOf(stepped(total, field, direction, max)));
  /** What stands there is carried into hours, minutes and seconds once a field is left (90 minutes become 1 h 30 min). */
  const settle = () => { if (!problem) set(textOf(total)); };
  const go = () => { if (!problem) onStart(total); };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") { event.preventDefault(); go(); }
    // Arrow keys step the field they are in; the number keyboard of a phone has none.
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); step(event.currentTarget.dataset.field as OwnField, event.key === "ArrowUp" ? 1 : -1); }
  };
  const body = <div className="own-duration">
    <div className="own-scroll">
    <div className="own-main">
    <div className="own-fields" role="group" aria-label={title}>
      {shown.map((field) => <div key={field} className="own-field">
        <button type="button" className="own-step" aria-label={t("{label} erhöhen", { label: FIELD_NAME[field]() })} disabled={total >= max} onClick={() => step(field, 1)}><Plus size={22} aria-hidden="true" /></button>
        <input ref={field === "m" ? minutes : undefined} id={ids[field]} data-field={field} className="own-input" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
          maxLength={OWN_FIELD_LENGTH[field]} value={text[field]} aria-label={FIELD_NAME[field]()} aria-invalid={problem !== null || undefined} aria-describedby={noteId}
          onChange={(event) => set({ ...text, [field]: digitsOf(event.target.value, field) })} onFocus={(event) => event.currentTarget.select()} onBlur={settle} onKeyDown={keys} />
        <label className="own-unit" htmlFor={ids[field]}>{FIELD_SHORT[field]()}</label>
        <button type="button" className="own-step" aria-label={t("{label} verringern", { label: FIELD_NAME[field]() })} disabled={total <= 0} onClick={() => step(field, -1)}><Minus size={22} aria-hidden="true" /></button>
      </div>)}
    </div>
    <p id={noteId} className="own-note" role={problem ? "alert" : "status"} data-problem={problem || undefined}>
      {problem === "zero" ? limits?.short ?? t("Stelle mindestens eine Sekunde ein.")
        : problem === "toolong" ? limits?.long ?? (fields === "hm" ? t("Höchstens 12 Stunden.") : t("Höchstens 24 Stunden."))
          : t("Dauer: {time}", { time: ownWords(total) })}
    </p>
    </div>
    {(extra || recent) && <div className="own-side">
    {extra}
    {recent && <section className="own-recent" aria-labelledby={`${noteId}-recent`}>
      <h3 id={`${noteId}-recent`}>{t("Zuletzt benutzt")}</h3>
      {recent.length ? <ul>{recent.map((seconds) => <li key={seconds}><RecentChip seconds={seconds} onStart={onStart} /></li>)}</ul>
        : <p className="own-empty">{t("Hier erscheinen deine letzten eigenen Zeiten.")}</p>}
    </section>}
    </div>}
    </div>
    <div className="own-actions">
      <button type="button" className="secondary-button" onClick={onClose}>{t("Abbrechen")}</button>
      <button type="button" className="primary-button" disabled={problem !== null} onClick={go}>{takes ? <Check size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}{startLabel}</button>
    </div>
  </div>;
  // A phone or tablet (and the device centre's preview of one): a sheet from the bottom; the PC: a dialog.
  return hostRole() === "panel"
    ? <Dialog title={title} subtitle={subtitle} icon={<Timer size={22} />} className="own-duration-dialog" onClose={onClose}>{body}</Dialog>
    : <WidgetSheet title={title} subtitle={subtitle} icon={<Timer size={22} />} className="own-duration-sheet" onClose={onClose}>{body}</WidgetSheet>;
}
