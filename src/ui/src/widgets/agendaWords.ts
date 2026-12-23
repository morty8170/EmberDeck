// What the calendar on a phone or tablet says: the appointments in the order they matter, and the day, the time and the
// place of each in several wordings, the longest first – the card takes the longest one that fits (agendaPlan.ts, measured).
// Days and times are written as the language writes them, so nothing here knows how long a word is.
import { eventTime, timeOfDay } from "../calendarTime";
import type { CalendarEvent } from "../extraWidgets";
import { locale, t, tIn } from "../i18n";

const MINUTE = 60_000, DAY = 86_400_000;

/** `from`, `to` in milliseconds (`to` is the first moment after it); `place` in one line. */
export interface Appointment { key: string; title: string; from: number; to: number; allDay: boolean; place: string; calendar: string }

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);
/** Whole days from today to the day of `at` (a day with a clock change counts as one). */
export const daysTo = (at: number, now: number) => Math.round((midnight(at) - midnight(now)) / DAY);

/** A place in one line; of a link to a call only its site. */
function placeOf(text = ""): string {
  const place = text.trim().split(/\s*[\r\n]+\s*/).join(", ");
  return /^https?:\/\/(?:www\.)?([^\s/?#:]+)\S*$/i.exec(place)?.[1] ?? place;
}

/** What is not over yet, the next one first, the others by time. The next one is the earliest, on its day one with a time
 * before a whole day; what has gone on for a day or more (holidays, a trip) comes first only when there is nothing else. */
export function agenda(events: readonly CalendarEvent[], now: number): Appointment[] {
  const seen = new Map<string, number>();
  const all = events.map((e): Appointment => {
    // The same appointment keeps its key when the list is read again.
    const name = [e.start, e.end, e.calendar, e.title].join("|"), twin = seen.get(name) ?? 0, to = eventTime(e.end, e.allDay);
    seen.set(name, twin + 1);
    return { key: twin ? `${name}|${twin}` : name, title: e.title?.trim() || t("Termin"), from: Math.min(eventTime(e.start, e.allDay) || to, to), to,
      allDay: e.allDay, place: placeOf(e.location), calendar: e.calendar };
  }).filter((a) => a.to > now).sort((a, b) => a.from - b.from || a.to - b.to);
  const day = (a: Appointment) => daysTo(Math.max(a.from, now), now);
  const fresh = all.filter((a) => daysTo(a.from, now) >= 0 || a.to - a.from < DAY), first = fresh[0] ?? all[0];
  const next = fresh.find((a) => !a.allDay && day(a) === day(first)) ?? first;
  return next ? [next, ...all.filter((a) => a !== next)] : [];
}

// ---- Days and times ----

const written = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleDateString(locale(), options);
const date = (at: number) => written(at, { day: "numeric", month: "short" });
/** A day in words, the longest first; the last one is short. What began before today is on today. */
export function dayWords(at: number, now: number): string[] {
  const days = daysTo(at, now), short = () => written(at, { weekday: "short" });
  if (days <= 0) return [t("Heute")];
  if (days === 1) return [t("Morgen"), short()];
  const long = written(at, { weekday: "long", day: "numeric", month: "short" });
  // A weekday alone would be the wrong week from seven days on.
  return days < 7 ? [long, written(at, { weekday: "long" }), short()] : [long, written(at, { weekday: "short", day: "numeric", month: "short" }), date(at)];
}
/** The day's leaf: its weekday and its number. */
export const leafWords = (at: number) => [written(at, { weekday: "short" }), String(new Date(at).getDate())] as const;
/** "Morgen, 10:15", "Donnerstag, 24. Dez. · 10:15". */
const joined = (day: string, time: string) => day + (/[\s.,]/.test(day) ? " · " : ", ") + time;

/** "10:15 – 11:15", in English with AM or PM once where both have the same. */
export function rangeOf(from: number, to: number): string {
  const start = timeOfDay(from), end = timeOfDay(to), half = /\s*[ap]\.?\s?m\.?$/i, part = half.exec(start)?.[0];
  return `${part && part === half.exec(end)?.[0] ? start.slice(0, -part.length) : start} – ${end}`;
}
/** "in 45 Min.", "in 1 Std. 20 Min.", from three hours on without the minutes. */
export function inWords(minutes: number): string {
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (!hours) return t("in {minutes} Min.", { minutes });
  return rest && hours < 3 ? t("in {hours} Std. {minutes} Min.", { hours, minutes: rest }) : t("in {hours} Std.", { hours: Math.round(minutes / 60) });
}

/** Goes on now (a whole day is never "now"). */
export const isRunning = (a: Appointment, now: number) => !a.allDay && a.from <= now;
export const minutesTo = (a: Appointment, now: number) => Math.max(1, Math.round((a.from - now) / MINUTE));
/** Until when: a time, on another day with it. */
const until = (a: Appointment, now: number) => t("bis {time}", { time: daysTo(a.to - 1, now) > 0 ? joined(dayWords(a.to, now).at(-1)!, timeOfDay(a.to)) : timeOfDay(a.to) });
/** A whole day that goes on for more of them. */
const goesOn = (a: Appointment, now: number) => daysTo(a.to - 1, now) > Math.max(0, daysTo(a.from, now));
/** A whole day, or until which one. */
const wholeDays = (a: Appointment, now: number) => (goesOn(a, now) ? t("bis {time}", { time: date(a.to - 1) }) : t("ganztägig"));

/** When an appointment is, the longest wording first. Its day never goes alone: a time without one is today's. */
export function whenWords(a: Appointment, now: number): string[] {
  const days = dayWords(a.from, now), start = timeOfDay(a.from), bare = days.length === 1 ? [start] : [];
  if (a.allDay) return [...days.map((day) => joined(day, wholeDays(a, now))), days.at(-1)!];
  if (isRunning(a, now)) return [`${tIn("calendar", "Läuft gerade")} · ${until(a, now)}`, `${t("Jetzt")} · ${until(a, now)}`, until(a, now)];
  const time = a.to > a.from && a.to - a.from < DAY ? rangeOf(a.from, a.to) : start, minutes = minutesTo(a, now);
  if (minutes < 60 || (days.length === 1 && minutes < 720))
    return [`${joined(days[0], time)} · ${inWords(minutes)}`, `${joined(days[0], start)} · ${inWords(minutes)}`, `${start} · ${inWords(minutes)}`, joined(days[0], start), ...bare];
  return [...(days.length > 1 ? days.slice(0, -1) : days).map((day) => joined(day, time)), joined(days.at(-2) ?? days[0], start), joined(days.at(-1)!, start), ...bare];
}
/** The two short parts for a row: its day and its time, or now and until when. */
export function rowWhen(a: Appointment, now: number): { day: string; time: string } {
  if (isRunning(a, now)) return { day: t("Jetzt"), time: until(a, now) };
  const days = dayWords(a.from, now);
  return { day: daysTo(a.from, now) <= 1 ? days[0] : days.at(-1)!, time: a.allDay ? wholeDays(a, now) : timeOfDay(a.from) };
}
/** … in one line, the longer wording first. */
export function rowLines(a: Appointment, now: number): string[] {
  const { day, time } = rowWhen(a, now);
  return isRunning(a, now) ? [`${day} · ${time}`, time] : [joined(day, time), joined(dayWords(a.from, now).at(-1)!, time)];
}
/** … for a row of the sheet, which stands under its day: from and until, or the whole day. */
export function sheetWhen(a: Appointment, now: number): readonly string[] {
  if (a.allDay) return goesOn(a, now) ? [t("Ganztägig"), wholeDays(a, now)] : [t("Ganztägig")];
  return a.to > a.from ? [timeOfDay(a.from), daysTo(a.to - 1, now) > Math.max(0, daysTo(a.from, now)) ? until(a, now) : timeOfDay(a.to)] : [timeOfDay(a.from)];
}

/** Where it is, the longest wording first: all of the place, then without its last parts; else whose calendar it is in. */
export function whereWords(a: Appointment): string[] {
  const parts = a.place.split(/,\s*/).filter(Boolean);
  return parts.length ? [a.place, ...parts.slice(1).map((_, i) => parts.slice(0, parts.length - 1 - i).join(", "))] : a.calendar ? [a.calendar] : [];
}

/** All about when it is, for its details: "10:15 – 11:15", "Ganztägig", over several days with each day. */
export function timeInFull(a: Appointment): string {
  const day = (time: number) => written(time, { weekday: "short", day: "numeric", month: "short" }), last = a.allDay ? a.to - 1 : a.to;
  if (midnight(a.from) === midnight(last)) return a.allDay ? t("Ganztägig") : a.to > a.from ? rangeOf(a.from, a.to) : timeOfDay(a.from);
  return a.allDay ? `${day(a.from)} – ${day(last)}` : `${day(a.from)}, ${timeOfDay(a.from)} – ${day(a.to)}, ${timeOfDay(a.to)}`;
}
