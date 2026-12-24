import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudMoonRain, CloudRain, CloudSnow, CloudSun, CloudSunRain, Moon, Sun, type LucideIcon } from "lucide-react";
import { locale, msg, t } from "./i18n";
import type { Weather } from "./types";

export function forecastStart(times:string[],locationTime:string):number {
  return Math.max(0,times.findIndex(time=>time>=locationTime));
}

/** The line under kept weather after a failed refresh (the host's stale answer, or a failed call in the interface):
 * "Stand 14:05 · Aktualisierung fehlgeschlagen". Null while the weather is current. */
export function weatherStaleNote(updatedAt: string | undefined, failed: boolean): string | null {
  if (!failed) return null;
  const at = updatedAt ? new Date(updatedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return t("Aktualisierung fehlgeschlagen");
  return t("Stand {time} · Aktualisierung fehlgeschlagen", { time: at.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) });
}

/** The same for a card of a phone or tablet, the most complete wording first; the shortest says at least how old it is.
 * The time as the clock setting writes it (`hour12`: "2:05 PM"). */
export function weatherStaleNotes(updatedAt: string | undefined, failed: boolean, hour12 = false): string[] {
  if (!failed) return [];
  const at = updatedAt ? new Date(updatedAt) : null;
  if (!at || Number.isNaN(at.getTime())) return [t("Aktualisierung fehlgeschlagen")];
  const time = hour12 ? at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12 }) : at.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return [t("Stand {time} · Aktualisierung fehlgeschlagen", { time }), t("Stand {time} · nicht aktualisiert", { time }), t("Stand {time}", { time }), time];
}

/** A temperature as a card of a phone or tablet writes it: whole degrees with a real minus sign. */
export function degrees(value: number): string {
  const whole = Math.round(value);
  return `${whole < 0 ? "−" : ""}${Math.abs(whole)}°`;
}
/** An hour of the forecast ("2026-12-12T15:00") as the clock setting writes hours: "15:00", or "3 PM". */
export function forecastHour(time: string, hour12: boolean): string {
  if (!hour12) return time.slice(11, 16);
  const hour = Number(time.slice(11, 13));
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

/** A chance of rain worth showing, in percent: from 10 on. None where the answer has none. */
const rainChance = (value: number | null | undefined) => typeof value === "number" && value >= 10 ? Math.min(100, Math.round(value)) : undefined;

export interface AheadHour { time: string; temp: number; code: number; day: boolean; rain?: number }
export interface AheadDay { date: string; low: number; high: number; code: number; rain?: number }
/** What is still to come at the place's time `at`: the next 24 hours, each with day or night by the sun of its date (for
 * its symbol), and the days from today on (kept weather may start yesterday). What has no temperature is left out, but the
 * first day is always today: without a span of its own it has the one of its hours and of now. */
export function weatherAhead({ current, hourly, daily }: Weather["data"], at: string): { hours: AheadHour[]; days: AheadDay[] } {
  const start = forecastStart(hourly.time, at), today = Math.max(0, daily.time.indexOf(at.slice(0, 10)));
  const known = [current.temperature_2m, ...hourly.temperature_2m.filter((_, i) => hourly.time[i]?.startsWith(daily.time[today]))].filter(Number.isFinite);
  const byDay = (time: string) => {
    const i = daily.time.indexOf(time.slice(0, 10)), rise = daily.sunrise?.[i], set = daily.sunset?.[i];
    return rise && set ? time >= rise && time < set : time.slice(11) >= "06:00" && time.slice(11) < "21:00";
  };
  return {
    hours: hourly.time.slice(start, start + 24).map((time, i) => ({ time, temp: hourly.temperature_2m[start + i], code: hourly.weather_code?.[start + i] ?? 0, day: byDay(time), rain: rainChance(hourly.precipitation_probability?.[start + i]) })).filter((h) => Number.isFinite(h.temp)),
    days: daily.time.slice(today).map((date, i) => ({ date, low: daily.temperature_2m_min[today + i] ?? (i ? NaN : Math.min(...known)), high: daily.temperature_2m_max[today + i] ?? (i ? NaN : Math.max(...known)), code: daily.weather_code?.[today + i] ?? 0, rain: rainChance(daily.precipitation_probability_max?.[today + i]) })).filter((d) => Number.isFinite(d.low) && Number.isFinite(d.high)),
  };
}

/** What a WMO weather code (Open-Meteo `weather_code`) means: a German text (marked with msg, translated where it is
 * shown) and a symbol for day or night (`is_day`). Codes 1–3 are told apart (until 0.26 all three read "Bewölkt"),
 * drizzle and freezing rain are not called plain rain, and the symbol follows the weather instead of always showing
 * sun and cloud. Codes between the known groups keep the neighbouring meaning, as before. */
export function weatherCondition(code: number, isDay = true): { label: string; icon: LucideIcon } {
  if (code <= 0) return { label: msg("Klar"), icon: isDay ? Sun : Moon };
  if (code === 1) return { label: msg("Überwiegend klar"), icon: isDay ? CloudSun : CloudMoon };
  if (code === 2) return { label: msg("Teils bewölkt"), icon: isDay ? CloudSun : CloudMoon };
  if (code === 3) return { label: msg("Bedeckt"), icon: Cloud };
  if (code <= 48) return { label: msg("Nebel"), icon: CloudFog };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { label: msg("Gefrierender Regen"), icon: CloudRain };
  if (code <= 57) return { label: msg("Niesel"), icon: CloudDrizzle };
  if (code <= 67) return { label: msg("Regen"), icon: CloudRain };
  if (code <= 77) return { label: msg("Schnee"), icon: CloudSnow };
  if (code <= 82) return { label: msg("Regenschauer"), icon: isDay ? CloudSunRain : CloudMoonRain };
  if (code <= 86) return { label: msg("Schneeschauer"), icon: CloudSnow };
  return { label: msg("Gewitter"), icon: CloudLightning };
}

/** Kept weather (a failed refresh) is shown with its time for at most this long; older weather is replaced by
 * "Wetter nicht erreichbar", because a forecast from the morning says little about the evening. */
export const WEATHER_KEPT_MS = 3 * 60 * 60_000;
export function weatherExpired(updatedAt: string | undefined, now = Date.now()): boolean {
  const at = updatedAt ? Date.parse(updatedAt) : NaN;
  return !Number.isFinite(at) || now - at > WEATHER_KEPT_MS;
}

const numbers = (value: unknown): value is number[] => Array.isArray(value) && value.length > 0;
/** True when the answer has every field the widget reads (the host checks the same; this keeps a changed provider
 * answer from breaking the card with "NaN°" or an error). */
export function usableWeather(weather: Weather | undefined): weather is Weather {
  const data = weather?.data;
  const current = data?.current;
  return !!current && typeof current.time === "string" && Number.isFinite(current.temperature_2m) && Number.isFinite(current.weather_code)
    && numbers(data.hourly?.time) && numbers(data.hourly?.temperature_2m)
    && numbers(data.daily?.time) && numbers(data.daily?.temperature_2m_max) && numbers(data.daily?.temperature_2m_min);
}

/** The clock time at the weather's place as Open-Meteo writes it ("2026-12-12T14:20"): the forecast then starts with
 * the coming hours even when the weather was kept from an earlier refresh. Without the place's offset: its "current"
 * time. */
export function placeTime(data: Weather["data"], now = Date.now()): string {
  const offset = data.utc_offset_seconds;
  if (typeof offset !== "number" || !Number.isFinite(offset)) return data.current.time;
  const local = new Date(now + offset * 1000).toISOString().slice(0, 16);
  return local > data.current.time ? local : data.current.time;
}
