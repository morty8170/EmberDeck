// The Standby page "Klassisch" shows exactly one thing huge (OneThing.tsx). Its rules, pure, for the PC, a phone and a tablet:
//
//   what              when                                                until
//   1 a timer         its last five minutes                               it ends          \ whichever of the two is
//     an appointment  from 15 minutes before (never a whole day)          it begins        / due sooner stands first
//   2 an agent        Claude or Codex waits for an answer                 it has one, or ten minutes after its newest request
//   3 the time        always
//
// An agent that waits for longer keeps its line below the time (waitsLong); a new request makes it huge again.
// The change is calm (settle): a thing stays for ten seconds, what is over goes at once, and nothing changes under a finger.
// Every time is a moment on the PC's clock (hostClock.ts); days are those of the place the screen is at.
import { weatherAhead } from "../weather";
import type { Weather } from "../types";

export const timerLastMs = 5 * 60_000;
export const appointmentSoonMs = 15 * 60_000;
export const agentMinutes = 10;
export const calmMs = 10_000;
/** For so long the line says that an appointment has begun. */
const begunMs = 10 * 60_000;

export interface RunningTimer { id: string; end: number; /** The card's own title, on the PC only. */ name?: string }
export interface Appointment { title: string; start: number; end: number; allDay: boolean }
export type AgentName = "Claude" | "Codex";
/** An agent that waits: since when and the open request, on the PC only. `asks`: a question, not an approval. `asked`: when its
 * newest request came; unknown: just now. */
export interface WaitingAgent { name: AgentName; since?: number; asked?: number; request?: string; asks?: boolean }
/** `events`: null while no calendar is there or none was read. */
export interface Facts { now: number; timers: readonly RunningTimer[]; events: readonly Appointment[] | null; agents: readonly WaitingAgent[] }

/** `key`: the same as long as it is the same thing. */
export type Thing = { key: string } & (
  | { kind: "timer"; timer: RunningTimer }
  | { kind: "appointment"; event: Appointment }
  | { kind: "agent"; agent: WaitingAgent }
  | { kind: "clock" });

/** It has waited for so long since its newest request that it is a line only. In the minutes of a clock: asked at 14:31, until 14:41. */
export const waitsLong = ({ asked }: WaitingAgent, now: number) => asked !== undefined && minutesTo(now, asked) >= agentMinutes;

/** Everything that may be huge right now, the most important first; the time is always the last. */
export function things({ now, timers, events, agents }: Facts): Thing[] {
  const within = (moment: number, ms: number) => moment > now && moment - now <= ms;
  const due: [number, Thing][] = [
    ...timers.filter(({ end }) => within(end, timerLastMs)).map((timer): [number, Thing] => [timer.end, { kind: "timer", key: `timer:${timer.id}`, timer }]),
    ...(events ?? []).filter(({ start, allDay }) => !allDay && within(start, appointmentSoonMs))
      .map((event): [number, Thing] => [event.start, { kind: "appointment", key: `appointment:${event.start}:${event.title}`, event }]),
  ];
  return [...due.sort(([a], [b]) => a - b).map(([, thing]) => thing), ...agents.filter((agent) => !waitsLong(agent, now)).map((agent): Thing => ({ kind: "agent", key: `agent:${agent.name}`, agent })), { kind: "clock", key: "clock" }];
}

export interface Shown { key: string; since: number }
/** What is huge from now on; the same object while nothing changes. `keys`: things(), the most important first. */
export function settle(shown: Shown, keys: readonly string[], now: number, touched: boolean): Shown {
  if (touched || keys[0] === shown.key) return shown;
  const stood = now - shown.since;
  return keys.includes(shown.key) && stood >= 0 && stood < calmMs ? shown : keys.length ? { key: keys[0], since: now } : shown;
}

/** Whole minutes until a moment, as the difference of the two times on a clock without seconds. */
export const minutesTo = (moment: number, now: number) => Math.round((Math.floor(moment / 60_000) * 60_000 - Math.floor(now / 60_000) * 60_000) / 60_000);

const midnight = (now: number, days: number) => { const day = new Date(now); return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days).getTime(); };
export const nextAppointment = (events: readonly Appointment[], now: number) =>
  events.filter(({ start, allDay }) => !allDay && start > now).sort((a, b) => a.start - b.start)[0] as Appointment | undefined;

/** The line below the one thing. "next": today (`day` 0) or tomorrow (1); "now": it has just begun; "day": a whole day; "free":
 * nothing more today (`evening`: said in the afternoon, when the morning may have had something), with tomorrow's first. */
export type AppointmentLine =
  | { kind: "next"; day: 0 | 1; event: Appointment; minutes: number }
  | { kind: "now"; event: Appointment }
  | { kind: "day"; event: Appointment }
  | { kind: "free"; evening: boolean; next?: Appointment };
/** `sure`: every calendar answered and the list is new, so that nothing on it means nothing is on. */
export function appointmentLine(events: readonly Appointment[] | null, now: number, sure: boolean): AppointmentLine | null {
  if (!events) return null;
  const tomorrow = midnight(now, 1), after = midnight(now, 2), hour = new Date(now).getHours();
  const begun = events.filter(({ start, end, allDay }) => !allDay && start <= now && now - start < begunMs && end > now).sort((a, b) => b.start - a.start)[0];
  if (begun) return { kind: "now", event: begun };
  const next = nextAppointment(events, now), soon = next && next.start < after ? next : undefined;
  if (soon && soon.start < tomorrow) return { kind: "next", day: 0, event: soon, minutes: minutesTo(soon.start, now) };
  const whole = events.find(({ start, end, allDay }) => allDay && start <= now && end > now);
  const over = hour >= 18 || hour < 7;
  if (whole && !over) return { kind: "day", event: whole };
  // In the evening the day is over: what counts is tomorrow, and that nothing is on needs no line.
  if (soon && (over || !sure)) return { kind: "next", day: 1, event: soon, minutes: minutesTo(soon.start, now) };
  if (over || !sure) return null;
  return { kind: "free", evening: hour >= 12, ...(soon ? { next: soon } : {}) };
}

/** What the sky does next, at the weather's place: wet from an hour on, what it is while it is wet, else how warm it gets. */
export type SkyAhead = { kind: "rain" | "snow" | "storm"; hour: string } | { kind: "now"; code: number } | { kind: "high"; day: 0 | 1; value: number };
const wet = (code: number) => (code >= 95 ? "storm" : (code >= 71 && code <= 77) || code === 85 || code === 86 ? "snow" : code >= 51 ? "rain" : null);
/** `at`: the time there ("2026-12-29T14:48", weather.ts placeTime). */
export function skyAhead(data: Weather["data"], at: string): SkyAhead | null {
  if (wet(data.current.weather_code)) return { kind: "now", code: data.current.weather_code };
  const { days } = weatherAhead(data, at), { time, weather_code: codes, precipitation_probability: chances } = data.hourly;
  const from = time.findIndex((hour) => hour > at);
  for (let i = from; i >= 0 && i < Math.min(time.length, from + 12); i++) {
    const kind = wet(codes?.[i] ?? 0);
    if (kind && (chances?.[i] ?? 100) >= 40) return { kind, hour: time[i] };
  }
  const day = at.slice(11, 13) >= "18" && days[1] ? 1 : 0;
  return days[day] ? { kind: "high", day, value: days[day].high } : null;
}
