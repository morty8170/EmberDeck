// What the calendar on a phone or tablet says, in German and in English (with 24 hours and with AM/PM): which appointment is
// the next one, when each one is in long and in short, and where. Invented data; the clock stands at Wednesday, 16 December
// 2026, 10:00.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "../extraWidgets";
import { setHour12 } from "../calendarTime";
import { setLanguage } from "../i18n";
import { agenda, dayWords, inWords, isRunning, leafWords, rangeOf, rowLines, rowWhen, sheetWhen, timeInFull, whenWords, whereWords } from "./agendaWords";

const day = (offset: number, hour = 0, minute = 0) => new Date(2026, 11, 16 + offset, hour, minute).getTime();
const now = day(0, 10);
const bare = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const timed = (title: string, from: number, to: number, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ calendar: "Familie", title, start: new Date(from).toISOString(), end: new Date(to).toISOString(), allDay: false, ...more });
/** Whole days: the end is the day after the last one, as Home Assistant says it. */
const whole = (title: string, from: number, days = 1): CalendarEvent => ({ calendar: "Familie", title, start: bare(day(from)), end: bare(day(from + days)), allDay: true });
const one = (event: CalendarEvent, at = now) => agenda([event], at)[0];
/** English as somebody has it: "en-GB" with 24 hours, "en-US" with AM and PM ("Uhrzeit" in the settings). */
const english = (tag: string) => { setLanguage("en"); setHour12(tag === "en-US"); vi.spyOn(navigator, "language", "get").mockReturnValue(tag); };
/** The narrow space some browsers put before AM and PM. */
const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, " ");
afterEach(() => { setLanguage("de"); setHour12(false); vi.restoreAllMocks(); });

describe("the next appointment", () => {
  const titles = (events: CalendarEvent[], at = now) => agenda(events, at).map((a) => a.title);
  it("is the earliest one that is not over, the others follow by time", () => {
    expect(titles([timed("Training", day(0, 18), day(0, 19)), timed("Vorbei", day(0, 8), day(0, 9)), timed("Zahnarzt", day(0, 11), day(0, 12)), timed("Kino", day(1, 20), day(1, 22))]))
      .toEqual(["Zahnarzt", "Training", "Kino"]);
  });
  it("is one with a time before a whole day of the same day", () => {
    expect(titles([whole("Geburtstag", 0), timed("Zahnarzt", day(0, 11), day(0, 12))])).toEqual(["Zahnarzt", "Geburtstag"]);
    expect(titles([whole("Geburtstag", 0), timed("Kino", day(1, 20), day(1, 22))])).toEqual(["Geburtstag", "Kino"]);
  });
  it("is what goes on now, but not what has gone on for days", () => {
    expect(titles([timed("Zahnarzt", day(0, 11), day(0, 12)), timed("Besprechung", day(0, 9, 30), day(0, 10, 30))])[0]).toBe("Besprechung");
    expect(titles([whole("Ferien", -3, 12), timed("Kino", day(1, 20), day(1, 22))])).toEqual(["Kino", "Ferien"]);
    expect(titles([whole("Ferien", -3, 12)])).toEqual(["Ferien"]);
    // Late in the evening: the party that began yesterday still goes on.
    expect(titles([timed("Feier", day(-1, 20), day(0, 2)), timed("Zahnarzt", day(0, 11), day(0, 12))], day(0, 1))[0]).toBe("Feier");
  });
  it("keeps its key when the list is read again, and twins have their own", () => {
    const doctor = timed("Zahnarzt", day(0, 11), day(0, 12)), early = timed("Früh", day(0, 10, 5), day(0, 10, 10));
    expect(agenda([doctor], now)[0].key).toBe(agenda([early, doctor], now).find((a) => a.title === "Zahnarzt")!.key);
    expect(new Set(agenda([doctor, doctor], now).map((a) => a.key)).size).toBe(2);
  });
  it("has a name even without a title, and an unreadable start does not lose it", () => {
    expect(one(timed(" ", day(0, 11), day(0, 12))).title).toBe("Termin");
    expect(titles([{ ...timed("Offen", day(0, 11), day(0, 12)), start: "?" }])).toEqual(["Offen"]);
  });
});

describe("when it is, the longest wording first", () => {
  it("today: with how long it is until then", () => {
    expect(whenWords(one(timed("Zahnarzt", day(0, 10, 40), day(0, 11, 40))), now)).toEqual(["Heute, 10:40 – 11:40 · in 40 Min.", "Heute, 10:40 · in 40 Min.", "10:40 · in 40 Min.", "Heute, 10:40", "10:40"]);
    expect(whenWords(one(timed("Training", day(0, 18, 30), day(0, 19))), now)[0]).toBe("Heute, 18:30 – 19:00 · in 9 Std.");
    expect(whenWords(one(timed("Konzert", day(0, 22, 30), day(0, 23))), now)[0]).toBe("Heute, 22:30 – 23:00");
    // A time without a day is today's: only then it may stand alone.
    expect(whenWords(one(timed("Konzert", day(0, 22, 30), day(0, 23))), now).at(-1)).toBe("22:30");
    for (const offset of [1, 3, 9]) expect(whenWords(one(timed("Konzert", day(offset, 22, 30), day(offset, 23))), now).at(-1)).toMatch(/\D+22:30$/);
  });
  it("tomorrow, in the week and later: never a weekday that could be another week's", () => {
    expect(whenWords(one(timed("Kino", day(1, 20), day(1, 22))), now)).toEqual(["Morgen, 20:00 – 22:00", "Morgen, 20:00", "Do, 20:00"]);
    expect(whenWords(one(timed("Kino", day(3, 20), day(3, 22))), now)).toEqual(["Samstag, 19. Dez. · 20:00 – 22:00", "Samstag, 20:00 – 22:00", "Samstag, 20:00", "Sa, 20:00"]);
    expect(whenWords(one(timed("Kino", day(7, 20), day(7, 22))), now).join()).not.toMatch(/Mittwoch, \d\d:|Mi, \d\d:/);
    expect(dayWords(day(7), now)).toEqual(["Mittwoch, 23. Dez.", "Mi., 23. Dez.", "23. Dez."]);
  });
  it("going on: until when; whole days: until which one", () => {
    const meeting = one(timed("Besprechung", day(0, 9, 30), day(0, 11, 15)));
    expect(isRunning(meeting, now)).toBe(true);
    expect(whenWords(meeting, now)).toEqual(["Läuft gerade · bis 11:15", "Jetzt · bis 11:15", "bis 11:15"]);
    expect(whenWords(one(whole("Geburtstag", 0)), now)).toEqual(["Heute, ganztägig", "Heute"]);
    expect(whenWords(one(whole("Ferien", -3, 12)), now)[0]).toBe("Heute, bis 24. Dez.");
    expect(whenWords(one(whole("Ferien", 1, 12)), now)[0]).toBe("Morgen, bis 28. Dez.");
    // Over midnight: the day it ends on.
    expect(whenWords(one(timed("Nachtzug", day(0, 9), day(1, 7))), now)[0]).toBe("Läuft gerade · bis Do, 07:00");
  });
  it("in English with 24 hours", () => {
    english("en-GB");
    expect(whenWords(one(timed("Dentist", day(0, 10, 40), day(0, 11, 40))), now)[0]).toBe("Today, 10:40 – 11:40 · in 40 min");
    expect(whenWords(one(timed("Cinema", day(7, 20), day(7, 22))), now)[0]).toBe("Wednesday 23 Dec · 20:00 – 22:00");
    expect(whenWords(one(timed("Team call", day(0, 9, 30), day(0, 11, 15))), now)[0]).toBe("Happening now · until 11:15");
    expect(whenWords(one(whole("Alex's birthday", 1)), now)[0]).toBe("Tomorrow, all day");
    expect(whenWords(one(whole("Holidays", 0, 9)), now)[0]).toBe("Today, until 24 Dec");
  });
  it("in English with AM and PM, said once where both are the same", () => {
    english("en-US");
    expect(plain(rangeOf(day(0, 10, 40), day(0, 11, 40)))).toBe("10:40 – 11:40 AM");
    expect(plain(rangeOf(day(0, 11), day(0, 12, 30)))).toBe("11:00 AM – 12:30 PM");
    expect(plain(whenWords(one(timed("Cinema", day(1, 20), day(1, 22))), now)[0])).toBe("Tomorrow, 8:00 – 10:00 PM");
    expect(plain(whenWords(one(timed("Cinema", day(7, 20), day(7, 22))), now)[0])).toBe("Wednesday, Dec 23 · 8:00 – 10:00 PM");
  });
  it("says how long it is until then as short as it is still right", () => {
    expect([1, 45, 60, 80, 179, 200, 540].map(inWords)).toEqual(["in 1 Min.", "in 45 Min.", "in 1 Std.", "in 1 Std. 20 Min.", "in 2 Std. 59 Min.", "in 3 Std.", "in 9 Std."]);
    setLanguage("en");
    expect([45, 80, 540].map(inWords)).toEqual(["in 45 min", "in 1 h 20 min", "in 9 h"]);
  });
});

describe("the parts of a row", () => {
  it("day and time, now and until when, a whole day", () => {
    expect(rowWhen(one(timed("Kino", day(1, 20), day(1, 22))), now)).toEqual({ day: "Morgen", time: "20:00" });
    expect(rowLines(one(timed("Kino", day(3, 20), day(3, 22))), now)[0]).toBe("Sa, 20:00");
    expect(rowLines(one(timed("Kino", day(9, 20), day(9, 22))), now)[0]).toBe("25. Dez. · 20:00");
    expect(rowLines(one(timed("Besprechung", day(0, 9), day(0, 11, 15))), now)).toEqual(["Jetzt · bis 11:15", "bis 11:15"]);
    expect(rowLines(one(whole("Geburtstag", 1)), now)[0]).toBe("Morgen, ganztägig");
    english("en-GB");
    expect(rowLines(one(timed("Cinema", day(3, 20), day(3, 22))), now)[0]).toBe("Sat, 20:00");
    expect(rowLines(one(whole("Birthday", 1)), now)[0]).toBe("Tomorrow, all day");
  });
  it("has a shorter wording for a narrow row, which still names its day", () => {
    expect(rowLines(one(timed("Kino", day(1, 20), day(1, 22))), now)).toEqual(["Morgen, 20:00", "Do, 20:00"]);
    expect(rowLines(one(whole("Ferien", 1, 12)), now)).toEqual(["Morgen, bis 28. Dez.", "Do, bis 28. Dez."]);
    english("en-US");
    expect(rowLines(one(timed("Cinema", day(1, 20), day(1, 22))), now).map(plain)).toEqual(["Tomorrow, 8:00 PM", "Thu, 8:00 PM"]);
    expect(rowLines(one(timed("Team call", day(0, 9), day(0, 11, 15))), now).map(plain)).toEqual(["Now · until 11:15 AM", "until 11:15 AM"]);
  });
  it("in the sheet, under its day: from and until", () => {
    expect(sheetWhen(one(timed("Kino", day(1, 20), day(1, 22))), now)).toEqual(["20:00", "22:00"]);
    expect(sheetWhen(one(timed("Feier", day(1, 20), day(2, 2))), now)).toEqual(["20:00", "bis Fr, 02:00"]);
    expect(sheetWhen(one(whole("Geburtstag", 1)), now)).toEqual(["Ganztägig"]);
    expect(sheetWhen(one(whole("Ferien", 1, 12)), now)).toEqual(["Ganztägig", "bis 28. Dez."]);
  });
  it("on the day's leaf: weekday and number", () => {
    expect(leafWords(day(1))).toEqual(["Do", "17"]);
    english("en-GB");
    expect(leafWords(day(1))).toEqual(["Thu", "17"]);
  });
});

describe("where it is, and all of it in the details", () => {
  const at = (location?: string) => whereWords(one(timed("Zahnarzt", day(0, 11), day(0, 12), { location })));
  it("all of the place, then without its last parts; else its calendar", () => {
    expect(at("Praxis am Markt, Musterstraße 12, 12345 Musterstadt")).toEqual(["Praxis am Markt, Musterstraße 12, 12345 Musterstadt", "Praxis am Markt, Musterstraße 12", "Praxis am Markt"]);
    expect(at("Praxis am Markt\nMusterstraße 12")).toEqual(["Praxis am Markt, Musterstraße 12", "Praxis am Markt"]);
    expect(at()).toEqual(["Familie"]);
  });
  it("of a link to a call only its site", () => {
    expect(at("https://meet.example.com/abc-defg?pwd=1")).toEqual(["meet.example.com"]);
    expect(at("https://www.example.com")).toEqual(["example.com"]);
  });
  it("the whole time, over several days with each of them", () => {
    expect(timeInFull(one(timed("Zahnarzt", day(0, 11), day(0, 12))))).toBe("11:00 – 12:00");
    expect(timeInFull(one(whole("Geburtstag", 1)))).toBe("Ganztägig");
    expect(timeInFull(one(whole("Ferien", 1, 12)))).toBe("Do., 17. Dez. – Mo., 28. Dez.");
    expect(timeInFull(one(timed("Nachtzug", day(1, 22), day(2, 7))))).toBe("Do., 17. Dez., 22:00 – Fr., 18. Dez., 07:00");
  });
});
