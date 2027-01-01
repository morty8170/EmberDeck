// Time and date texts of the clock faces: the parts a design draws (hours, minutes, seconds, AM/PM), the time and date
// lines in the interface language, the calendar week and the offsets between time zones. Pure (Intl only).
import { locale, t } from "../i18n";
import { zonedParts } from "../featureConfig";
import type { ClockOptions } from "./clockConfig";

export interface TimeParts {
  /** 0-23 in the clock's zone. */
  h24: number;
  /** The hour as shown: 0-23, or 1-12 with 12 h. */
  h: number;
  m: number;
  s: number;
  /** Hours as shown: two digits with 24 h ("09"), without a leading zero with 12 h ("9"). */
  hh: string;
  mm: string;
  ss: string;
  /** "AM" / "PM" with 12 h. */
  ampm?: "AM" | "PM";
}
const pad = (n: number) => String(n).padStart(2, "0");
export function timeParts(date: Date, zone: string | undefined, hour12: boolean): TimeParts {
  const { h, m, s } = zonedParts(date, zone);
  const shown = hour12 ? h % 12 || 12 : h;
  return { h24: h, h: shown, m, s, hh: hour12 ? String(shown) : pad(shown), mm: pad(m), ss: pad(s), ampm: hour12 ? (h < 12 ? "AM" : "PM") : undefined };
}

/** The time of a moment as the clock setting writes it: "15:30", "3:30 PM" (useHour12.ts). */
export function saidAt(at: number, hour12: boolean): string {
  const p = timeParts(new Date(at), undefined, hour12);
  return `${p.hh}:${p.mm}${p.ampm ? ` ${p.ampm}` : ""}`;
}
/** The time as the digital clock writes it ("09:41", with 12 h "9:41 AM"), optionally with seconds. */
export function timeText(date: Date, zone: string | undefined, hour12: boolean, seconds = false): string {
  return date.toLocaleTimeString(hour12 ? "en-US" : locale(), { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hour12, timeZone: zone, ...(seconds ? { second: "2-digit" } : {}) });
}

/** The ISO calendar week of the day `date` shows in `zone`. */
export function calendarWeek(date: Date, zone?: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const day = new Date(Date.UTC(part("year"), part("month") - 1, part("day")));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** The date line: long "Montag, 12. Dezember" (the digital clock's line until 0.34), short "Mo., 12.12.", each with or
 * without the weekday, and the calendar week after it ("KW 51"). Empty when the date is off. */
export function dateText(date: Date, o: Pick<ClockOptions, "date" | "weekday" | "week" | "zone">): string {
  if (o.date === "off") return "";
  const long = o.date === "long";
  const shown = date.toLocaleDateString(locale(), {
    ...(o.weekday ? { weekday: long ? "long" : "short" } : {}),
    day: "numeric", month: long ? "long" : "numeric", timeZone: o.zone,
  });
  return o.week ? `${shown} · ${t("KW {n}", { n: calendarWeek(date, o.zone) })}` : shown;
}

/** One step of the date for a card with room for so much of it (facePlan.ts), with every way to stand on lines, the
 * shortest first: "22. Dez."; "Di., 22. Dez."; the same with the calendar week; the whole date line. */
export interface DateStep { part: "least" | "brief" | "week" | "whole"; lines: string[][] }
/** The date from its shortest form to the whole one ("Dienstag, 22. Dezember"), always as the language writes it. The weekday
 * may stand over the day, the calendar week behind or below it. Empty when the date is off. */
export function dateSteps(date: Date, o: Pick<ClockOptions, "date" | "weekday" | "week" | "zone">): DateStep[] {
  if (o.date === "off") return [];
  const long = o.date === "long";
  const write = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(locale(), { ...options, timeZone: o.zone });
  const week = o.week ? t("KW {n}", { n: calendarWeek(date, o.zone) }) : "";
  const ways = (whole: string, name: string, day: string, after: string) => [
    [after ? `${whole} · ${after}` : whole], ...(after ? [[whole, after]] : []),
    ...(name ? [...(after ? [[name, `${day} · ${after}`]] : []), [name, day, ...(after ? [after] : [])]] : []),
  ];
  const least = write({ day: "numeric", month: long ? "short" : "numeric" }), name = o.weekday ? write({ weekday: "short" }) : "";
  const brief = write({ ...(o.weekday ? { weekday: "short" } : {}), day: "numeric", month: long ? "short" : "numeric" });
  const whole = dateText(date, { ...o, week: false });
  return [
    { part: "least", lines: [[least]] },
    ...(name ? [{ part: "brief" as const, lines: ways(brief, name, least, "") }] : []),
    ...(week ? [{ part: "week" as const, lines: ways(brief, name, least, week) }] : []),
    ...(whole !== brief ? [{ part: "whole" as const, lines: ways(whole, o.weekday ? write({ weekday: "long" }) : "", write({ day: "numeric", month: "long" }), week) }] : []),
  ];
}

/** The place name of a zone: the own name, else the last part of the IANA name ("New York"). */
export const zoneName = (zone?: string, label?: string) => label || (zone ? zone.split("/").at(-1)!.replace(/_/g, " ") : "");

/** Minutes the zone's clock is ahead of UTC at `date` (this PC's zone when missing). */
export function utcOffsetMinutes(date: Date, zone?: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return Math.round((asUtc - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
}
/** "+9 h", "−5:30 h", "±0 h". */
export function offsetText(minutes: number): string {
  if (minutes === 0) return "±0 h";
  const sign = minutes > 0 ? "+" : "−", abs = Math.abs(minutes);
  return `${sign}${Math.floor(abs / 60)}${abs % 60 ? ":" + pad(abs % 60) : ""} h`;
}
/** The calendar day of `date` in a zone, as a number to compare ("2026-12-20" → 20261220). */
export function dayNumber(date: Date, zone?: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return Number(part("year") + part("month") + part("day"));
}

export interface WorldPlace {
  zone?: string;
  name: string;
  /** Minutes ahead of the reference place (this PC unless given). */
  offset: number;
  /** The place's day against the reference's: yesterday, today or tomorrow. */
  day: -1 | 0 | 1;
}
/** The world clock's places at `date`, each against `reference` (this PC's zone when missing). */
export function worldPlaces(date: Date, places: readonly { zone?: string; label?: string }[], reference?: string): WorldPlace[] {
  const base = utcOffsetMinutes(date, reference), today = dayNumber(date, reference);
  return places.map((place) => {
    const day = dayNumber(date, place.zone);
    return {
      zone: place.zone, name: zoneName(place.zone, place.label) || t("Hier"),
      offset: utcOffsetMinutes(date, place.zone) - base, day: day === today ? 0 : day > today ? 1 : -1,
    };
  });
}
