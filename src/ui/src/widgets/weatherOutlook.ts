// What the weather sheet draws (WeatherSheet.tsx): the columns of its hours, the bars of its days and their colours. Pure,
// and loaded with the sheet (weather.ts is part of the start).
import type { Weather } from "../types";
import { forecastHour, weatherAhead, type AheadDay, type AheadHour } from "../weather";

/** A time between the hours ("2026-12-12T16:04", a sunset) as the clock setting writes it: "16:04", or "4:04 PM". */
export const forecastTime = (time: string, hour12: boolean): string =>
  hour12 ? forecastHour(time, true).replace(" ", `${time.slice(13, 16)} `) : time.slice(11, 16);

/** A column of the hours: now, a coming hour, or the sun's rise or set between them. */
export type HourColumn = { kind: "now" } & Omit<AheadHour, "time"> | { kind: "hour" } & AheadHour | { kind: "sunrise"; time: string } | { kind: "sunset"; time: string };
/** The weather now, then the hours after `at` (the time at the weather's place), with sunrise and sunset where they belong. */
export function hourColumns(data: Weather["data"], at: string): HourColumn[] {
  const { current, daily } = data, { hours } = weatherAhead(data, at), coming = hours.filter(({ time }) => time > at), last = coming.at(-1)?.time ?? at;
  const sun = daily.time.flatMap((_, i) => {
    // On a polar day or night Open-Meteo names times too, but the sun neither rises nor sets.
    const light = daily.daylight_duration?.[i], rise = daily.sunrise?.[i], set = daily.sunset?.[i];
    if (!rise || !set || rise === set || light !== undefined && (light <= 60 || light >= 86_340)) return [];
    return [{ kind: "sunrise" as const, time: rise.slice(0, 16) }, { kind: "sunset" as const, time: set.slice(0, 16) }].filter(({ time }) => time > at && time <= last);
  });
  // The provider's chance of rain at an hour is the one of the 60 minutes before it: the next hour's is the present one's.
  return [{ kind: "now", temp: current.temperature_2m, code: current.weather_code, day: current.is_day !== 0, rain: hours[0]?.rain },
    ...[...coming.map((hour) => ({ kind: "hour" as const, ...hour })), ...sun].sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0)];
}

/** Where each day's span lies in the span of all days, in percent of the bar: its start and its length, on the first day
 * (today) also the temperature now. In whole degrees, as they are written: the same number stands at the same place. */
export function daySpans(days: readonly AheadDay[], now: number): { start: number; length: number; now?: number }[] {
  const low = Math.min(...days.map((d) => Math.round(d.low))), span = Math.max(1, Math.max(...days.map((d) => Math.round(d.high))) - low);
  const place = (temp: number) => (Math.round(temp) - low) * 100 / span;
  return days.map((d, i) => ({ start: place(d.low), length: place(d.high) - place(d.low), ...(i === 0 ? { now: place(Math.max(d.low, Math.min(d.high, now))) } : {}) }));
}

/** From cold to hot: the temperature (°C) at which each colour of weatherSheet.css (--wxs-t1 …) stands. */
const colourAt = [-12, -2, 6, 13, 19, 25, 32];
/** The colours of a bar from `low` to `high`, a part of one scale for all temperatures: the same colour is the same
 * temperature on every day and in both units. */
export function temperatureColours(low: number, high: number, unit?: string): string {
  const celsius = (temp: number) => unit === "°F" ? (temp - 32) / 1.8 : temp, from = celsius(low), span = Math.max(.5, celsius(high) - from);
  return `linear-gradient(90deg, ${colourAt.map((temp, i) => `var(--wxs-t${i + 1}) ${Math.round((temp - from) / span * 100)}%`).join(", ")})`;
}
