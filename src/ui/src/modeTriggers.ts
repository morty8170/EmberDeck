// Own triggers of the automatic views (pure logic, no React): every automatic view can also follow programs in the
// foreground and a daily time window. Programs are compared like Development's "Weitere Programme" (the foreground
// process name the host reports, without ".exe", any case); the time window uses whole hours like the evening profile
// and may run past midnight. A trigger only makes its view apply; the order of the views still decides which one wins.
import type { AutoMode } from "./modes";

/** A daily window in whole hours (0–23): from 21 to 7 runs past midnight; the same hour for both never applies. */
export interface ModeTime { from: number; to: number }
export interface ModeTrigger {
  /** Foreground programs (process names, one per entry) that switch to this view. */
  apps?: string[];
  /** Times of day at which this view applies. */
  time?: ModeTime;
}
export type ModeTriggers = Partial<Record<AutoMode, ModeTrigger>>;

/** Same limits as Development's program list. */
export const modeTriggerLimits = { apps: 50, name: 100 } as const;

/** A process name as the interface compares it: trimmed, lower case, without ".exe". */
export const processName = (name: string) => name.trim().toLowerCase().replace(/\.exe$/, "");

/** True while the hour lies in the window; the end hour itself is outside (21–7 applies until 6:59). */
export function inTimeWindow(time: ModeTime, hour: number): boolean {
  return time.from <= time.to ? hour >= time.from && hour < time.to : hour >= time.from || hour < time.to;
}

/** True when the trigger applies to this foreground program at this moment. */
export function triggerApplies(trigger: ModeTrigger | undefined, foreground: string, now: Date): boolean {
  if (!trigger) return false;
  const front = processName(foreground);
  const app = !!front && (trigger.apps ?? []).some((name) => processName(name) === front);
  return app || (!!trigger.time && inTimeWindow(trigger.time, now.getHours()));
}

/** True when any view has a time window: then the views are checked again at least every half minute. */
export const hasTimeTrigger = (triggers: ModeTriggers | undefined) => Object.values(triggers ?? {}).some((t) => !!t?.time);

/** The triggers with one view's trigger replaced; an empty trigger is removed. */
export function withTrigger(triggers: ModeTriggers | undefined, mode: AutoMode, trigger: ModeTrigger): ModeTriggers {
  const next: ModeTriggers = { ...triggers };
  const apps = (trigger.apps ?? []).map((a) => a.trim()).filter(Boolean);
  const clean: ModeTrigger = { ...(apps.length ? { apps } : {}), ...(trigger.time ? { time: trigger.time } : {}) };
  if (clean.apps || clean.time) next[mode] = clean; else delete next[mode];
  return next;
}

const hour = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 23;
/** For the profile check: known views only, at most 50 program names of up to 100 characters, whole hours 0–23. */
export function validModeTriggers(value: unknown, views: readonly string[]): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value as Record<string, unknown>).every(([mode, raw]) => {
    if (!views.includes(mode) || !raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const t = raw as ModeTrigger;
    return (t.apps === undefined || (Array.isArray(t.apps) && t.apps.length <= modeTriggerLimits.apps
        && t.apps.every((a) => typeof a === "string" && a.length <= modeTriggerLimits.name)))
      && (t.time === undefined || (!!t.time && typeof t.time === "object" && hour(t.time.from) && hour(t.time.to)));
  });
}
