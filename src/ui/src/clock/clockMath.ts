// The drawing data of the clock designs: binary columns, seven segments, the dot matrix's digits and where the sun
// stands on the day arc. Pure, for designs.tsx and the tests.
import { placeTime } from "../weather";
import type { Weather } from "../types";

/* ---------------- binary ---------------- */
export interface BinaryColumn {
  /** The decimal digit the column shows. */
  digit: number;
  /** Its bits from the top (8, 4, 2, 1 for four rows), true = lit. */
  bits: boolean[];
}
/** One column per digit (binary-coded decimal): tens of hours two rows (0-2), tens of minutes and seconds three
 * (0-5), every ones digit four. */
export function binaryColumns(hh: string, mm: string, ss?: string): BinaryColumn[] {
  const rows = [2, 4, 3, 4, 3, 4];
  const digits = (hh.padStart(2, "0") + mm + (ss ?? "")).split("").map(Number);
  return digits.map((digit, i) => ({ digit, bits: Array.from({ length: rows[i] }, (_, b) => ((digit >> (rows[i] - 1 - b)) & 1) === 1) }));
}

/* ---------------- seven segments ---------------- */
/** Lit segments of a digit (a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle). */
export const sevenSegments: Readonly<Record<string, string>> = {
  "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg", " ": "",
};
export const segmentNames = ["a", "b", "c", "d", "e", "f", "g"] as const;

/* ---------------- dot matrix ---------------- */
/** EmberDeck's own 5 × 7 digits, row by row ("#" lit). */
export const matrixDigits: Readonly<Record<string, readonly string[]>> = {
  "0": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..##.", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", ".##.."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
};

/* ---------------- day arc ---------------- */
export type SunState =
  | { kind: "day"; t: number; rise: number; set: number; left: number }
  | { kind: "night"; t: number; rise: number; set: number; until: number }
  | { kind: "polarDay" }
  | { kind: "polarNight" }
  | { kind: "unknown" };

/** Minutes after midnight of `day` ("2026-12-20") for a time like "2026-12-20T08:15" (the place's clock); a time on
 * the day before or after counts below 0 or above 1440. Null when unreadable. */
export function minutesOf(time: string | undefined, day: string): number | null {
  const m = typeof time === "string" ? /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(time) : null;
  if (!m) return null;
  const days = Math.round((Date.parse(m[1] + "T00:00:00Z") - Date.parse(day + "T00:00:00Z")) / 86_400_000);
  return Number.isFinite(days) ? days * 1440 + Number(m[2]) * 60 + Number(m[3]) : null;
}

/** Where the sun is at `now` (minutes after the place's midnight) between sunrise and sunset. `daylight` (seconds, when
 * known) decides polar day and night: Open-Meteo still names times on such days, so they are not trusted then. During the
 * day `t` runs 0 → 1 from sunrise to sunset; at night 0 → 1 from sunset to the next sunrise (the same times a day on). */
export function sunState(now: number, rise: number | null, set: number | null, daylight?: number | null): SunState {
  if (typeof daylight === "number" && Number.isFinite(daylight)) {
    if (daylight <= 60) return { kind: "polarNight" };
    if (daylight >= 86_340) return { kind: "polarDay" };
  }
  if (rise === null || set === null || !Number.isFinite(rise) || !Number.isFinite(set)) return { kind: "unknown" };
  if (set <= rise) return typeof daylight === "number" ? (daylight > 43_200 ? { kind: "polarDay" } : { kind: "polarNight" }) : { kind: "unknown" };
  if (set - rise >= 1440) return { kind: "polarDay" };
  if (now >= rise && now < set) return { kind: "day", t: (now - rise) / (set - rise), rise, set, left: set - now };
  const night = 1440 - (set - rise);
  if (now >= set) return { kind: "night", t: (now - set) / night, rise, set, until: rise + 1440 - now };
  return { kind: "night", t: (now + 1440 - set) / night, rise, set, until: rise - now };
}

export interface SunReading { state: SunState; rise?: string; set?: string }
/** The sun at the weather's place now: today's sunrise and sunset from the forecast (the place's clock, Open-Meteo's
 * timezone=auto). "unknown" without them (weather kept from an older version, a changed answer). */
export function sunFromWeather(data: Weather["data"] | undefined, now = Date.now()): SunReading {
  const daily = data?.daily;
  if (!data || !daily?.time?.length) return { state: { kind: "unknown" } };
  const local = placeTime(data, now);
  const day = local.slice(0, 10);
  const index = daily.time.indexOf(day);
  if (index < 0) return { state: { kind: "unknown" } };
  const minutes = minutesOf(local, day) ?? 0;
  const rise = daily.sunrise?.[index], set = daily.sunset?.[index];
  return { state: sunState(minutes, minutesOf(rise, day), minutesOf(set, day), daily.daylight_duration?.[index]), rise: rise?.slice(11, 16), set: set?.slice(11, 16) };
}

/** A point on the arc: `t` 0 → 1 from the left end (sunrise) over the top to the right end (sunset). */
export function arcPoint(t: number, cx: number, cy: number, rx: number, ry: number): { x: number; y: number } {
  const angle = Math.PI * (1 - Math.min(1, Math.max(0, t)));
  return { x: cx + rx * Math.cos(angle), y: cy - ry * Math.sin(angle) };
}
