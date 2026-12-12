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
