// The rule table of the Standby page "Klassisch" (standbyRules.ts): which one thing is huge, how calmly it changes, what the
// line below says about the appointments, and what the sky does next. Times around midnight, clock changes and calendars
// that are not there. Invented appointments.
import { describe, expect, it } from "vitest";
import { agentMinutes, appointmentLine, calmMs, minutesTo, nextAppointment, settle, skyAhead, things, timerLastMs, waitsLong, type Appointment, type Facts } from "./standbyRules";
import type { Weather } from "../types";

const at = (day: number, hour: number, minute = 0, second = 0) => new Date(2026, 11, day, hour, minute, second).getTime();
const event = (day: number, hour: number, minute = 0, length = 30, title = "Teamrunde"): Appointment => ({ title, start: at(day, hour, minute), end: at(day, hour, minute + length), allDay: false });
const wholeDay = (day: number, title = "Messe"): Appointment => ({ title, start: at(day, 0), end: at(day + 1, 0), allDay: true });
const facts = (now: number, more: Partial<Facts> = {}): Facts => ({ now, timers: [], events: [], agents: [], ...more });
const keys = (f: Facts) => things(f).map((one) => one.key);

describe("what is huge", () => {
  it("is the time while nothing else is due", () => {
    expect(things(facts(at(29, 14, 48), { events: [event(29, 15, 30)], timers: [{ id: "t", end: at(29, 15, 10) }] }))).toEqual([{ kind: "clock", key: "clock" }]);
    expect(keys(facts(at(29, 14, 48), { events: null }))).toEqual(["clock"]);
  });

  it("is an appointment from 15 minutes before until it begins", () => {
    const kind = (now: number) => things(facts(now, { events: [event(29, 15, 30)] }))[0].kind;
    expect(kind(at(29, 15, 14, 59))).toBe("clock");
    expect(kind(at(29, 15, 15))).toBe("appointment");
    expect(kind(at(29, 15, 29, 59))).toBe("appointment");
    expect(kind(at(29, 15, 30))).toBe("clock");
    // A whole day begins at midnight without anybody having to be somewhere.
    expect(things(facts(at(28, 23, 50), { events: [wholeDay(29)] }))[0].kind).toBe("clock");
  });

  it("counts over midnight and over the change of the clocks", () => {
    expect(things(facts(at(28, 23, 50), { events: [event(29, 0, 2)] }))[0].kind).toBe("appointment");
    expect(minutesTo(at(29, 0, 2), at(28, 23, 50))).toBe(12);
    // Real moments, not the numbers on the clock: the last Sunday in March has no 02:00 in Berlin.
    const start = Date.parse("2027-03-28T03:05:00+02:00"), now = Date.parse("2027-03-28T01:55:00+01:00");
    expect(minutesTo(start, now)).toBe(10);
    expect(things(facts(now, { events: [{ title: "Nachtzug", start, end: start + 60_000, allDay: false }] }))[0].kind).toBe("appointment");
  });

  it("is a timer in its last five minutes, not before and not after", () => {
    const end = at(29, 15, 0), kind = (now: number) => things(facts(now, { timers: [{ id: "t", end }] }))[0].kind;
    expect(timerLastMs).toBe(300_000);
    expect(kind(end - timerLastMs - 1)).toBe("clock");
    expect(kind(end - timerLastMs)).toBe("timer");
    expect(kind(end - 1)).toBe("timer");
    expect(kind(end)).toBe("clock");
  });

  it("puts what is due first in front, then who waits, then the time", () => {
    const now = at(29, 15, 20), all = { events: [event(29, 15, 30)], agents: [{ name: "Claude" as const }, { name: "Codex" as const }] };
    expect(keys(facts(now, { ...all, timers: [{ id: "tea", end: now + 240_000 }] }))).toEqual(["timer:tea", expect.stringMatching(/^appointment:/), "agent:Claude", "agent:Codex", "clock"]);
    // The appointment comes sooner than the end of the timer.
    expect(keys(facts(at(29, 15, 28), { ...all, timers: [{ id: "tea", end: at(29, 15, 32) }] }))[0]).toMatch(/^appointment:/);
    expect(keys(facts(at(29, 14, 48), all))).toEqual(["agent:Claude", "agent:Codex", "clock"]);
  });

  it("is an agent that waits for ten minutes after its newest request, then the time again", () => {
    const claude = { name: "Claude" as const, since: at(29, 14, 31, 40), asked: at(29, 14, 31, 40) }, codex = { name: "Codex" as const };
    const first = (now: number, ...agents: Facts["agents"]) => things(facts(now, { agents }))[0].key;
    expect(agentMinutes).toBe(10);
    expect(first(at(29, 14, 31, 41), claude)).toBe("agent:Claude");
    expect(first(at(29, 14, 40, 59), claude)).toBe("agent:Claude");
    // At 14:41, as the clock on the page counts it, never later than ten minutes.
    expect(first(at(29, 14, 41), claude)).toBe("clock");
    expect(waitsLong(claude, at(29, 14, 41))).toBe(true);
    // A new request, of the same agent or of the other one, is huge again; the one that waited long stays a line.
    expect(first(at(29, 14, 50), { ...claude, asked: at(29, 14, 49) })).toBe("agent:Claude");
    expect(keys(facts(at(29, 14, 50), { agents: [claude, { ...codex, asked: at(29, 14, 50) }] }))).toEqual(["agent:Codex", "clock"]);
    // Over midnight, and with a request from a clock a little ahead.
    expect(first(at(30, 0, 4), { ...claude, asked: at(29, 23, 55) })).toBe("agent:Claude");
    expect(first(at(30, 0, 5), { ...claude, asked: at(29, 23, 55) })).toBe("clock");
    expect(first(at(29, 14, 30), claude)).toBe("agent:Claude");
    // Nobody knows since when: it stays.
    expect(first(at(29, 14, 50), codex)).toBe("agent:Codex");
  });

  it("takes the timer that ends first", () => {
    const now = at(29, 15, 0);
    expect(keys(facts(now, { timers: [{ id: "b", end: now + 200_000 }, { id: "a", end: now + 100_000 }] }))).toEqual(["timer:a", "timer:b", "clock"]);
  });
});

describe("the calm change", () => {
  const start = { key: "clock", since: 0 };
  it("keeps the same object while the same thing is due", () => {
    expect(settle(start, ["clock"], 99_999, false)).toBe(start);
  });
  it("shows a thing for at least ten seconds before the next one", () => {
    const agent = settle(start, ["agent:Claude", "clock"], calmMs, false);
    expect(agent).toEqual({ key: "agent:Claude", since: calmMs });
    // An appointment is due three seconds later: it waits until the ten are over.
    const due = ["appointment:1", "agent:Claude", "clock"];
    expect(settle(agent, due, calmMs + 3000, false)).toBe(agent);
    expect(settle(agent, due, 2 * calmMs, false)).toEqual({ key: "appointment:1", since: 2 * calmMs });
  });
  it("lets go at once of what is over, and does not flicker when it comes back", () => {
    const agent = { key: "agent:Claude", since: 50_000 }, answered = settle(agent, ["clock"], 51_000, false);
    expect(answered).toEqual({ key: "clock", since: 51_000 });
    // The next question two seconds later waits for its turn.
    expect(settle(answered, ["agent:Claude", "clock"], 53_000, false)).toBe(answered);
    expect(settle(answered, ["agent:Claude", "clock"], 51_000 + calmMs, false).key).toBe("agent:Claude");
  });
  it("never changes under a finger, not even when the thing is over", () => {
    const agent = { key: "agent:Claude", since: 0 };
    expect(settle(agent, ["clock"], 99_999, true)).toBe(agent);
    expect(settle(start, ["timer:tea", "clock"], 99_999, true)).toBe(start);
  });
  it("counts on when the clock was set back", () => {
    expect(settle({ key: "clock", since: 90_000 }, ["agent:Codex", "clock"], 10_000, false)).toEqual({ key: "agent:Codex", since: 10_000 });
  });
});

describe("the line about the appointments", () => {
  const line = (now: number, events: Appointment[] | null, sure = true) => appointmentLine(events, now, sure);
  it("names the next one today with the time until then", () => {
    expect(line(at(29, 14, 48), [event(29, 15, 30), event(29, 19, 0, 90, "Training")])).toEqual({ kind: "next", day: 0, event: event(29, 15, 30), minutes: 42 });
    expect(minutesTo(at(29, 15, 30), at(29, 14, 48, 30))).toBe(42);
  });
  it("says for ten minutes that it has begun", () => {
    const now = [event(29, 15, 30), event(29, 19)];
    expect(line(at(29, 15, 30), now)).toEqual({ kind: "now", event: now[0] });
    expect(line(at(29, 15, 39), now)?.kind).toBe("now");
    expect(line(at(29, 15, 40), now)).toMatchObject({ kind: "next", event: now[1] });
    // A short one ends sooner.
    expect(line(at(29, 15, 36), [event(29, 15, 30, 5)])?.kind).toBe("free");
  });
  it("says that today is free, with what comes tomorrow", () => {
    expect(line(at(3, 11, 20), [event(4, 9, 0, 60, "Wochenplanung")])).toEqual({ kind: "free", evening: false, next: event(4, 9, 0, 60, "Wochenplanung") });
    expect(line(at(3, 11, 20), [])).toEqual({ kind: "free", evening: false });
    // The day after tomorrow is not tomorrow.
    expect(line(at(3, 11, 20), [event(5, 9)])).toEqual({ kind: "free", evening: false });
    expect(line(at(3, 13), [])).toEqual({ kind: "free", evening: true });
  });
  it("names the appointment of tomorrow alone once the day is over, also past the end of a month and a year", () => {
    expect(line(at(29, 22, 40), [event(30, 9, 30, 30, "Zahnarzt")])).toMatchObject({ kind: "next", day: 1, event: { title: "Zahnarzt" } });
    expect(line(new Date(2026, 11, 31, 23, 59).getTime(), [{ title: "Neujahrslauf", start: new Date(2027, 0, 1, 11).getTime(), end: new Date(2027, 0, 1, 12).getTime(), allDay: false }])).toMatchObject({ kind: "next", day: 1 });
    // One minute later it is today.
    expect(line(at(30, 0), [event(30, 9, 30, 30, "Zahnarzt")])).toMatchObject({ kind: "next", day: 0, minutes: 570 });
    // At night nobody needs to hear that nothing is on.
    expect(line(at(29, 22, 40), [])).toBeNull();
    expect(line(at(29, 3), [])).toBeNull();
  });
  it("names a whole day when nothing with a time is left, and only today's", () => {
    expect(line(at(29, 10), [wholeDay(29), event(29, 12)])).toMatchObject({ kind: "next", event: { title: "Teamrunde" } });
    expect(line(at(29, 13), [wholeDay(29), event(29, 12)])).toEqual({ kind: "day", event: wholeDay(29) });
    expect(line(at(29, 13), [wholeDay(30)])).toEqual({ kind: "free", evening: true });
    // One of several days, in its middle.
    expect(line(at(30, 10), [{ ...wholeDay(29), end: at(1 + 31, 0) }])).toMatchObject({ kind: "day" });
  });
  it("never says that a day is free when it does not know", () => {
    expect(line(at(3, 11, 20), null)).toBeNull();
    // A calendar did not answer, or the list is old: what is known stays, "Heute frei" does not.
    expect(line(at(3, 11, 20), [], false)).toBeNull();
    expect(line(at(3, 11, 20), [event(4, 9)], false)).toMatchObject({ kind: "next", day: 1 });
    expect(line(at(3, 11, 20), [event(3, 12)], false)).toMatchObject({ kind: "next", day: 0 });
  });
  it("leaves out what cannot be read", () => {
    const broken = { title: "?", start: NaN, end: NaN, allDay: false };
    expect(nextAppointment([broken, event(29, 15, 30)], at(29, 14))?.title).toBe("Teamrunde");
    expect(line(at(29, 11), [broken])).toEqual({ kind: "free", evening: false });
  });
});

describe("what the sky does next", () => {
  const sky = (codes: Record<number, number>, chance: Record<number, number | null> = {}, now = "2026-12-29T14:48", current = 2): Weather["data"] => {
    const time = Array.from({ length: 48 }, (_, i) => `2026-12-${i < 24 ? 29 : 30}T${String(i % 24).padStart(2, "0")}:00`);
    return {
      current: { time: now, temperature_2m: 6, weather_code: current, is_day: 1 }, current_units: { temperature_2m: "°C" },
      hourly: { time, temperature_2m: time.map(() => 5), weather_code: time.map((_, i) => codes[i] ?? 2), precipitation_probability: time.map((_, i) => (i in chance ? chance[i] : codes[i] ? 80 : 0)) },
      daily: { time: ["2026-12-29", "2026-12-30"], weather_code: [2, 2], temperature_2m_min: [-1, 1], temperature_2m_max: [7, 5] },
    };
  };
  it("names the hour from which it rains or snows", () => {
    expect(skyAhead(sky({ 18: 61, 19: 61 }), "2026-12-29T14:48")).toEqual({ kind: "rain", hour: "2026-12-29T18:00" });
    expect(skyAhead(sky({ 17: 73 }), "2026-12-29T14:48")).toEqual({ kind: "snow", hour: "2026-12-29T17:00" });
    expect(skyAhead(sky({ 20: 95 }), "2026-12-29T14:48")).toEqual({ kind: "storm", hour: "2026-12-29T20:00" });
  });
  it("does not warn of an unlikely shower, nor of one far away", () => {
    expect(skyAhead(sky({ 18: 61 }, { 18: 20 }), "2026-12-29T14:48")).toEqual({ kind: "high", day: 0, value: 7 });
    expect(skyAhead(sky({ 30: 61 }), "2026-12-29T14:48")).toEqual({ kind: "high", day: 0, value: 7 });
    // Without a chance in the answer the code alone counts.
    expect(skyAhead(sky({ 18: 61 }, { 18: null }), "2026-12-29T14:48")).toEqual({ kind: "rain", hour: "2026-12-29T18:00" });
  });
  it("says what is while it already rains, and speaks of tomorrow in the evening", () => {
    expect(skyAhead(sky({ 15: 61 }, {}, "2026-12-29T14:48", 61), "2026-12-29T14:48")).toEqual({ kind: "now", code: 61 });
    expect(skyAhead(sky({}, {}, "2026-12-29T22:40"), "2026-12-29T22:40")).toEqual({ kind: "high", day: 1, value: 5 });
    expect(skyAhead(sky({}, {}, "2026-12-30T00:10"), "2026-12-30T00:10")).toEqual({ kind: "high", day: 0, value: 5 });
  });
});
