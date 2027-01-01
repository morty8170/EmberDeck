// Times of day on the cards, and the times of Home Assistant calendar events. All-day events come as a bare date ("2026-12-15"), which JavaScript would
// read as midnight UTC: in America that is still the day before, in Europe an hour or two into the day. They are read
// as local midnight instead; the end of an all-day event is exclusive (the day after the last day).
import { saidAt, timeText } from "./clock/clockTime";
import { locale } from "./i18n";

let hour12 = false;
/** "Uhrzeit" in the settings. DeckContext.tsx says it together with the language, before anything is drawn, so that texts put together
 * outside a component follow it as well; a component may also ask useHour12 (clock/useHour12.ts). */
export const setHour12 = (on: boolean) => { hour12 = on; };
/** The time of a moment as the setting writes it: "09:35" or "9:35 AM", in every language; "" for no time at all. The one way a time is written. */
export const timeOfDay = (at: number) => (Number.isFinite(at) ? saidAt(at, hour12) : "");
/** A day with its time: "24.12.26, 09:35" (`date` "medium": "24.12.2026, 09:35"). */
export const dayAndTime = (at: number, date: "short" | "medium" = "short") => `${new Date(at).toLocaleDateString(locale(), { dateStyle: date })}, ${timeOfDay(at)}`;
/** The same as timeOfDay with seconds. */
export const timeWithSeconds = (at: number) => timeText(new Date(at), undefined, hour12, true);

/** Milliseconds of an event's start or end; NaN when the value cannot be read. */
export function eventTime(value: string, allDay: boolean): number {
  const date = allDay ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (date) return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3])).getTime();
  return Date.parse(value);
}
