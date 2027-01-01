// The clock screen saver of a phone or tablet with a design and info lines (0.34): the clock drawn by ClockFace, the
// date, and the weather and next appointment only with the device's data areas, asked from the PC without a widget and
// only while the saver shows; without a design and lines it stays the plain dim time. A stand-in host (fakeDeck);
// invented data only.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { defaultProfile } from "../profile";
import { fakeDeck } from "../test/fakeDeck";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render, settle } from "../test/dom";
import { setTransport, webviewTransport } from "../transport";
import type { Snapshot, Weather } from "../types";
import type { LinkState, RemoteLink } from "./remoteLink";
import { saverLines } from "./SaverPanel";
import type { Scope } from "./scopes";
import { cleanStandby, saverDesigns, Standby, type StandbySettings } from "./Standby";
import { RemoteLinkContext } from "./useLink";

function fakeLink(scopes: Scope[] | null): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "control",
    name: "Demo-Pixel", haScripts: false, pcActions: false, lastConnected: null, everOpen: true, identify: null } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
const weather = {
  provider: "Open-Meteo", updatedAt: "2026-12-20T12:00:00Z",
  data: { current: { time: "2026-12-20T12:00", temperature_2m: 4.4, weather_code: 3, is_day: 1 }, hourly: { time: ["2026-12-20T12:00"], temperature_2m: [4] },
    daily: { time: ["2026-12-20"], temperature_2m_max: [6], temperature_2m_min: [1] } },
} as unknown as Weather;
const events = { failed: [], events: [
  { calendar: "Familie", title: "Vorbei", start: "2026-12-20T08:00:00", end: "2026-12-20T09:00:00", allDay: false },
  { calendar: "Familie", title: "Zahnarzt", start: "2026-12-21T09:30:00", end: "2026-12-21T10:30:00", allDay: false },
] };
const saver = () => document.querySelector<HTMLElement>(".remote-saver");
const lines = () => [...saver()!.querySelectorAll(".remote-saver-info > *")].map((line) => line.textContent);
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method);
const onPhone = (settings: StandbySettings, scopes: Scope[] | null) => render(
  <RemoteLinkContext.Provider value={fakeLink(scopes)}><Standby settings={settings}><span>Widget</span></Standby></RemoteLinkContext.Provider>);
const sleep = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); await settle(); };
/** What the PC gives a device that may see the weather, which is on there. */
const withWeather = () => { const profile = defaultProfile(); profile.settings.weather = { ...profile.settings.weather, enabled: true, name: "Testort", latitude: 50, longitude: 10 }; return profile; };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0));
  fakeDeck.reset({ profile: withWeather(), snapshot: { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ id: "calendar.demo", domain: "calendar", state: "off", name: "Familie" }] } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "weather.read" ? weather : method === "ha.events" ? events : undefined);
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); setTransport(webviewTransport(), "panel"); });

describe("the clock screen saver with a design and info lines", () => {
  it("draws the chosen design, the date and the data the device may see, asked only while it shows", async () => {
    await onPhone({ dimNight: false, saver: "clock", saverMinutes: 1, shift: true, clockDesign: "flip", infoDate: true, infoWeather: true, infoCalendar: true },
      ["system", "weather", "homeAssistant", "calendar"]);
    expect(calls("weather.read")).toHaveLength(0);
    expect(calls("ha.events")).toHaveLength(0);
    await sleep(60_000);
    const face = saver()!.querySelector(".remote-saver-face .cf");
    expect(face?.getAttribute("role")).toBe("img");
    expect(face?.getAttribute("aria-label")).toMatch(/^12:01/);
    // The words of the Standby page; the symbol says the sky.
    expect(lines()).toEqual(["Sonntag, 20. Dezember", "4°Heute bis 6°", "Morgen 09:30 Zahnarzt"]);
    expect(saver()!.querySelector(".ot-sky svg")!.getAttribute("aria-label")).toBe("Bedeckt");
    // A device sends no place and no widget: the PC takes its saved place and checks the layout's saver itself.
    expect(calls("weather.read")[0][1]).toEqual({});
    expect(calls("ha.events")[0][1]).toEqual({});
  });

  it("shows nothing a device may not see: without the data areas no weather and no appointment, and nothing is asked", async () => {
    await onPhone({ dimNight: false, saver: "clock", saverMinutes: 1, shift: false, infoDate: true, infoWeather: true, infoCalendar: true }, ["system", "homeAssistant"]);
    await sleep(60_000);
    expect(lines()).toEqual(["Sonntag, 20. Dezember"]);
    expect(calls("weather.read")).toHaveLength(0);
    expect(calls("ha.events")).toHaveLength(0);
    // Without a design the clock stays the plain dim time.
    expect(saver()!.querySelector("time")?.textContent).toBe("12:01");
    expect(saver()!.querySelector(".cf")).toBeNull();
    expect(saverLines({ infoWeather: true, infoCalendar: true }, null)).toEqual({ date: false, weather: false, calendar: false });
    expect(saverLines({ infoCalendar: true }, ["calendar"])).toEqual({ date: false, weather: false, calendar: false });
  });

  it("leaves a line out when the PC has no answer, never inventing one", async () => {
    fakeDeck.actions.run.mockImplementation(async () => undefined);
    await onPhone({ dimNight: false, saver: "clock", saverMinutes: 1, shift: false, infoWeather: true, infoCalendar: true }, ["weather", "homeAssistant", "calendar"]);
    await sleep(60_000);
    expect(lines()).toEqual([]);
  });

  it("keeps the saver's choices only when valid and offers every design but the world clock", () => {
    expect(cleanStandby({ dimNight: false, saver: "clock", saverMinutes: 5, shift: true, clockDesign: "words", infoDate: true, infoWeather: "yes", infoCalendar: false }))
      .toEqual({ dimNight: false, saver: "clock", saverMinutes: 5, shift: true, clockDesign: "words", infoDate: true });
    // A design of a newer version (or the world clock) is the plain time.
    expect(cleanStandby({ dimNight: false, saver: "clock", saverMinutes: 5, shift: true, clockDesign: "aquarium" })).not.toHaveProperty("clockDesign");
    expect(cleanStandby({ dimNight: false, saver: "clock", saverMinutes: 5, shift: true, clockDesign: "world" })).not.toHaveProperty("clockDesign");
    expect(saverDesigns).toHaveLength(13);
    expect(saverDesigns).not.toContain("world");
  });
});
