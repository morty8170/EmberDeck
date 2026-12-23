// Logic of the clock designs (0.34): the word clock in both languages for every five-minute step of twelve hours (with
// the regional German), the binary columns, 12/24 h, the world clock's offsets, the sun on the day arc (polar day and
// night, missing times), the validation of the new fields and the mapping of older clocks. Pure functions, Node.
import { afterEach, describe, expect, it, vi } from "vitest";
import { clockDesignIds, clockOptions, designOf, faceOf, repairClockConfig, validClockFields, withDesign, withFace } from "./clockConfig";
import { calendarWeek, dateSteps, dateText, offsetText, timeParts, utcOffsetMinutes, worldPlaces } from "./clockTime";
import { arcPoint, binaryColumns, matrixDigits, minutesOf, sevenSegments, sunFromWeather, sunState } from "./clockMath";
import { englishGrid, germanGrid, litCells, minuteDots, sentence, wordsFor, type WordGrid, type WordKey } from "./wordClock";
import { validFeatureConfig } from "../featureConfig";
import { defaultProfile, loadRepairedProfile } from "../profile";
import { setLanguage } from "../i18n";
import type { Weather, WidgetConfig } from "../types";

const ctx = { reducedMotion: true, language: "de" as const };

describe("word clock", () => {
  const germanHours = ["ZWÖLF", "EINS", "ZWEI", "DREI", "VIER", "FÜNF", "SECHS", "SIEBEN", "ACHT", "NEUN", "ZEHN", "ELF"];
  const englishHours = ["TWELVE", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN"];
  /** The sentence as people say it, written out independently of the grid. */
  function expectedGerman(h: number, m: number, regional: boolean): string {
    const hour = germanHours[h % 12], next = germanHours[(h + 1) % 12];
    const phrase: Record<number, string> = {
      0: `${hour === "EINS" ? "EIN" : hour} UHR`, 5: `FÜNF NACH ${hour}`, 10: `ZEHN NACH ${hour}`,
      15: regional ? `VIERTEL ${next}` : `VIERTEL NACH ${hour}`, 20: `ZWANZIG NACH ${hour}`, 25: `FÜNF VOR HALB ${next}`, 30: `HALB ${next}`,
      35: `FÜNF NACH HALB ${next}`, 40: `ZWANZIG VOR ${next}`, 45: regional ? `DREIVIERTEL ${next}` : `VIERTEL VOR ${next}`, 50: `ZEHN VOR ${next}`, 55: `FÜNF VOR ${next}`,
    };
    return `ES IST ${phrase[m]}`;
  }
  function expectedEnglish(h: number, m: number): string {
    const hour = englishHours[h % 12], next = englishHours[(h + 1) % 12];
    const phrase: Record<number, string> = {
      0: `${hour} OCLOCK`, 5: `FIVE PAST ${hour}`, 10: `TEN PAST ${hour}`, 15: `QUARTER PAST ${hour}`, 20: `TWENTY PAST ${hour}`, 25: `TWENTY FIVE PAST ${hour}`,
      30: `HALF PAST ${hour}`, 35: `TWENTY FIVE TO ${next}`, 40: `TWENTY TO ${next}`, 45: `QUARTER TO ${next}`, 50: `TEN TO ${next}`, 55: `FIVE TO ${next}`,
    };
    return `IT IS ${phrase[m]}`;
  }
  /** The lit words follow each other in reading order: each starts after the one before ends. */
  function inReadingOrder(grid: WordGrid, keys: readonly WordKey[]): boolean {
    const columns = grid.rows[0].length;
    let end = -1;
    for (const key of keys) {
      const [row, col, len] = grid.words[key]!;
      const start = row * columns + col;
      if (start <= end) return false;
      end = start + len - 1;
    }
    return true;
  }
  const steps = Array.from({ length: 12 * 12 }, (_, i) => ({ h: Math.floor(i / 12), m: (i % 12) * 5 }));

  it("says every five-minute step of twelve hours in German, also as in parts of Germany and Austria", () => {
    for (const regional of [false, true]) for (const { h, m } of steps) {
      const keys = wordsFor(h, m, "de", regional);
      expect(sentence(germanGrid, keys), `${h}:${m} ${regional ? "regional" : ""}`).toBe(expectedGerman(h, m, regional));
      expect(inReadingOrder(germanGrid, keys), `${h}:${m}`).toBe(true);
      // The afternoon reads the same as the morning.
      expect(wordsFor(h + 12, m, "de", regional)).toEqual(keys);
    }
    expect(sentence(germanGrid, wordsFor(14, 35, "de"))).toBe("ES IST FÜNF NACH HALB DREI");
    expect(sentence(germanGrid, wordsFor(14, 15, "de", true))).toBe("ES IST VIERTEL DREI");
    expect(sentence(germanGrid, wordsFor(14, 45, "de", true))).toBe("ES IST DREIVIERTEL DREI");
    expect(sentence(germanGrid, wordsFor(1, 0, "de"))).toBe("ES IST EIN UHR");
    expect(sentence(germanGrid, wordsFor(1, 5, "de"))).toBe("ES IST FÜNF NACH EINS");
    expect(sentence(germanGrid, wordsFor(23, 55, "de"))).toBe("ES IST FÜNF VOR ZWÖLF");
  });

  it("says every five-minute step of twelve hours in English", () => {
    for (const { h, m } of steps) {
      const keys = wordsFor(h, m, "en");
      expect(sentence(englishGrid, keys), `${h}:${m}`).toBe(expectedEnglish(h, m));
      expect(inReadingOrder(englishGrid, keys), `${h}:${m}`).toBe(true);
    }
    expect(sentence(englishGrid, wordsFor(2, 25, "en"))).toBe("IT IS TWENTY FIVE PAST TWO");
    expect(sentence(englishGrid, wordsFor(12, 0, "en"))).toBe("IT IS TWELVE OCLOCK");
  });

  it("rounds down to five minutes and counts the rest as dots", () => {
    expect(wordsFor(9, 44, "de")).toEqual(wordsFor(9, 40, "de"));
    expect([0, 1, 2, 3, 4, 5, 59].map(minuteDots)).toEqual([0, 1, 2, 3, 4, 0, 4]);
  });

  it("has grids of twelve letters a row whose words spell what they say", () => {
    const spelled: Record<string, Partial<Record<WordKey, string>>> = {
      de: { it: "ES", is: "IST", m5: "FÜNF", m10: "ZEHN", m15: "VIERTEL", m20: "ZWANZIG", pre45: "DREI", half: "HALB", past: "NACH", to: "VOR", oclock: "UHR", h1u: "EIN", h1: "EINS", h7: "SIEBEN", h12: "ZWÖLF" },
      en: { it: "IT", is: "IS", m5: "FIVE", m10: "TEN", m15: "QUARTER", m20: "TWENTY", half: "HALF", past: "PAST", to: "TO", oclock: "OCLOCK", h1: "ONE", h8: "EIGHT", h11: "ELEVEN" },
    };
    for (const [lang, grid] of [["de", germanGrid], ["en", englishGrid]] as const) {
      expect(grid.rows.every((row) => row.length === 12)).toBe(true);
      expect(grid.rows).toHaveLength(9);
      for (const [key, word] of Object.entries(spelled[lang])) expect(sentence(grid, [key as WordKey]), `${lang} ${key}`).toBe(word);
      // The hours 1-12 are all there.
      for (let h = 1; h <= 12; h++) expect(grid.words[`h${h}` as WordKey], `${lang} h${h}`).toBeDefined();
    }
    // Lit cells are the words' letters, nothing else.
    expect(litCells(germanGrid, ["it", "is"])).toEqual(new Set([0, 1, 3, 4, 5]));
  });
});

describe("binary, segments and dots", () => {
  it("writes each digit as a column of bits (tens of hours 2, of minutes and seconds 3, ones 4)", () => {
    const columns = binaryColumns("09", "41", "07");
    expect(columns.map((c) => c.digit)).toEqual([0, 9, 4, 1, 0, 7]);
    expect(columns.map((c) => c.bits.length)).toEqual([2, 4, 3, 4, 3, 4]);
    expect(columns[1].bits).toEqual([true, false, false, true]); // 9 = 8 + 1
    expect(columns[2].bits).toEqual([true, false, false]); // 4
    expect(columns[5].bits).toEqual([false, true, true, true]); // 7 = 4 + 2 + 1
    expect(binaryColumns("23", "59").map((c) => c.bits.filter(Boolean).length)).toEqual([1, 2, 2, 2]);
    // 12 h: a single-digit hour gets its leading zero column.
    expect(binaryColumns("9", "05")[0].digit).toBe(0);
  });
  it("lights the usual segments and has a 5 × 7 matrix digit for every digit", () => {
    expect(sevenSegments["1"]).toBe("bc");
    expect(sevenSegments["8"]).toBe("abcdefg");
    expect(sevenSegments["7"]).toBe("abc");
    for (const digit of "0123456789") {
      expect(matrixDigits[digit]).toHaveLength(7);
      expect(matrixDigits[digit].every((row) => /^[#.]{5}$/.test(row))).toBe(true);
    }
  });
});

describe("12 and 24 hours", () => {
  const morning = new Date(2026, 11, 12, 9, 5, 7), evening = new Date(2026, 11, 12, 21, 5, 7);
  it("follow the settings unless the clock chose its own", () => {
    expect(clockOptions({}, { ...ctx, clock24: undefined }).hour12).toBe(false);
    expect(clockOptions({}, { ...ctx, clock24: false }).hour12).toBe(true);
    expect(clockOptions({ clockHours: "24" }, { ...ctx, clock24: false }).hour12).toBe(false);
    expect(clockOptions({ clockHours: "12" }, { ...ctx, clock24: true }).hour12).toBe(true);
  });
  it("draw the hour with and without a leading zero and say AM or PM", () => {
    expect(timeParts(morning, undefined, false)).toMatchObject({ hh: "09", mm: "05", ss: "07", ampm: undefined });
    expect(timeParts(morning, undefined, true)).toMatchObject({ hh: "9", ampm: "AM" });
    expect(timeParts(evening, undefined, true)).toMatchObject({ hh: "9", h24: 21, ampm: "PM" });
    expect(timeParts(new Date(2026, 11, 12, 0, 30), undefined, true)).toMatchObject({ hh: "12", ampm: "AM" });
    expect(timeParts(new Date(2026, 11, 12, 12, 30), undefined, true)).toMatchObject({ hh: "12", ampm: "PM" });
  });
});

describe("dates", () => {
  const day = new Date(2026, 11, 14, 10, 0);
  /** English as the region of Windows writes it (locale()), whatever the region of the machine that runs the tests. */
  const english = (region: string) => { setLanguage("en"); vi.spyOn(navigator, "language", "get").mockReturnValue(region); };
  afterEach(() => { vi.restoreAllMocks(); setLanguage("de"); });
  it("writes the date long, short, with or without weekday and calendar week", () => {
    setLanguage("de");
    expect(dateText(day, { date: "long", weekday: true, week: false })).toBe("Montag, 14. Dezember");
    expect(dateText(day, { date: "long", weekday: false, week: false })).toBe("14. Dezember");
    expect(dateText(day, { date: "short", weekday: false, week: false })).toBe("14.12.");
    expect(dateText(day, { date: "long", weekday: true, week: true })).toBe(`Montag, 14. Dezember · KW ${calendarWeek(day)}`);
    expect(dateText(day, { date: "off", weekday: true, week: true })).toBe("");
    for (const [region, date] of [["en-GB", "14 December"], ["en-US", "December 14"], ["fr-FR", "14 December"]]) {
      english(region);
      expect(dateText(day, { date: "long", weekday: false, week: true }), region).toBe(`${date} · Week 51`);
    }
  });
  it("offers the date step by step for a small card, in whole words and as the language writes it", () => {
    const long = { date: "long", weekday: true, week: false } as const;
    setLanguage("de");
    expect(dateSteps(day, long)).toEqual([{ part: "least", lines: [["14. Dez."]] }, { part: "brief", lines: [["Mo., 14. Dez."], ["Mo", "14. Dez."]] }, { part: "whole", lines: [["Montag, 14. Dezember"], ["Montag", "14. Dezember"]] }]);
    expect(dateSteps(day, { ...long, week: true })).toEqual([{ part: "least", lines: [["14. Dez."]] }, { part: "brief", lines: [["Mo., 14. Dez."], ["Mo", "14. Dez."]] },
      { part: "week", lines: [["Mo., 14. Dez. · KW 51"], ["Mo., 14. Dez.", "KW 51"], ["Mo", "14. Dez. · KW 51"], ["Mo", "14. Dez.", "KW 51"]] },
      { part: "whole", lines: [["Montag, 14. Dezember · KW 51"], ["Montag, 14. Dezember", "KW 51"], ["Montag", "14. Dezember · KW 51"], ["Montag", "14. Dezember", "KW 51"]] }]);
    expect(dateSteps(day, { ...long, weekday: false })).toEqual([{ part: "least", lines: [["14. Dez."]] }, { part: "whole", lines: [["14. Dezember"]] }]);
    expect(dateSteps(day, { ...long, date: "short" })).toEqual([{ part: "least", lines: [["14.12."]] }, { part: "brief", lines: [["Mo., 14.12."], ["Mo", "14.12."]] }]);
    expect(dateSteps(day, { ...long, date: "off" })).toEqual([]);
    // The last step is the date line itself, the first one the day and the month alone.
    for (const [region, whole, least] of [["en-GB", "14 December", "14 Dec"], ["en-US", "December 14", "Dec 14"]]) {
      english(region);
      const steps = dateSteps(day, long);
      expect(steps.at(-1)!.lines, region).toEqual([[dateText(day, long)], ["Monday", whole]]);
      expect(steps[0].lines, region).toEqual([[least]]);
    }
  });
});

describe("world clock", () => {
  // A winter instant: Berlin UTC+1, Tokyo +9, New York −5, Kolkata +5:30 (no summer time anywhere).
  const winter = new Date("2026-12-14T22:30:00Z");
  it("names each place's offset against the reference place and its day", () => {
    expect(utcOffsetMinutes(winter, "Asia/Kolkata")).toBe(330);
    expect(utcOffsetMinutes(winter, "UTC")).toBe(0);
    const places = worldPlaces(winter, [{ zone: "Europe/Berlin" }, { zone: "Asia/Tokyo", label: "Tokio" }, { zone: "America/New_York" }, { zone: "Asia/Kolkata" }], "Europe/Berlin");
    expect(places.map((p) => p.name)).toEqual(["Berlin", "Tokio", "New York", "Kolkata"]);
    expect(places.map((p) => p.offset)).toEqual([0, 480, -360, 270]);
    // 23:30 in Berlin: already tomorrow in Tokyo and Kolkata, still today in New York.
    expect(places.map((p) => p.day)).toEqual([0, 1, 0, 1]);
    expect(places.map((p) => offsetText(p.offset))).toEqual(["±0 h", "+8 h", "−6 h", "+4:30 h"]);
    // Summer time moves the offset: New York is 6 hours behind Berlin in July as well, Tokyo 7 ahead.
    const summer = new Date("2026-07-01T12:00:00Z");
    expect(worldPlaces(summer, [{ zone: "Asia/Tokyo" }, { zone: "America/New_York" }], "Europe/Berlin").map((p) => p.offset)).toEqual([420, -360]);
  });
  it("calls the place without a zone this PC's", () => {
    setLanguage("de");
    expect(worldPlaces(winter, [{}])[0]).toMatchObject({ name: "Hier", offset: 0, day: 0 });
  });
});

describe("the sun on the day arc", () => {
  it("runs from sunrise to sunset by day and from sunset to sunrise at night", () => {
    expect(sunState(480, 480, 960)).toMatchObject({ kind: "day", t: 0, left: 480 });
    expect(sunState(720, 480, 960)).toMatchObject({ kind: "day", t: .5 });
    expect(sunState(960, 480, 960)).toMatchObject({ kind: "night", t: 0, until: 960 });
    const midnight = sunState(0, 480, 960);
    expect(midnight).toMatchObject({ kind: "night", until: 480 });
    expect(midnight.kind === "night" && midnight.t).toBeCloseTo(480 / 960);
  });
  it("knows polar day and night from the hours of daylight, not from the times", () => {
    // Open-Meteo still names times on such days; the daylight decides.
    expect(sunState(600, 0, 0, 0)).toEqual({ kind: "polarNight" });
    expect(sunState(600, 0, 1440, 86_400)).toEqual({ kind: "polarDay" });
    expect(sunState(600, 0, 1440)).toEqual({ kind: "polarDay" });
    expect(sunState(600, 700, 700)).toEqual({ kind: "unknown" });
    expect(sunState(600, null, 900)).toEqual({ kind: "unknown" });
    expect(sunState(600, 900, 700, 50_000)).toEqual({ kind: "polarDay" });
  });
  it("reads the place's times, also a sunset after midnight", () => {
    expect(minutesOf("2026-12-14T08:15", "2026-12-14")).toBe(495);
    expect(minutesOf("2026-12-15T00:20", "2026-12-14")).toBe(1460);
    expect(minutesOf("2026-12-13T23:50", "2026-12-14")).toBe(-10);
    expect(minutesOf("Sonnenaufgang", "2026-12-14")).toBeNull();
    expect(minutesOf(undefined, "2026-12-14")).toBeNull();
  });
  it("finds today in the forecast at the weather's place, and says nothing without times", () => {
    const data = (daily: Partial<Weather["data"]["daily"]>, offset = 3600) => ({
      current: { time: "2026-12-14T09:00", temperature_2m: 1, weather_code: 0, is_day: 1 }, hourly: { time: [], temperature_2m: [], weather_code: [] },
      daily: { time: ["2026-12-14", "2026-12-15"], weather_code: [0, 0], temperature_2m_max: [1, 1], temperature_2m_min: [0, 0], ...daily },
      current_units: { temperature_2m: "°C" }, utc_offset_seconds: offset,
    } as Weather["data"]);
    const tenOClock = Date.parse("2026-12-14T09:00:00Z"); // 10:00 at the place (UTC+1)
    const reading = sunFromWeather(data({ sunrise: ["2026-12-14T08:00", "2026-12-15T08:01"], sunset: ["2026-12-14T16:00", "2026-12-15T16:00"], daylight_duration: [28_800, 28_740] }), tenOClock);
    expect(reading.state).toMatchObject({ kind: "day", t: .25, left: 360 });
    expect(reading).toMatchObject({ rise: "08:00", set: "16:00" });
    expect(sunFromWeather(data({}), tenOClock).state).toEqual({ kind: "unknown" });
    expect(sunFromWeather(data({ sunrise: ["2026-12-14T00:00", ""], sunset: ["2026-12-14T00:00", ""], daylight_duration: [0, 0] }), tenOClock).state).toEqual({ kind: "polarNight" });
    expect(sunFromWeather(data({ sunrise: ["2026-12-14T00:00", ""], sunset: ["2026-12-15T00:00", ""], daylight_duration: [86_400, 86_400] }), tenOClock).state).toEqual({ kind: "polarDay" });
    // A forecast without today (very old weather) says nothing either.
    expect(sunFromWeather(data({ sunrise: ["2026-12-14T08:00"] }), Date.parse("2026-12-20T09:00:00Z")).state).toEqual({ kind: "unknown" });
    expect(sunFromWeather(undefined).state).toEqual({ kind: "unknown" });
  });
  it("puts the sun at the arc's ends and top", () => {
    expect(arcPoint(0, 120, 104, 96, 84).y).toBeCloseTo(104);
    expect(arcPoint(0, 120, 104, 96, 84).x).toBeCloseTo(24);
    expect(arcPoint(1, 120, 104, 96, 84).x).toBeCloseTo(216);
    expect(arcPoint(.5, 120, 104, 96, 84).y).toBeCloseTo(20);
    expect(arcPoint(2, 120, 104, 96, 84).x).toBeCloseTo(216);
  });
});

describe("clock fields in a profile", () => {
  it("map older clocks to their design and keep their look", () => {
    expect(designOf({})).toBe("digital");
    expect(designOf({ clockStyle: "analog" })).toBe("analog");
    expect(designOf({ clockStyle: "analog", clockDesign: "flip" })).toBe("flip");
    const old = clockOptions({ showDate: true }, ctx);
    expect(old).toMatchObject({ design: "digital", date: "long", weekday: true, week: false, color: "theme", glow: false, seconds: false });
    expect(clockOptions({ clockStyle: "analog", clockFace: "ring" }, ctx)).toMatchObject({ design: "analog", face: "ring", numbers: "none", hands: "classic" });
  });
  it("write digital and analog in the older form, every other design as clockDesign", () => {
    expect(withDesign({ clockStyle: "analog" }, "digital")).toEqual({ clockDesign: undefined, clockStyle: undefined });
    expect(withDesign({}, "analog")).toEqual({ clockDesign: undefined, clockStyle: "analog" });
    expect(withDesign({ clockZones: [{ zone: "UTC" }] }, "words")).toEqual({ clockDesign: "words", clockStyle: undefined });
    expect(withDesign({ clockZones: [{ zone: "UTC" }] }, "world").clockZones).toEqual([{ zone: "UTC" }]);
  });
  it("offer a design only its own options (no seconds on a word clock, Flip always moves)", () => {
    expect(clockOptions({ clockDesign: "words", showSeconds: true }, ctx).seconds).toBe(false);
    expect(clockOptions({ clockDesign: "dayarc", showDate: true }, ctx).date).toBe("off");
    expect(clockOptions({ clockDesign: "flip" }, { ...ctx, reducedMotion: true }).motion).toBe(true);
    expect(clockOptions({ clockDesign: "minimal" }, { ...ctx, reducedMotion: true }).motion).toBe(false);
    expect(clockOptions({ clockDesign: "minimal", clockMotion: "on" }, { ...ctx, reducedMotion: true }).motion).toBe(true);
    expect(clockOptions({ clockDesign: "minimal", clockMotion: "off" }, { ...ctx, reducedMotion: false }).motion).toBe(false);
    expect(clockOptions({ clockDesign: "led" }, ctx).glow).toBe(true);
    expect(clockOptions({ clockDesign: "led", clockGlow: false }, ctx).glow).toBe(false);
    expect(clockOptions({ clockDesign: "words" }, { ...ctx, language: "en" }).words).toBe("en");
    expect(clockOptions({ clockDesign: "world", timeZone: "UTC", clockZones: [{ zone: "Asia/Tokyo" }] }, ctx).places).toEqual([{ zone: "UTC", label: undefined }, { zone: "Asia/Tokyo", label: undefined }]);
  });
  it("accept the new fields only on a clock and only in their shape", () => {
    const good: WidgetConfig = { clockDesign: "world", clockColor: "own", clockOwnColor: "#55aaff", clockFontFamily: "Bahnschrift", clockHours: "12", clockDateStyle: "short",
      clockWeekday: false, clockWeek: true, clockGlow: true, clockMotion: "on", clockWords: "en", clockWordDots: false, clockWordRegional: true,
      clockZones: [{ zone: "Asia/Tokyo", label: "Tokio" }, { zone: "America/New_York" }], clockDial: "orbit" };
    expect(validFeatureConfig("clock", { ...good })).toBe(true);
    for (const id of clockDesignIds) expect(validClockFields("clock", { clockDesign: id })).toBe(true);
    expect(validFeatureConfig("weather", { clockDesign: "flip" })).toBe(false);
    for (const bad of [{ clockDesign: "hologram" }, { clockColor: "red" }, { clockOwnColor: "blue" }, { clockFontFamily: "x\";}" }, { clockHours: "13" },
      { clockDateStyle: "medium" }, { clockWeek: "yes" }, { clockMotion: "sometimes" }, { clockWords: "fr" },
      { clockZones: [{ zone: "Mars/Olympus" }] }, { clockZones: [{ zone: "UTC" }, { zone: "UTC" }] }, { clockZones: [{ zone: "UTC", label: "x".repeat(41) }] },
      { clockZones: [{ zone: "UTC" }, { zone: "Asia/Tokyo" }, { zone: "Europe/Paris" }, { zone: "Europe/Rome" }] }, { clockZones: [{ zone: "UTC", secret: 1 }] }, { clockFace: "square" }, { clockFace: "orbit" }, { clockDial: "ring" }, { clockDial: "spiral" }])
      expect(validFeatureConfig("clock", bad as never), JSON.stringify(bad)).toBe(false);
  });
  it("keep a clock of a newer version with a design this one does not know, as a digital clock", () => {
    expect(repairClockConfig({ clockDesign: "aurora" as never, clockDial: "spiral" as never, clockHands: "needle" as never })).toBe(true);
    const profile = defaultProfile();
    const clock = profile.layouts.standard[0].widgets.find((w) => w.kind === "clock")!;
    clock.config = { clockDesign: "aurora" as never, clockFace: "spiral" as never, showDate: false };
    const { profile: loaded, repairs } = loadRepairedProfile(JSON.parse(JSON.stringify(profile)));
    const kept = loaded.layouts.standard[0].widgets.find((w) => w.id === clock.id)!;
    expect(kept.config).toEqual({ showDate: false });
    expect(repairs).toContain("widget:clock");
  });
});

describe("the analog dials of 0.34 and older versions", () => {
  /** The clock rule of 0.33's featureConfig.ts: clockFace one of its four dials; fields it does not know are ignored. */
  const valid033 = (c: WidgetConfig) => c.clockFace === undefined || ["classic", "minimal", "ring", "dots"].includes(c.clockFace);
  it("keep clockFace on a dial 0.33 knows and put orbit and sector into clockDial", () => {
    for (const dial of ["orbit", "sector"] as const) {
      const written = withFace({ clockStyle: "analog", clockFace: "ring", clockNumbers: "all" }, dial);
      expect(written).toEqual({ clockStyle: "analog", clockNumbers: "all", clockDial: dial });
      expect(valid033(written)).toBe(true);
      expect(validFeatureConfig("clock", written)).toBe(true);
      // 0.34 reads the new dial; 0.33 draws its classic dial instead of leaving the clock out.
      expect(clockOptions(written, ctx).face).toBe(dial);
      expect(faceOf({ ...written, clockDial: undefined })).toBe("classic");
    }
  });
  it("go back to an older dial without leaving the new one behind", () => {
    expect(withFace({ clockStyle: "analog", clockDial: "orbit" }, "ring")).toEqual({ clockStyle: "analog", clockFace: "ring" });
    expect(withFace({ clockStyle: "analog", clockDial: "sector" }, "classic")).toEqual({ clockStyle: "analog" });
    expect(withFace({ clockStyle: "analog", clockFace: "dots" }, "classic")).toEqual({ clockStyle: "analog" });
  });
  it("read profiles of 0.33 and earlier as before", () => {
    expect(clockOptions({ clockStyle: "analog", clockFace: "dots" }, ctx)).toMatchObject({ design: "analog", face: "dots", numbers: "none" });
    expect(clockOptions({ clockStyle: "analog" }, ctx)).toMatchObject({ face: "classic", numbers: "quarters" });
  });
  it("survive saving and loading, and move a dial written into clockFace by an earlier build to clockDial", () => {
    const profile = defaultProfile();
    const clock = profile.layouts.standard[0].widgets.find((w) => w.kind === "clock")!;
    clock.config = withFace({ clockStyle: "analog" }, "sector");
    let loaded = loadRepairedProfile(JSON.parse(JSON.stringify(profile)));
    expect(loaded.repairs).toEqual([]);
    expect(loaded.profile.layouts.standard[0].widgets.find((w) => w.id === clock.id)!.config).toEqual({ clockStyle: "analog", clockDial: "sector" });
    clock.config = { clockStyle: "analog", clockFace: "orbit" as never };
    loaded = loadRepairedProfile(JSON.parse(JSON.stringify(profile)));
    expect(loaded.profile.layouts.standard[0].widgets.find((w) => w.id === clock.id)!.config).toEqual({ clockStyle: "analog", clockDial: "orbit" });
    expect(loaded.repairs).toContain("widget:clock");
  });
});
