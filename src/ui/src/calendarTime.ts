// Times of day on the cards, and the times of Home Assistant calendar events. All-day events come as a bare date ("2026-12-15"), which JavaScript would
// read as midnight UTC: in America that is still the day before, in Europe an hour or two into the day. They are read
// as local midnight instead; the end of an all-day event is exclusive (the day after the last day).
import { language, locale } from "./i18n";

/** "09:35", in English "9:35 AM" where the device writes times that way. */
export const timeOfDay = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: language() === "en" ? "numeric" : "2-digit", minute: "2-digit" });

/** Milliseconds of an event's start or end; NaN when the value cannot be read. */
export function eventTime(value: string, allDay: boolean): number {
  const date = allDay ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (date) return new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3])).getTime();
  return Date.parse(value);
}
