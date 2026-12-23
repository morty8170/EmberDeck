// Music sleep timer: pauses whatever plays through the Windows media controls after a while (Spotify, browsers, media
// players), optionally with a slow fade-out. The timer itself runs in the host (SleepTimerService), so it keeps going
// when the interface is reloaded; this file only shows and steers it.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Moon, MoonStar, Pause, Play, Plus, Square, Timer, Volume1 } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "./DeckContext";
import { Dialog } from "./dialogs";
import { ChoiceChips } from "./dialogs/controls";
import { OwnTimeButton } from "./OwnTimeButton";
import { evenRow } from "./evenRow";
import { useRadioGroup } from "./radioGroup";
import { useElementSize, useStoredState } from "./featureHooks";
import { locale, t } from "./i18n";
import { inCard, lazyPart } from "./lazyPart";
import { MAX_RECENT, rememberOwn } from "./kitchenTimer";
import { OWN_MAX_SLEEP_SECONDS } from "./ownLength";
import { useControlStyle } from "./widgets/direct/controlStyle";

/** What the sleep timer's normal controls need in a card on a device, where a person asks for them (the kitchen timer's
 * are timerNormalSize, extraWidgets.tsx); its own view there fits every size (widgets/TimerDirect.tsx). */
const sleepNormalSize = { width: 184, height: 51, asked: true } as const;
/** The picker for an own length (OwnDuration.tsx): loaded when first opened. */
const OwnDuration = lazyPart(() => import("./OwnDuration").then((m) => m.OwnDuration));
/** The sleep timer of a phone or tablet: loaded only there, never on the panel. */
const SleepTimerDirect = lazyPart(() => import("./widgets/TimerDirect").then((m) => m.SleepTimerDirect), inCard);

const presets = [15, 30, 45, 60, 90] as const;
/** A length of time that runs: "4:05", from an hour on "1:04:05". */
export const clock = (s: number) => {
  const total = Math.max(0, Math.round(s));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/** The last own lengths of the sleep timer (seconds, whole minutes, the newest first, at most five), kept in this browser
 * only (a per-viewer convenience: the sleep timer itself runs in the host). Anything unreadable there is left out. */
export function useSleepRecent(): [number[], (seconds: number) => void] {
  const [stored, setStored] = useStoredState<unknown>("emberdeck-sleep-recent", []);
  const recent = Array.isArray(stored)
    ? stored.filter((s): s is number => Number.isInteger(s) && s >= 60 && s <= OWN_MAX_SLEEP_SECONDS && s % 60 === 0).slice(0, MAX_RECENT) : [];
  return [recent, (seconds) => setStored(rememberOwn(recent, seconds))];
}

/** The fade-out lengths on offer in seconds (the host takes 0–300, SleepTimerService.StartAsync). */
export const FADE_CHOICES = [0, 60, 180, 300] as const;
/** The fade-out before the end: "Aus" or 1, 3 or 5 minutes, one minute until it is changed. Kept in this browser (a
 * per-viewer convenience like the last own lengths); the host never lets it run longer than the timer itself. */
const FADE_KEY = "emberdeck-sleep-fade";
const fadeListeners = new Set<() => void>();
/** Only where the browser's storage refuses: the choice then lasts until the page is closed. */
let fadeInMemory: number | null = null;
const readFade = (): number => {
  let stored: unknown = fadeInMemory;
  try { const saved = localStorage.getItem(FADE_KEY); if (saved !== null) stored = JSON.parse(saved); } catch { /* storage unavailable */ }
  return typeof stored === "number" && Number.isFinite(stored) ? Math.min(300, Math.max(0, Math.round(stored))) : 60;
};
const subscribeFade = (listener: () => void) => { fadeListeners.add(listener); return () => { fadeListeners.delete(listener); }; };
const writeFade = (seconds: number) => {
  fadeInMemory = null;
  try { localStorage.setItem(FADE_KEY, JSON.stringify(seconds)); } catch { fadeInMemory = seconds; }
  fadeListeners.forEach((listener) => listener());
};
export function useSleepFade(): [number, (seconds: number) => void] {
  // One shared value: the choice on the card, in the picker and in the settings changes all of them at once.
  return [useSyncExternalStore(subscribeFade, readFade, () => 60), writeFade];
}
const fadeText = (seconds: number) => seconds === 0 ? t("Aus") : t("{n} Min", { n: seconds / 60 });
const fadeNote = () => t("Die Musik wird in der gewählten Zeit vor dem Ende leiser, nie länger als der Timer läuft. Danach stellt EmberDeck die Lautstärke wieder her.");

/** The same choice in the widget's settings (WidgetSettings.tsx), as chips with the explanation under them. */
export function SleepFadeSetting() {
  const [fade, setFade] = useSleepFade();
  const shown = FADE_CHOICES.reduce((best, c) => Math.abs(c - fade) < Math.abs(best - fade) ? c : best, FADE_CHOICES[0]);
  return <>
    <ChoiceChips label={t("Leiser werden")} value={shown} columns={4} options={FADE_CHOICES.map((s) => [s, fadeText(s)] as const)} onChange={setFade} />
    <p className="muted">{fadeNote()}</p>
  </>;
}

/** "Leiser werden": Aus / 1 / 3 / 5 Min, one tap each (radio group, arrow keys move). `hint` adds the line saying the fade
 * never outlasts the timer. */
export function SleepFade({ hint = false }: { hint?: boolean }) {
  const [fade, setFade] = useSleepFade();
  // A value from an older version that is not on offer shows as the nearest choice.
  const shown = FADE_CHOICES.reduce((best, c) => Math.abs(c - fade) < Math.abs(best - fade) ? c : best, FADE_CHOICES[0]);
  const radios = useRadioGroup([...FADE_CHOICES], shown);
  const note = fadeNote();
  return <div className="sleep-fade-field">
    <div className="sleep-fade" role="radiogroup" aria-label={t("Leiser werden")} title={note} onKeyDown={radios.onKeyDown}>
      <span className="sleep-fade-label" aria-hidden="true">{t("Leiser werden")}</span>
      <div className="even-row" style={evenRow(FADE_CHOICES.map(fadeText))}>
        {FADE_CHOICES.map((seconds, index) => <button key={seconds} type="button" role="radio" aria-checked={seconds === shown} tabIndex={radios.tabIndex(index)}
          onClick={() => setFade(seconds)}>{fadeText(seconds)}</button>)}
      </div>
    </div>
    {hint && <small className="sleep-fade-hint">{note}</small>}
  </div>;
}

/** Seconds left, counted down smoothly between the host's updates. */
export function useSleepLeft() {
  const snapshot = useSnapshotOf("sleepTimer");
  const state = snapshot.sleepTimer;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!state?.active || state.paused) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, [state?.active, state?.paused]);
  if (!state?.active) return null;
  return state.paused || !state.endsAt ? state.left : Math.max(0, (state.endsAt - Date.now()) / 1000);
}

/** Start choices and the running timer; used by the timer widget (sleep mode), the media view and its sheet. */
/** Starts the sleep timer with the chosen fade-out and says so. */
function useSleepStart() {
  const { run, toast } = useDeckActions();
  const [fade] = useSleepFade();
  return async (mode: "time" | "track", minutes = 0) => {
    const result = await run("sleep.start", { mode, minutes, fade });
    if (result) toast(mode === "track" ? t("Die Musik stoppt nach diesem Titel.") : t("Die Musik stoppt in {n} Minuten.", { n: minutes }));
  };
}

/** "Eigene Zeit": hours and minutes, the last own lengths one tap away, the fade-out choice; the length starts the timer at once. */
function SleepOwnPicker({ onClose }: { onClose: () => void }) {
  const start = useSleepStart();
  const [recent, remember] = useSleepRecent();
  const startOwn = (seconds: number) => { onClose(); remember(seconds); void start("time", seconds / 60); };
  return <OwnDuration title={t("Eigene Zeit")} subtitle={t("Wie lange soll die Musik noch laufen?")} fields="hm" max={OWN_MAX_SLEEP_SECONDS}
    initial={30 * 60} recent={recent} startLabel={t("Starten")} onStart={startOwn} onClose={onClose} extra={<SleepFade hint />} />;
}

export function SleepTimerPanel({ compact = false }: { compact?: boolean }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("media", "sleepTimer");
  const state = snapshot.sleepTimer;
  const left = useSleepLeft();
  const [own, setOwn] = useState(false);
  const start = useSleepStart();
  const media = snapshot.media?.available ? snapshot.media : undefined;
  const picker = own && <SleepOwnPicker onClose={() => setOwn(false)} />;
  if (state?.active && left !== null) {
    const progress = state.total > 0 ? 1 - left / state.total : 0;
    const endsAt = state.endsAt && !state.paused ? new Date(state.endsAt).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) : null;
    return <div className={`sleep-panel running ${compact ? "compact" : ""}`}>
      <div className="sleep-face" style={{ ["--progress" as string]: `${Math.round(progress * 360)}deg` }}>
        {state.fading ? <Volume1 size={20} /> : <MoonStar size={20} />}
        <strong aria-live="off">{clock(left)}</strong>
        <small>{state.paused ? t("Angehalten") : state.fading ? t("Wird leiser …") : state.mode === "track" ? (state.estimated ? t("Nach diesem Titel (bis zu 1 Std., Länge unbekannt)") : t("Nach diesem Titel")) : endsAt ? t("Stoppt um {time}", { time: endsAt }) : ""}</small>
      </div>
      <div className="sleep-actions">
        {state.paused ? <button className="play-button" aria-label={t("Sleep-Timer fortsetzen")} onClick={() => void run("sleep.resume")}><Play size={24} /></button>
          : <button className="play-button" aria-label={t("Sleep-Timer anhalten")} onClick={() => void run("sleep.pause")}><Pause size={24} /></button>}
        <button className="icon-button" aria-label={t("10 Minuten länger")} onClick={() => void run("sleep.extend", { minutes: 10 })}><Plus size={20} /><span className="sleep-plus">10</span></button>
        <button className="icon-button" aria-label={t("Sleep-Timer beenden")} onClick={() => void run("sleep.cancel")}><Square size={18} /></button>
      </div>
    </div>;
  }
  return <div className={`sleep-panel ${compact ? "compact" : ""}`}>
    <div className="sleep-intro"><Moon size={22} /><span><strong>{t("Musik-Sleep-Timer")}</strong><small>{media?.playing ? t("Pausiert die Wiedergabe nach Ablauf.") : t("Startet auch ohne laufende Musik.")}</small></span></div>
    <div className="sleep-presets">
      {presets.map((m) => <button key={m} onClick={() => void start("time", m)}>{m} {" "}{t("min")}</button>)}
      <button className="sleep-track" disabled={!media?.playing} onClick={() => void start("track")}>{t("Nach diesem Titel")}</button>
      <OwnTimeButton onOpen={() => setOwn(true)} />
    </div>
    {picker}
    <div className="sleep-options"><SleepFade hint={!compact} /></div>
  </div>;
}

/** The timer widget in "sleep" mode. Very small cards show the time left (or one start button) and open the rest. `name`: the
 * card's own title, which a device writes into the timer. */
export function SleepTimerWidget({ name }: { name?: string }) {
  const { run, toast } = useDeckActions();
  const left = useSleepLeft();
  const [fade] = useSleepFade();
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(false);
  const direct = useControlStyle("timer", root, sleepNormalSize) === "direct";
  // The same root element in every variant (one <div>), so the size above keeps following it.
  if (direct) return <div ref={root} className="timer-direct"><SleepTimerDirect name={name} /></div>;
  const tiny = size.height > 0 && (size.height < 150 || size.width < 200);
  // Below 160 px there is no room for two touch-sized buttons: one button that opens the choice.
  const single = size.width > 0 && size.width < 160;
  const dialog = open && <Dialog title={t("Sleep-Timer")} subtitle={t("Pausiert die Musik nach einer Weile")} icon={<Moon size={22} />} onClose={() => setOpen(false)}><SleepTimerPanel /></Dialog>;
  if (tiny) return <div ref={root} className="sleep-widget tiny">
    {left !== null ? <button className="sleep-tiny on" onClick={() => setOpen(true)} aria-label={t("Sleep-Timer: noch {time}", { time: clock(left) })}><MoonStar size={22} /><strong>{clock(left)}</strong></button>
      : single ? <button className="sleep-tiny" onClick={() => setOpen(true)} aria-label={t("Sleep-Timer")}><Moon size={22} /><Plus size={16} /></button>
      : <button className="sleep-tiny" onClick={async () => { if (await run("sleep.start", { mode: "time", minutes: 30, fade })) toast(t("Die Musik stoppt in {n} Minuten.", { n: 30 })); }}
        aria-label={t("Sleep-Timer 30 Minuten starten")}><Moon size={22} /><strong>30 {t("min")}</strong></button>}
    {!single && <button className="icon-button small sleep-more" aria-label={t("Sleep-Timer")} onClick={() => setOpen(true)}><Plus size={18} /></button>}
    {/* The own length is one tap away here as on the kitchen timer's small card (its round "Eigene Zeit" button). */}
    {!single && left === null && <button className="icon-button small sleep-more" aria-label={t("Eigene Zeit")} aria-haspopup="dialog" onClick={() => setOwn(true)}><Timer size={18} /></button>}
    {own && <SleepOwnPicker onClose={() => setOwn(false)} />}
    {dialog}
  </div>;
  return <div ref={root} className="sleep-widget"><SleepTimerPanel compact /></div>;
}

/** Moon button for the media view: shows the time left and opens the full sleep timer. */
export function SleepTimerButton({ className = "" }: { className?: string }) {
  const left = useSleepLeft();
  const [open, setOpen] = useState(false);
  return <>
    <button className={`sleep-button ${left !== null ? "on" : ""} ${className}`} aria-label={left !== null ? t("Sleep-Timer: noch {time}", { time: clock(left) }) : t("Sleep-Timer")} onClick={() => setOpen(true)}>
      <MoonStar size={22} />{left !== null && <span>{clock(left)}</span>}
    </button>
    {open && <Dialog title={t("Sleep-Timer")} subtitle={t("Pausiert die Musik nach einer Weile")} icon={<Moon size={22} />} onClose={() => setOpen(false)}>
      <SleepTimerPanel />
    </Dialog>}
  </>;
}
