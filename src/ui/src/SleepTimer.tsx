// Music sleep timer: pauses whatever plays through the Windows media controls after a while (Spotify, browsers, media
// players), optionally with a slow fade-out. The timer itself runs in the host (SleepTimerService), so it keeps going
// when the interface is reloaded; this file only shows and steers it.
import { useEffect, useRef, useState } from "react";
import { Moon, MoonStar, Pause, Play, Plus, Square, Timer, Volume1 } from "lucide-react";
import { useDeckActions, useSnapshotOf } from "./DeckContext";
import { Dialog, Toggle } from "./dialogs";
import { useElementSize, useStoredState } from "./featureHooks";
import { locale, t } from "./i18n";
import { lazyPart } from "./lazyPart";
import { MAX_RECENT, rememberOwn } from "./kitchenTimer";
import { OWN_MAX_SLEEP_SECONDS } from "./ownLength";
import { useControlStyle } from "./widgets/direct/controlStyle";

/** What the sleep timer's normal controls need in a card on a device (the kitchen timer's value, extraWidgets.tsx
 * timerNormalSize); below it, and on a phone by default, its ring is a dial (lane L9t). */
const sleepNormalSize = { width: 184, height: 51 } as const;
/** The dial (widgets/TimerDirect.tsx): loaded only on a device that uses it, never on the panel. */
/** The picker for an own length (OwnDuration.tsx): loaded when first opened. */
const OwnDuration = lazyPart(() => import("./OwnDuration").then((m) => m.OwnDuration));
const SleepDial = lazyPart(() => import("./widgets/TimerDirect").then((m) => m.SleepDial), { frame: () => null });

const presets = [15, 30, 45, 60, 90] as const;
const clock = (s: number) => {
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
export function SleepTimerPanel({ compact = false }: { compact?: boolean }) {
  const { run, toast } = useDeckActions();
  const snapshot = useSnapshotOf("media", "sleepTimer");
  const state = snapshot.sleepTimer;
  const left = useSleepLeft();
  const [fade, setFade] = useStoredState("emberdeck-sleep-fade", 60);
  const [own, setOwn] = useState(false);
  const [recent, remember] = useSleepRecent();
  const media = snapshot.media?.available ? snapshot.media : undefined;
  const start = async (mode: "time" | "track", minutes = 0) => {
    const result = await run("sleep.start", { mode, minutes, fade });
    if (result) toast(mode === "track" ? t("Die Musik stoppt nach diesem Titel.") : t("Die Musik stoppt in {n} Minuten.", { n: minutes }));
  };
  // "Eigene Zeit": hours and minutes, the last own lengths one tap away; the length starts the timer at once.
  const startOwn = (seconds: number) => { setOwn(false); remember(seconds); void start("time", seconds / 60); };
  const picker = own && <OwnDuration title={t("Eigene Zeit")} subtitle={t("Wie lange soll die Musik noch laufen?")} fields="hm" max={OWN_MAX_SLEEP_SECONDS}
    initial={30 * 60} recent={recent} startLabel={t("Starten")} onStart={startOwn} onClose={() => setOwn(false)} />;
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
      <button disabled={!media?.playing} onClick={() => void start("track")}>{t("Nach diesem Titel")}</button>
    </div>
    <button className="secondary-button sleep-own" aria-haspopup="dialog" onClick={() => setOwn(true)}><Timer size={16} aria-hidden="true" />{t("Eigene Zeit")}</button>
    {picker}
    {!compact && <div className="sleep-options">
      <Toggle label={t("Langsam leiser werden")} detail={t("In der letzten Minute wird die Musik leiser; danach stellt EmberDeck die Lautstärke wieder her.")}
        checked={fade > 0} onChange={(on) => setFade(on ? 60 : 0)} />
    </div>}
  </div>;
}

/** The timer widget in "sleep" mode. Very small cards show the time left (or one start button) and open the rest. */
export function SleepTimerWidget() {
  const { run, toast } = useDeckActions();
  const left = useSleepLeft();
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  const [open, setOpen] = useState(false);
  const direct = useControlStyle("timer", root, sleepNormalSize) === "direct";
  // The same root element in every variant (one <div>), so the size above keeps following it.
  if (direct) return <div ref={root} className="timer-direct"><SleepDial /></div>;
  const tiny = size.height > 0 && (size.height < 150 || size.width < 200);
  // Below 160 px there is no room for two touch-sized buttons: one button that opens the choice.
  const single = size.width > 0 && size.width < 160;
  const dialog = open && <Dialog title={t("Sleep-Timer")} subtitle={t("Pausiert die Musik nach einer Weile")} icon={<Moon size={22} />} onClose={() => setOpen(false)}><SleepTimerPanel /></Dialog>;
  if (tiny) return <div ref={root} className="sleep-widget tiny">
    {left !== null ? <button className="sleep-tiny on" onClick={() => setOpen(true)} aria-label={t("Sleep-Timer: noch {time}", { time: clock(left) })}><MoonStar size={22} /><strong>{clock(left)}</strong></button>
      : single ? <button className="sleep-tiny" onClick={() => setOpen(true)} aria-label={t("Sleep-Timer")}><Moon size={22} /><Plus size={16} /></button>
      : <button className="sleep-tiny" onClick={async () => { if (await run("sleep.start", { mode: "time", minutes: 30, fade: 60 })) toast(t("Die Musik stoppt in {n} Minuten.", { n: 30 })); }}
        aria-label={t("Sleep-Timer 30 Minuten starten")}><Moon size={22} /><strong>30 {t("min")}</strong></button>}
    {!single && <button className="icon-button small sleep-more" aria-label={t("Sleep-Timer")} onClick={() => setOpen(true)}><Plus size={18} /></button>}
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
