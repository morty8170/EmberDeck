import "../locales/en-development";
// The focus timer of the Development page: a kitchen timer of the host (kitchenTimer.ts, TimerService) with a place of its own, so the
// PC, a phone and a tablet show the same one, it goes on while the page is closed and rings on the PC. "Nicht stören" is on while it
// runs and off again at its end. Large where no agent is set up, else one button beside the task.
import "./head.css";
import "./focus.css";
import { useEffect, useEffectEvent, useState } from "react";
import { Pause, Play, Square, Timer } from "lucide-react";
import { saidAt } from "../clock/clockTime";
import { useHour12 } from "../clock/useHour12";
import { useDeckActions, useProfile } from "../DeckContext";
import { hostNow } from "../hostClock";
import { t } from "../i18n";
import { focusTimer, secondsLeft, takeTimers, useKitchenTimer } from "../kitchenTimer";
import { startPolling } from "../polling";
import { useRadioGroup } from "../radioGroup";
import { hostRole } from "../transport";
import { deviceArgs } from "../widgetContext";

const lengths = [15, 25, 50] as const;
const written = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function useFocus() {
  const { run } = useDeckActions(), dndOn = useProfile().settings.dnd, timer = useKitchenTimer(focusTimer), running = timer.end !== null, paused = !running && timer.remaining < timer.duration;
  const [, tick] = useState(0), left = secondsLeft(timer, hostNow());
  // Wakes when the shown second changes, only while it runs.
  useEffect(() => {
    if (timer.end === null) return;
    const end = timer.end;
    let wake = 0;
    const plan = () => { const rest = end - hostNow(); if (rest > 0) wake = window.setTimeout(() => { tick((n) => n + 1); plan(); }, (rest % 1000 || 1000) + 5); };
    plan();
    return () => window.clearTimeout(wake);
  }, [timer.end]);
  // The PC hears every change by itself; a phone or tablet asks, seldom while nothing runs.
  const read = useEffectEvent(() => void Promise.resolve(run("timer.read", {}, { quiet: true })).then((answer) => { if (answer) takeTimers(answer, true); }));
  useEffect(() => (hostRole() === "panel" ? undefined : startPolling(() => read(), running ? 3_000 : 15_000)), [running]);
  const take = (answer: unknown) => { if (answer) takeTimers(answer); return !!answer; };
  const send = (method: "timer.pause" | "timer.reset") => void Promise.resolve(run(method, deviceArgs(focusTimer, { id: focusTimer }))).then(take);
  const resume = async () => take(await run("timer.start", deviceArgs(focusTimer, { id: focusTimer, dnd: true, dndOn })));
  const start = async (minutes: number) => { if (take(await run("timer.set", deviceArgs(focusTimer, { id: focusTimer, minutes }, ["minutes"])))) await resume(); };
  return { timer, running, paused, left, start, resume, pause: () => send("timer.pause"), end: () => send("timer.reset") };
}

/** Starts it with one tap; while it runs it says how long, and ends it. */
export function FocusButton() {
  const { running, paused, left, start, end } = useFocus();
  if (!running && !paused) return <button type="button" className="secondary-button" onClick={() => void start(25)}><Timer size={20} aria-hidden="true" />{t("25 Min. Fokus")}</button>;
  return <button type="button" className="secondary-button dev-focus-runs" aria-label={t("Fokus beenden, noch {time}", { time: written(left) })} onClick={end}><Timer size={20} aria-hidden="true" /><b>{written(left)}</b>{t("Fokus beenden")}</button>;
}

export function FocusCard() {
  const hour12 = useHour12(), { timer, running, paused, left, start, resume, pause, end } = useFocus(), [length, setLength] = useState<number>(() => lengths.find((one) => one * 60 === timer.duration) ?? 25);
  const radios = useRadioGroup(lengths.map(String), String(length)), on = running || paused;
  const sentence = timer.end !== null ? t("Bis {time}, Meldungen bleiben stumm", { time: saidAt(timer.end, hour12) }) : paused ? t("Pausiert") : t("Meldungen bleiben so lange stumm");
  return <div className="dev-focus">
    <div className="dev-card-head"><span className="dev-tile" aria-hidden="true"><Timer size={24} /></span>
      <span className="dev-card-name"><strong>{t("Fokus")}</strong><small title={sentence}>{sentence}</small></span></div>
    <strong className="dev-focus-time" role="timer">{written(on ? left : length * 60)}</strong>
    <div className="dev-focus-keys">
      {on ? <><button type="button" className="secondary-button" onClick={end}><Square size={18} aria-hidden="true" />{t("Fokus beenden")}</button>
        {running ? <button type="button" className="secondary-button dev-focus-main" onClick={pause}><Pause size={20} aria-hidden="true" />{t("Pause")}</button>
          : <button type="button" className="primary-button dev-focus-main" onClick={() => void resume()}><Play size={20} aria-hidden="true" />{t("Fortsetzen")}</button>}</>
        : <><div className="dev-lengths" role="radiogroup" aria-label={t("Länge")} onKeyDown={radios.onKeyDown}>{lengths.map((minutes, i) => <button key={minutes} type="button" role="radio" aria-checked={minutes === length} tabIndex={radios.tabIndex(i)} onClick={() => setLength(minutes)}>{t("{n} Min.", { n: minutes })}</button>)}</div>
          <button type="button" className="primary-button dev-focus-main" onClick={() => void start(length)}><Play size={20} aria-hidden="true" />{t("Starten")}</button></>}
    </div>
  </div>;
}
