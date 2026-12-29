// An own length for the timers: the fields, the checks and the words (ownLength.ts); the history's rules (kitchenTimer.ts)
// and the repeating alarm's ticking (repeatAlarm.ts). Pure functions; fake timers for the alarm.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALARM_MAX_MS, forgetTimers, knownTimers, MAX_RECENT, recentOf, rememberOwn, takeTimers } from "./kitchenTimer";
import { digitsOf, OWN_MAX_SECONDS, ownClock, ownProblem, ownWords, secondsOf, stepped, textOf, wordsFit } from "./ownLength";
import { REPEAT_MS, repeatAlarm } from "./repeatAlarm";

describe("the fields of an own length", () => {
  it("carries seconds into minutes and hours, and back", () => {
    expect(textOf(90)).toEqual({ h: "0", m: "1", s: "30" });
    expect(textOf(2 * 3600 + 5 * 60 + 9)).toEqual({ h: "2", m: "5", s: "9" });
    expect(secondsOf({ h: "0", m: "2", s: "10" })).toBe(130);
    // A field may hold more than its usual range while typing: 90 minutes are 5400 seconds.
    expect(secondsOf({ h: "", m: "90", s: "" })).toBe(5400);
    expect(secondsOf(textOf(OWN_MAX_SECONDS))).toBe(OWN_MAX_SECONDS);
  });

  it("takes digits only and as many as the field holds", () => {
    expect(digitsOf("1:30", "m")).toBe("130");
    expect(digitsOf("ab12c", "h")).toBe("12");
    expect(digitsOf("12345", "s")).toBe("123");
    expect(digitsOf("", "m")).toBe("");
  });

  it("allows 1 second up to the longest length and says what is wrong otherwise", () => {
    expect(ownProblem(0, OWN_MAX_SECONDS)).toBe("zero");
    expect(ownProblem(1, OWN_MAX_SECONDS)).toBeNull();
    expect(ownProblem(OWN_MAX_SECONDS, OWN_MAX_SECONDS)).toBeNull();
    expect(ownProblem(OWN_MAX_SECONDS + 1, OWN_MAX_SECONDS)).toBe("toolong");
    // A clip begins at five seconds.
    expect([ownProblem(4, 300, 5), ownProblem(5, 300, 5), ownProblem(300, 300, 5), ownProblem(301, 300, 5)]).toEqual(["zero", null, null, "toolong"]);
  });

  it("steps by an hour, a minute or five seconds, carries, and stays between 0 and the maximum", () => {
    expect(stepped(55, "s", 1, OWN_MAX_SECONDS)).toBe(60);
    expect(stepped(60, "m", -1, OWN_MAX_SECONDS)).toBe(0);
    expect(stepped(3, "s", -1, OWN_MAX_SECONDS)).toBe(0);
    expect(stepped(OWN_MAX_SECONDS - 10, "h", 1, OWN_MAX_SECONDS)).toBe(OWN_MAX_SECONDS);
  });

  it("names a length in words and as a clock", () => {
    expect(ownWords(90)).toBe("1 Min 30 s");
    expect(ownWords(3600)).toBe("1 Std");
    expect(ownWords(2 * 3600 + 5)).toBe("2 Std 5 s");
    expect(ownWords(1)).toBe("1 s");
    expect(ownClock(90)).toBe("1:30");
    expect(ownClock(3723)).toBe("1:02:03");
  });
});

describe("the last own lengths", () => {
  it("puts the newest first, each length once, at most five", () => {
    let recent: number[] = [];
    for (const seconds of [90, 130, 45, 90, 600, 7, 8]) recent = rememberOwn(recent, seconds);
    expect(recent).toEqual([8, 7, 600, 90, 45]);
    expect(recent).toHaveLength(MAX_RECENT);
  });

  it("takes only valid whole seconds from an answer, each once", () => {
    expect(recentOf([90, 90, 0, -5, 1.5, "60", null, 86401, 130])).toEqual([90, 130]);
    expect(recentOf(undefined)).toEqual([]);
    expect(recentOf([1, 2, 3, 4, 5, 6, 7])).toEqual([1, 2, 3, 4, 5]);
  });

  it("is part of what the host reports for a timer, together with a repeating alarm's start", () => {
    forgetTimers();
    takeTimers({ now: 1000, timers: { t: { duration: 90, end: null, remaining: 90, dndSet: false, rang: null, recent: [90, 130], ringing: 900 } } });
    expect(knownTimers().t.recent).toEqual([90, 130]);
    expect(knownTimers().t.ringing).toBe(900);
    // An older host (or a timer never used) says neither: no history, no alarm.
    takeTimers({ now: 1000, timers: { u: { duration: 60, end: null, remaining: 60, dndSet: false } } });
    expect(knownTimers().u.recent).toEqual([]);
    expect(knownTimers().u.ringing).toBeNull();
    forgetTimers();
  });
});

describe("the repeating alarm", () => {
  beforeEach(() => { vi.useFakeTimers({ now: 1_000_000, toFake: ["setInterval", "clearInterval", "Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("plays again and again until it is ended", () => {
    const play = vi.fn();
    const stop = repeatAlarm(play, Date.now(), Date.now);
    expect(play).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REPEAT_MS * 3 + 10);
    expect(play).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(REPEAT_MS * 5);
    expect(play).toHaveBeenCalledTimes(3);
  });

  it("stops by itself after half an hour", () => {
    const play = vi.fn();
    repeatAlarm(play, Date.now(), Date.now);
    vi.advanceTimersByTime(ALARM_MAX_MS - 10);
    const before = play.mock.calls.length;
    expect(before).toBeGreaterThan(400);
    vi.advanceTimersByTime(REPEAT_MS * 4);
    const after = play.mock.calls.length;
    vi.advanceTimersByTime(REPEAT_MS * 40);
    expect(play.mock.calls.length).toBe(after);
    expect(after - before).toBeLessThanOrEqual(1);
  });

  it("does not start for an alarm that ran out long ago, and a failing tone does not end it", () => {
    const late = vi.fn();
    repeatAlarm(late, Date.now() - ALARM_MAX_MS - 1, Date.now);
    vi.advanceTimersByTime(REPEAT_MS * 3);
    expect(late).not.toHaveBeenCalled();
    const broken = vi.fn(() => { throw new Error("no sound device"); });
    const stop = repeatAlarm(broken, Date.now(), Date.now);
    vi.advanceTimersByTime(REPEAT_MS * 2 + 10);
    expect(broken).toHaveBeenCalledTimes(2);
    stop();
  });
});

describe("the words of a history chip", () => {
  it("are shown only when they fit in full next to the icon and the clock", () => {
    // 18 px icon, 34 px clock, 70 px words, two 8 px gaps = 138 px.
    expect(wordsFit(138, [18, 34, 70], 8)).toBe(true);
    expect(wordsFit(137, [18, 34, 70], 8)).toBe(false);
    expect(wordsFit(100, [18, 34, 70], 8)).toBe(false);
    expect(wordsFit(0, [], 8)).toBe(true);
  });
});