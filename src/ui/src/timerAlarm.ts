// The timer widgets' state and their alarm. The alarm is watched app-wide (useTimerAlarms in App.tsx, mounted for the
// whole session), so a timer reports when it runs out even while its widget is not shown: another view, another page,
// a widget left out in portrait (until 0.26 the check lived in the widget, and the alarm came only on return). The
// widget only shows the state. Kept in localStorage per widget (pruned with deleted widgets, widgetStorage.ts).
import { useEffect } from "react";
import { useDeckActions, useProfile } from "./DeckContext";
import { allPages } from "./deviceLayouts";
import { t } from "./i18n";
import { localWritesAllowed } from "./localWrites";
import { hostRole } from "./transport";
import type { Profile } from "./types";

export type TimerState = { duration: number; end: number | null; remaining: number; dndSet: boolean };
export const timerKey = (id: string) => `emberdeck-timer-${id}`;
const fresh = (): TimerState => ({ duration: 25 * 60, end: null, remaining: 25 * 60, dndSet: false });

export function loadTimer(id: string): TimerState {
  try { const v = JSON.parse(localStorage.getItem(timerKey(id)) ?? "null"); if (v && typeof v.duration === "number") return v; } catch { /* storage unavailable */ }
  return fresh();
}

const listeners = new Set<(id: string) => void>();
/** Saves a timer and tells the widget and the alarm about it. The device center's preview shows the panel's timers and
 * never saves them (it shares the panel's storage). */
export function saveTimer(id: string, state: TimerState) {
  if (localWritesAllowed()) try { localStorage.setItem(timerKey(id), JSON.stringify(state)); } catch { /* storage unavailable: this session only */ }
  listeners.forEach((listener) => listener(id));
}
export function subscribeTimers(listener: (id: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Ids of the timer widgets on every page of every view. */
export const timerIds = (profile: Profile): string[] =>
  allPages(profile).flatMap((page) => page.widgets.filter((w) => w.kind === "timer").map((w) => w.id));

export type FinishedTimer = { id: string; duration: number; dndSet: boolean };
/** Timers that ran out by `now`. Each is stopped and reset in storage at once, which is the mark that it has
 * reported: it can never report twice. In the device center's preview none: the panel reports its timers. */
export function finishTimers(ids: string[], now: number): FinishedTimer[] {
  const finished: FinishedTimer[] = [];
  if (!localWritesAllowed()) return finished;
  for (const id of ids) {
    const state = loadTimer(id);
    if (state.end === null || state.end > now) continue;
    finished.push({ id, duration: state.duration, dndSet: state.dndSet });
    saveTimer(id, { ...state, end: null, remaining: state.duration, dndSet: false });
  }
  return finished;
}

/** Milliseconds until the next running timer runs out; null while none runs. */
export function nextTimerEnd(ids: string[], now: number): number | null {
  const ends = ids.map((id) => loadTimer(id).end).filter((end): end is number => end !== null);
  return ends.length ? Math.max(0, Math.min(...ends) - now) : null;
}

/** Watches the timers of the profile while the app runs: the notification and the end of "Nicht stören" come once,
 * on time, whatever is on screen. No timer running: no wake-ups at all. */
export function useTimerAlarms() {
  const profile = useProfile();
  const { update, run } = useDeckActions();
  const ids = timerIds(profile).join("\n");
  useEffect(() => {
    const list = ids ? ids.split("\n") : [];
    // The kitchen timer rings on the PC (a phone shows it as pc-only, remote/remoteSupport.ts).
    if (!list.length || hostRole() !== "panel") return;
    let timer = 0, checking = false;
    const check = () => {
      if (checking) return;
      checking = true;
      window.clearTimeout(timer);
      try {
        const now = Date.now();
        for (const done of finishTimers(list, now)) {
          if (done.dndSet) update((p) => { p.settings.dnd = false; }, { history: false });
          void run("notification.add", { id: `timer-${done.id}-${now}`, source: "Timer", title: t("Timer abgelaufen"), message: t("{value} Minuten sind um.", { value: Math.round(done.duration / 60) }) });
        }
        // Planned for the next end, but at least once a minute while one runs (a hidden window may delay a long wait).
        const next = nextTimerEnd(list, Date.now());
        if (next !== null) timer = window.setTimeout(check, Math.min(next + 20, 60_000));
      } finally { checking = false; }
    };
    check();
    const unsubscribe = subscribeTimers((id) => { if (list.includes(id)) check(); });
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [ids, update, run]);
}
