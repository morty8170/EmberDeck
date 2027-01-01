// The kitchen timers on the panel (watched app-wide: useTimerAlarms in App.tsx, mounted for the whole session). Since the
// Android app plan (lane L8a) the host keeps and rings them (TimerService: the notice "Timer abgelaufen" on the PC, as the
// panel gave it until 0.30), so the panel and every phone or tablet show and change the same timer. The panel takes every
// change from the host ("timers"), keeps a copy in local storage per widget (pruned with deleted widgets,
// widgetStorage.ts) and hands it over once after EmberDeck starts ("timer.adopt"; until 0.30 the timers lived only there),
// so a timer survives a restart as before. "Nicht stören" belongs to the profile, which only the panel saves: a timer or a
// phone asks for it with the host event "dnd", and the panel switches it as an automatic change (no undo step).
import { useEffect } from "react";
import { subscribe } from "./bridge";
import { useDeckActions, useProfile } from "./DeckContext";
import { allPages } from "./deviceLayouts";
import { focusTimer, knownTimers, recentOf, takeTimers, type KitchenTimers } from "./kitchenTimer";
import { localWritesAllowed } from "./localWrites";
import { hostRole } from "./transport";
import type { Profile } from "./types";

/** `recent`: the own lengths in seconds (the picker's history), kept only when there are any. */
export type TimerState = { duration: number; end: number | null; remaining: number; dndSet: boolean; recent?: number[] };
export const timerKey = (id: string) => `emberdeck-timer-${id}`;
const fresh = (): TimerState => ({ duration: 25 * 60, end: null, remaining: 25 * 60, dndSet: false });

/** The copy kept on the panel, or null when there is none. */
export function storedTimer(id: string): TimerState | null {
  try {
    const v = JSON.parse(localStorage.getItem(timerKey(id)) ?? "null") as Partial<TimerState> | null;
    const number = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
    if (v && number(v.duration) && number(v.remaining) && (v.end === null || number(v.end)) && typeof v.dndSet === "boolean") {
      const recent = recentOf(v.recent);
      return { duration: v.duration, end: v.end, remaining: v.remaining, dndSet: v.dndSet, ...(recent.length ? { recent } : {}) };
    }
  } catch { /* storage unavailable */ }
  return null;
}
export const loadTimer = (id: string): TimerState => storedTimer(id) ?? fresh();

/** Keeps the copy of a timer. The device centre's preview never writes (it shares the panel's storage). */
export function saveTimer(id: string, state: TimerState) {
  if (localWritesAllowed()) try { localStorage.setItem(timerKey(id), JSON.stringify(state)); } catch { /* storage unavailable */ }
}

/** Ids of the kitchen timers on every page of every view and device layout (sleep timers run elsewhere). */
export const timerIds = (profile: Profile): string[] =>
  allPages(profile).flatMap((page) => page.widgets.filter((w) => w.kind === "timer" && w.config.timerMode !== "sleep").map((w) => w.id));

/** The panel's part of the kitchen timers: the host's changes, the copy, the hand-over after a start and "Nicht stören". */
export function useTimerAlarms() {
  const profile = useProfile();
  const { update, run } = useDeckActions();
  const ids = [...timerIds(profile), focusTimer].join("\n");
  useEffect(() => {
    if (hostRole() !== "panel") return;
    return subscribe("dnd", (asked) => {
      const on = asked?.on === true;
      update((p) => { p.settings.dnd = on; }, { history: false });
    });
  }, [update]);
  useEffect(() => {
    if (hostRole() !== "panel") return;
    const list = ids ? ids.split("\n") : [];
    let live = true;
    const keep = (answer: unknown) => {
      takeTimers(answer, true);
      const known = knownTimers();
      for (const id of list) {
        const timer = known[id];
        if (timer) saveTimer(id, { duration: timer.duration, end: timer.end, remaining: timer.remaining, dndSet: timer.dndSet, ...(timer.recent?.length ? { recent: timer.recent } : {}) });
      }
    };
    const off = subscribe("timers", keep);
    void Promise.resolve(run("timer.read", {}, { quiet: true })).then(async (answer) => {
      if (!live || !answer) return;
      keep(answer);
      // A timer the panel kept before this start that the host does not have yet: handed over once (the host's own
      // state wins, and it rings a timer whose end passed while EmberDeck was closed).
      const host = (answer as KitchenTimers).timers ?? {};
      for (const id of list) {
        const kept = host[id] ? null : storedTimer(id);
        if (kept && live) await run("timer.adopt", { id, ...kept }, { quiet: true });
      }
    });
    return () => { live = false; off(); };
  }, [ids, run]);
}
