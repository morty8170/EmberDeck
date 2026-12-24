// What the weather sheet draws (weatherOutlook.ts): the order of its hours with the sun's rise and set, the days' bars and
// their colours, both clocks and units, and what is left out when the answer does not have it. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Weather } from "../types";
import { weatherAhead } from "../weather";
import { daySpans, forecastTime, hourColumns, temperatureColours, type HourColumn } from "./weatherOutlook";

const days = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"], time = days.flatMap((day) => Array.from({ length: 24 }, (_, i) => `${day}T${String(i).padStart(2, "0")}:00`));
const chance = time.map((_, i) => i % 24 === 15 ? 45 : i % 24 === 16 ? 9 : i % 24 === 17 ? 10 : 0);
/** The weather of five days, the sun up from 08:12 to 16:04; `hourly` and `daily`: other values or, undefined, none. */
const weather = ({ hourly = {}, daily = {} }: { hourly?: Partial<Weather["data"]["hourly"]>; daily?: Partial<Weather["data"]["daily"]> } = {}): Weather["data"] => ({
  current: { time: "2026-12-12T14:15", temperature_2m: 6.4, weather_code: 2, is_day: 1 },
  hourly: { time, temperature_2m: time.map((_, i) => i), weather_code: time.map(() => 3), precipitation_probability: chance, ...hourly },
  daily: { time: days, weather_code: [2, 61, 3, 71, 0], temperature_2m_max: [9, 8, 7, 1, 2], temperature_2m_min: [2, 1, 0, -4, -11], precipitation_probability_max: [45, 85, 5, null, 100],
    sunrise: days.map((day) => `${day}T08:12`), sunset: days.map((day) => `${day}T16:04`), daylight_duration: days.map(() => 28_320), ...daily },
  current_units: { temperature_2m: "°C" },
});
const names = (columns: HourColumn[]) => columns.map((column) => column.kind === "now" ? "now" : `${column.kind === "hour" ? "" : `${column.kind} `}${column.time.slice(11)}`);

describe("the hours of the weather sheet", () => {
  it("begin with the weather now; sunset and sunrise stand between the hours where they belong", () => {
    const columns = hourColumns(weather(), "2026-12-12T14:15");
    expect(names(columns)).toEqual(["now", "15:00", "16:00", "sunset 16:04", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00", "08:00",
      "sunrise 08:12", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"]);
    // The present value, not the one of the next hour.
    expect(columns[0]).toEqual({ kind: "now", temp: 6.4, code: 2, day: true, rain: 45 });
    expect(columns[1]).toEqual({ kind: "hour", time: "2026-12-12T15:00", temp: 15, code: 3, day: true, rain: 45 });
  });

  it("an hour that has just begun is now, not a second column; a sunset that is over is gone", () => {
    expect(names(hourColumns(weather(), "2026-12-12T17:00")).slice(0, 3)).toEqual(["now", "18:00", "19:00"]);
    expect(names(hourColumns(weather(), "2026-12-12T16:04")).slice(0, 3)).toEqual(["now", "17:00", "18:00"]);
    // The last hours of the answer: nothing after them.
    expect(names(hourColumns(weather(), "2026-12-16T21:30"))).toEqual(["now", "22:00", "23:00"]);
  });

  it("name no rise or set where the sun does neither, nor without its times", () => {
    const plain = ["now", "15:00", "16:00", "17:00"], polar = (light: number) => ({ daylight_duration: days.map(() => light), sunrise: days.map((day) => `${day}T02:30`), sunset: days.map((day) => `${day}T16:30`) });
    for (const daily of [polar(0), polar(86_400), { sunrise: undefined, sunset: undefined, daylight_duration: undefined }, { sunrise: days.map((day) => `${day}T00:00`), sunset: days.map((day) => `${day}T00:00`), daylight_duration: undefined }]) {
      const columns = hourColumns(weather({ daily }), "2026-12-12T14:15");
      expect(names(columns).slice(0, 4)).toEqual(plain);
      expect(columns.every((column) => column.kind === "now" || column.kind === "hour")).toBe(true);
    }
  });

  it("show a chance of rain from 10 % on, and none that the answer does not have", () => {
    const { hours, days: ahead } = weatherAhead(weather(), "2026-12-12T14:15");
    expect(hours.slice(0, 4).map((hour) => hour.rain)).toEqual([45, undefined, 10, undefined]);
    expect(ahead.map((day) => day.rain)).toEqual([45, 85, undefined, undefined, 100]);
    const old = weather({ hourly: { precipitation_probability: undefined }, daily: { precipitation_probability_max: undefined } }), gaps = weather({ hourly: { precipitation_probability: time.map(() => null) } });
    expect(weatherAhead(old, "2026-12-12T14:15").days.every((day) => day.rain === undefined)).toBe(true);
    for (const data of [old, gaps]) expect(hourColumns(data, "2026-12-12T14:15").every((column) => !("rain" in column) || column.rain === undefined)).toBe(true);
  });

  it("write a time between the hours as the clock setting does", () => {
    const times = ["00:05", "08:12", "12:30", "16:04"].map((clock) => `2026-12-12T${clock}`);
    expect(times.map((at) => forecastTime(at, false))).toEqual(["00:05", "08:12", "12:30", "16:04"]);
    expect(times.map((at) => forecastTime(at, true))).toEqual(["12:05 AM", "8:12 AM", "12:30 PM", "4:04 PM"]);
  });
});

describe("the days of the weather sheet", () => {
  it("the first one is always today: without a span of its own it has the one of its hours and of now", () => {
    const gap = (value: (number | null)[]) => value as number[];
    const { days: ahead } = weatherAhead(weather({ daily: { temperature_2m_max: gap([null, 8, null, 1, 2]), temperature_2m_min: gap([null, 1, 0, -4, -11]) } }), "2026-12-12T14:15");
    // (The invented hours count from 0 to 23.) Another day without its span is left out.
    expect(ahead.map(({ date, low, high }) => [date, low, high])).toEqual([["2026-12-12", 0, 23], ["2026-12-13", 1, 8], ["2026-12-15", -4, 1], ["2026-12-16", -11, 2]]);
    const none = weatherAhead(weather({ hourly: { temperature_2m: gap(time.map(() => null)) }, daily: { temperature_2m_max: gap([null, 8, 7, 1, 2]) } }), "2026-12-12T14:15").days[0];
    expect([none.date, none.high]).toEqual(["2026-12-12", 6.4]);
  });

  const span = (now: number, daily = {}) => daySpans(weatherAhead(weather({ daily }), "2026-12-12T14:15").days, now);

  it("each day's bar is its span within the one of all days; today has the temperature now", () => {
    // From −11 to 9: 20 degrees, 5 % each.
    expect(span(6.4)).toEqual([{ start: 65, length: 35, now: 85 }, { start: 60, length: 35 }, { start: 55, length: 35 }, { start: 35, length: 25 }, { start: 0, length: 65 }]);
  });

  it("the mark never leaves today's bar, and days without any difference are no error", () => {
    expect([span(12)[0].now, span(-20)[0].now]).toEqual([100, 65]);
    expect(span(4, { temperature_2m_max: days.map(() => 4.2), temperature_2m_min: days.map(() => 3.8) })[0]).toEqual({ start: 0, length: 0, now: 0 });
    // The same number is at the same place, whatever its decimals.
    const [first, second] = span(1, { temperature_2m_max: [9.4, 8.6, 7, 1, 2] });
    expect(first.start + first.length).toBe(second.start + second.length);
  });

  it("the same colour is the same temperature on every day and in both units", () => {
    expect(temperatureColours(6, 13)).toBe("linear-gradient(90deg, var(--wxs-t1) -257%, var(--wxs-t2) -114%, var(--wxs-t3) 0%, var(--wxs-t4) 100%, var(--wxs-t5) 186%, var(--wxs-t6) 271%, var(--wxs-t7) 371%)");
    expect(temperatureColours(50, 68, "°F")).toBe(temperatureColours(10, 20, "°C"));
    // Every colour it names is there.
    const css = readFileSync(join(__dirname, "weatherSheet.css"), "utf8");
    expect([...new Set(temperatureColours(6, 13).match(/--wxs-t\d+/g))].filter((name) => !css.includes(`${name}: #`))).toEqual([]);
  });
});
