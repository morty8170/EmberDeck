// A phone or tablet whose clock is not the PC's (component test, happy-dom: the real deck over a link to a stand-in PC,
// test/devicePc.tsx). The player's place comes with a time of the PC's clock, so it has to be counted on that clock: a
// phone a minute ahead showed a title a minute further than it was, and 5 seconds forward would jump by 65. Invented data.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asked, card, connect, disconnect, later, pc, said, show } from "../test/devicePc";
import { cleanup, click, getByRole } from "../test/dom";
import { forgetHostTime } from "../hostClock";
import { forgetWeather } from "../keptWeather";
import { SleepTimerPanel } from "../SleepTimer";
import { forgetPlace } from "../useSeek";
import { nowhere } from "../standby/standbyNav";
import { DeviceModePage } from "./DeviceViews";
import { SaverPanel } from "./SaverPanel";

/** The phone's own clock at the start of each test. */
const NOW = new Date(2026, 11, 31, 9, 0, 0).getTime(), MINUTE = 60_000;
/** How far the phone's clock is ahead of the PC's (below 0: behind). */
let ahead = 0;
const pcNow = () => Date.now() - ahead, time = (late = 0) => new Date(pcNow() - late).toISOString();
/** Reported at 0:30, 40 seconds ago: at 1:10 now. */
const player = () => ({ available: true, source: "Demo.Player", title: "Slow Ember", artist: "Demo Band", playing: true, position: 30, positionAt: pcNow() - 40_000, duration: 600,
  controls: { play: true, next: true, previous: true, seek: true, shuffle: false, repeat: false } });
const place = () => /\d+:\d\d/.exec(document.querySelector(".media-timeline")?.textContent ?? "")?.[0];
const jumps: number[] = [];
const update = (data: object) => act(async () => { pc.tell({ event: "delta", data }); });
const open = async (minutes: number) => {
  ahead = minutes * MINUTE;
  pc.snapshot = { time: time(), media: player() };
  await show(card("media", { mediaSkip: true }));
};

beforeEach(() => {
  connect(NOW);
  forgetHostTime();
  forgetPlace();
  jumps.length = 0;
  pc.says = (method, args) => { if (method === "media.control") jumps.push(Math.round(args.position as number)); return undefined; };
});
afterEach(disconnect);

it.each([["the PC's", 0], ["a minute ahead", 1], ["a minute behind", -1], ["an hour ahead", 60]])("shows and changes the title's real place on a phone whose clock is %s", async (_, minutes) => {
  await open(minutes);
  expect(place()).toBe("1:10");
  await later(10_000);
  expect(place()).toBe("1:20");
  await click(getByRole("button", "5 Sekunden vor"));
  await click(getByRole("button", "5 Sekunden vor"));
  expect([jumps, asked("media.control"), place()]).toEqual([[85, 90], 2, "1:30"]);
});

it("goes by the message that was on its way the shortest", async () => {
  await open(1);
  for (const late of [4000, 1500, 0, 3000]) { await later(2000); await update({ time: time(late) }); }
  expect(place()).toBe("1:18");
  await click(getByRole("button", "5 Sekunden vor"));
  expect(jumps).toEqual([83]);
});

it("follows when the phone's clock is set right while the page is open", async () => {
  await open(-2);
  ahead = 0;
  for (let i = 0; i < 6; i++) { await later(2000); await update({ time: time() }); }
  await update({ media: player() });
  expect(place()).toBe("1:10");
  await click(getByRole("button", "5 Sekunden vor"));
  expect(jumps).toEqual([75]);
});

/* ---------------- everything else that says how long ago, how much longer, or no longer ---------------- */
// The PC's clock says the same in every test here; the phone's is right, or so many minutes off.
const iso = (minutes: number) => new Date(NOW + minutes * MINUTE).toISOString();
const sleeping = { active: true, mode: "time", paused: false, endsAt: NOW + 20 * MINUTE, left: 1200, total: 1800, fade: 60, fading: false };
const limits = (used: number) => ({ status: "Verbunden", installed: true, sessions: [], limitsAt: iso(-1), limits: { rateLimits: {
  primary: { usedPercent: used, windowDurationMins: 300, resetsAt: (NOW + 6 * MINUTE) / 1000 }, secondary: { usedPercent: used, windowDurationMins: 10_080, resetsAt: (NOW + 3 * 1440 * MINUTE) / 1000 } } } });
const hours = ["2026-12-31", "2027-01-01"].flatMap((day) => Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`)), days = ["2026-12-31", "2027-01-01"];
const answers: Record<string, unknown> = {
  "ha.events": { failed: [], events: [["Frühstück", -60, -4], ["Zahnarzt", 12, 42]].map(([title, from, to]) => ({ calendar: "Familie", title, start: iso(from as number), end: iso(to as number), allDay: false })) },
  "feeds.read": { feeds: [{ id: "f1", title: "Demo-News", ok: true, error: null, fetchedAt: NOW }], items: [{ id: "f1:1", feedId: "f1", title: "Schlagzeile", link: "https://example.com/1", summary: null, image: null, published: NOW - 25 * MINUTE }] },
  "notifications.list": [{ id: "hA0000000000000001", source: "Hardware", title: "Akku fast leer", message: "Noch 5 %.", priority: "high", time: iso(-25), read: false }],
  // (The provider does not answer: the weather from an hour ago.)
  "weather.read": { provider: "Open-Meteo", attribution: "Testdaten", updatedAt: iso(-60), stale: "Open-Meteo ist nicht erreichbar.", data: {
    current: { time: "2026-12-31T08:00", temperature_2m: 6, weather_code: 3, is_day: 1 }, hourly: { time: hours, temperature_2m: hours.map((_, i) => i % 24), weather_code: hours.map(() => 3) },
    daily: { time: days, weather_code: [3, 3], temperature_2m_max: [9, 9], temperature_2m_min: [1, 1] }, current_units: { temperature_2m: "°C" }, utc_offset_seconds: -new Date(NOW).getTimezoneOffset() * 60 } },
};
/** (Drawn by the phone's own clock, remote/Standby.tsx.) */
const Saver = () => <SaverPanel look={{ infoCalendar: true, infoWeather: true }} time={new Date()} shift={{ x: 0, y: 0 }} />;
const standbyPage = <DeviceModePage key="standby" mode="standby" nav={nowhere} />;
/** What a card says, to the eye and to a screen reader (without the screen saver's clock: that is the phone's own). */
const words = () => [said().replace(document.querySelector(".saver-time")?.textContent ?? "", ""), ...[...document.querySelectorAll("[title],[aria-label]")].flatMap((e) => [e.getAttribute("title"), e.getAttribute("aria-label")])].filter(Boolean).join(" | ");
const seen = async (place: ReactNode, minutes: number) => {
  cleanup();
  forgetHostTime();
  forgetWeather();
  ahead = minutes * MINUTE;
  vi.setSystemTime(NOW + ahead);
  await show(place);
  return words();
};

describe("what a phone says about the PC's times", () => {
  beforeEach(() => {
    pc.says = (method) => method in answers ? { result: answers[method] } : undefined;
    pc.snapshot = { time: iso(0), sleepTimer: sleeping, codex: limits(60), claude: limits(20), haStatus: "Verbunden", haControls: [{ entityId: "calendar.family", domain: "calendar", name: "Familie", state: "off" }] };
    pc.profile.settings.weather = { enabled: true, name: "Testort", latitude: 50, longitude: 10, unit: "celsius" };
    forgetWeather();
  });

  it.each<[string, ReactNode, RegExp, number]>([
    ["the minutes left on the sleep timer in an own widget", card("custom", { custom: { layout: "row", blocks: [{ id: "a", type: "value", label: "Musik", source: { kind: "system", field: "sleepLeft" } }] } }), /20/, 10],
    ["the next appointment", card("calendar"), /in 12 Min\./, 10],
    ["the screen saver's appointment", <Saver key="saver" />, /09:12 Zahnarzt in 12 Minuten/, 10],
    // (Ten hours ahead or behind it would be evening there: "Morgen bis".)
    ["the screen saver's weather", <Saver key="saver-sky" />, /6°Heute bis 9°/, 600],
    ["the Standby page", standbyPage, /09:00 *6°Heute bis 9°12MinZahnarzt um 09:12, bis 09:42/, 600],
    ["the headlines", card("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }] }), /vor 25 Min\./, 10],
    ["the notifications", card("notifications"), /vor 25 Min\./, 10],
    ["the usage limits", card("limits"), /60\u202f% genutzt/, 10],
    ["the weather of an hour ago", card("weather"), /6°/, 300],
  ])("is right whatever its own clock says: %s", async (_, place, shows, off) => {
    const right = await seen(place, 0);
    expect(right).toMatch(shows);
    expect(await seen(place, off)).toBe(right);
    expect(await seen(place, -off)).toBe(right);
  });

  it("gives a waiting agent its ten minutes on Standby by the PC's clock", async () => {
    const before = pc.says, waiting = (minutes: number) => { pc.says = (method, args) => method === "agents.activity" ? { result: { since: iso(-120), spans: [{ agent: "claude", state: "waiting", from: iso(-minutes), to: null }] } } : method === "ha.events" ? { result: { failed: [], events: [] } } : before(method, args); };
    pc.snapshot = { ...pc.snapshot, claude: { ...limits(20), waitingCount: 1 }, agentActivity: 3 };
    for (const off of [0, 30, -30]) {
      waiting(4);
      expect(await seen(standbyPage, off), `${off}`).toMatch(/Claude wartetAntworte am PC\./);
      waiting(12);
      const long = await seen(standbyPage, off);
      expect(long, `${off}`).toMatch(/Claude wartet auf dich/);
      expect(long, `${off}`).not.toMatch(/Antworte am PC/);
      expect(document.querySelector(".ot-clock")?.getAttribute("aria-label")).toBe("09:00");
    }
  });

  it("counts the sleep timer down on the PC's clock and says when it ends on the phone's own", async () => {
    for (const place of [card("timer", { timerMode: "sleep" }), <SleepTimerPanel key="panel" />]) for (const [minutes, ends] of [[0, "09:20"], [10, "09:30"], [-10, "09:10"]] as const) {
      const text = await seen(place, minutes);
      expect(text, `${minutes}`).toMatch(/20:00/);
      expect(text, `${minutes}`).toContain(ends);
    }
  });
});
