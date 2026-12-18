// What the community statistic shows for the numbers the host fetched ("usage.community"): only real numbers, never a
// minimum or an estimate. 30 days is the main number; "online right now" (active in the last 40 minutes) only when
// someone is, else the 7-day number, else nothing; none at all is its own calm line. A missing or implausible answer
// shows the fallback, a pending one the skeleton (the same height, so nothing jumps when the numbers arrive).
import type { CommunityNumbers } from "../types";

export type CommunityView =
  | { kind: "loading" }
  | { kind: "fallback" }
  | { kind: "zero" }
  | { kind: "numbers"; month: number; second: { kind: "live" | "week"; value: number } | null };

export function communityView(numbers: CommunityNumbers | null | undefined): CommunityView {
  if (numbers === null || numbers === undefined) return { kind: "loading" };
  if (!numbers.ok) return { kind: "fallback" };
  const whole = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0;
  if (![numbers.live, numbers.day, numbers.week, numbers.month].every(whole)) return { kind: "fallback" };
  if (numbers.month === 0) return { kind: "zero" };
  const second = numbers.live > 0 ? { kind: "live" as const, value: numbers.live }
    : numbers.week > 0 ? { kind: "week" as const, value: numbers.week }
    : null;
  return { kind: "numbers", month: numbers.month, second };
}

/** The value shown while counting up from 0 (ease-out over `ms`), or the value itself when there is no time. */
export function countUpValue(target: number, elapsed: number, ms: number): number {
  if (ms <= 0 || elapsed >= ms) return target;
  const p = Math.max(0, elapsed) / ms;
  return Math.round(target * (1 - Math.pow(1 - p, 3)));
}
