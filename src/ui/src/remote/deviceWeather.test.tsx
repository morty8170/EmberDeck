// Component tests (happy-dom, no PC): the weather on a phone or tablet wherever it shows – the weather card, the other side
// of the media card, the Standby view, the line of the screen saver, the day arc clock. The real deck and the real bridge
// over a link that goes away and comes back, as an iPhone's does whenever it sleeps or changes its network. Until 0.35.1 a
// read that fell into such a moment was repeated only a quarter of an hour later: "Wetter nicht erreichbar" on one card,
// beside another one that had its weather from before. The PC is a stand-in, its data invented.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeckProvider, useDeckStatus } from "../DeckContext";
import { defaultProfile, newWidget } from "../profile";
import { cleanup, render, settle } from "../test/dom";
import { setTransport, webviewTransport, type HostRequest, type TransportState } from "../transport";
import type { Profile, Weather, Widget } from "../types";
import { WidgetContent } from "../widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { DeviceModePage } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { SaverPanel } from "./SaverPanel";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const noon = new Date(2026, 11, 20, 12, 0, 0).getTime();

/** Weather with a temperature from 0 to 9, which is also the minute of its sunrise (what the day arc shows). */
function weather(temperature: number, more: Partial<Weather> = {}): Weather {
  const days = ["2026-12-20", "2026-12-21", "2026-12-22"], hours = days.flatMap((day) => Array.from({ length: 24 }, (_, hour) => `${day}T${String(hour).padStart(2, "0")}:00`));
  return {
    provider: "Open-Meteo", attribution: "Testdaten", updatedAt: new Date().toISOString(),
    data: {
      current: { time: "2026-12-20T12:00", temperature_2m: temperature, weather_code: 3, is_day: 1 },
      hourly: { time: hours, temperature_2m: hours.map(() => temperature), weather_code: hours.map(() => 3) },
      daily: { time: days, weather_code: [3, 3, 3], temperature_2m_max: days.map(() => temperature), temperature_2m_min: days.map(() => temperature),
        sunrise: days.map((day) => `${day}T08:0${temperature}`), sunset: days.map((day) => `${day}T16:00`), daylight_duration: days.map(() => 28_000) },
      current_units: { temperature_2m: "°C" }, utc_offset_seconds: -new Date(noon).getTimezoneOffset() * 60,
    },
    ...more,
  };
}

/** The PC at the other end of the link. */
const pc = {
  /** What it says to weather.read: the weather, an error, nothing at all, or the link is gone before it answers. */
  weather: (): Weather | Error | "silent" | "gone" => weather(6),
  reads: 0,
  profile: defaultProfile(),
  link: (_state: TransportState) => undefined as void,
  tell: (_message: unknown) => undefined as void,
};
function connect() {
  let hear: (message: unknown) => void = () => undefined, state: TransportState = "open";
  const listeners = new Set<(s: TransportState) => void>();
  pc.link = (next) => { state = next; for (const listener of [...listeners]) listener(next); };
  pc.tell = (message) => hear(message);
  const answer = ({ method }: HostRequest) => {
    if (method === "init") return { result: { profile: structuredClone(pc.profile), snapshot: {}, requests: [], notifications: [], version: "9.9.9", app: null, profileError: null, profileRecovered: null } };
    if (method !== "weather.read") return { result: true };
    pc.reads++;
    const said = pc.weather();
    return said instanceof Error ? { error: said.message } : typeof said === "string" ? said : { result: structuredClone(said) };
  };
  setTransport({
    kind: "socket", ready: () => true, onMessage: (handler) => { hear = handler; },
    onState: (fn) => { listeners.add(fn); fn(state); return () => { listeners.delete(fn); }; },
    send: (request) => {
      const said = answer(request);
      void Promise.resolve().then(() => { if (said === "gone") pc.link("closed"); else if (typeof said === "object") hear({ id: request.id, ...said }); });
    },
  }, "remote");
}
const link = async (state: TransportState) => { await act(async () => { pc.link(state); }); await settle(); };
/** The person changed something on the PC: the device gets its profile anew. */
const change = async (edit: (settings: Profile["settings"]) => void) => {
  edit(pc.profile.settings);
  await act(async () => { pc.tell({ event: "profile", data: { profile: structuredClone(pc.profile), layout: null } }); });
  await settle();
};
const later = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); await settle(); };

function phone(scopes: readonly Scope[]): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, secure: false, tier: "control",
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
/** Nothing is drawn before the PC's first data, as on the device (App.tsx). */
const Page = ({ children }: { children: ReactNode }) => (useDeckStatus().ready ? children : null);
const show = async (node: ReactNode, scopes: readonly Scope[] = scopeNames) => {
  const current = phone(scopes);
  await render(<RemoteLinkContext.Provider value={current}><WidgetGateContext.Provider value={RemoteGate}><DeckProvider><Page>
    <div className="app"><div className="grid-stack-item-content">{node}</div></div>
  </Page></DeckProvider></WidgetGateContext.Provider></RemoteLinkContext.Provider>, { strict: false });
  await settle();
};
const said = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

const card = (kind: Widget["kind"], config: Widget["config"] = {}) => {
  const widget: Widget = { ...newWidget(kind), id: `w-${kind}`, config };
  return <WidgetFrame widget={widget}><WidgetContent widget={widget} /></WidgetFrame>;
};
const weatherCard = card("weather");
const degrees = (temperature: number) => `${temperature}°`;
/** Every place of a device that shows the weather, and how it writes it. */
const places: [string, ReactNode, (temperature: number) => string][] = [
  ["the weather card", weatherCard, degrees],
  ["the media card while nothing plays", card("media", { idleWeather: true }), degrees],
  ["the Standby view", <DeviceModePage key="standby" mode="standby" />, degrees],
  ["the screen saver", <SaverPanel key="saver" look={{ infoWeather: true }} time={new Date(noon)} shift={{ x: 0, y: 0 }} />, (temperature) => `${temperature}° · Bedeckt`],
  ["the day arc clock", card("clock", { clockDesign: "dayarc" }), (temperature) => `08:0${temperature}`],
];
const unreachable = /nicht erreichbar/;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(noon);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(490);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(250);
  pc.weather = () => weather(6);
  pc.reads = 0;
  pc.profile = defaultProfile();
  pc.profile.settings.weather = { enabled: true, name: "Testort", latitude: 50, longitude: 10, unit: "celsius" };
  clearRefused();
  connect();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); setTransport(webviewTransport(), "panel"); });

describe.each(places)("the weather on a device: %s", (_, place, words) => {
  it("is there as soon as the link is back, when it went away with the first read", async () => {
    pc.weather = () => "gone";
    await show(place);
    // Not there yet, but on its way: nothing says that there is no weather.
    expect(said()).not.toContain(words(6));
    expect(said()).not.toMatch(unreachable);
    pc.weather = () => weather(6);
    await link("open");
    expect(said()).toContain(words(6));
  });

  it("is there at once where the page had it before, also without a link, and gives way to the newer one quietly", async () => {
    await show(weatherCard);
    await show(null);
    await link("closed");
    await later(20 * MINUTE);
    await show(place);
    expect(said()).toContain(words(6));
    expect(said()).not.toMatch(unreachable);
    pc.weather = () => weather(8);
    await link("open");
    expect(said()).toContain(words(8));
    expect(said()).not.toContain(words(6));
  });

  it("is there at once from the PC's stock, and a moment later the newer one the PC fetched meanwhile", async () => {
    pc.weather = () => weather(6, { updatedAt: new Date(noon - 2 * HOUR).toISOString(), renewing: true });
    await show(place);
    expect(said()).toContain(words(6));
    pc.weather = () => weather(8);
    await later(2_000);
    expect(said()).toContain(words(8));
    // That was the newest: it is not asked for again before the usual time.
    const reads = pc.reads;
    await later(10 * MINUTE);
    expect(pc.reads).toBe(reads);
  });

  it("comes with the next try, a few seconds after the PC had none", async () => {
    pc.weather = () => new Error("Open-Meteo: Adresse nicht gefunden. Internetverbindung und Adresse prüfen.");
    await show(place);
    expect(said()).not.toMatch(unreachable);
    pc.weather = () => weather(6);
    await later(2_000);
    expect(said()).toContain(words(6));
  });

  it("asks for nothing and shows nothing of before once the weather is off on the PC or not for this device", async () => {
    await show(place);
    expect(said()).toContain(words(6));
    await change((settings) => { settings.weather.enabled = false; });
    expect(said()).not.toContain(words(6));
    expect(said()).not.toMatch(unreachable);
    const reads = pc.reads;
    await link("closed");
    await link("open");
    await later(HOUR);
    expect(pc.reads).toBe(reads);
    // On again: what was there before is not back until the PC says so.
    pc.weather = () => "silent";
    await change((settings) => { settings.weather.enabled = true; });
    expect(pc.reads).toBe(reads + 1);
    expect(said()).not.toContain(words(6));
  });
});

describe("the weather card of a device", () => {
  it("says that there is no weather only after a while, goes on asking, and shows it when it comes", async () => {
    pc.weather = () => new Error("Open-Meteo ist nicht erreichbar.");
    await show(weatherCard);
    await later(3_000);
    expect(said()).toContain("Wetter wird geladen …");
    await later(12_000);
    expect(said()).toContain("Wetter nicht erreichbar");
    // Less and less often: a PC without internet is not asked every few seconds for hours.
    const reads = pc.reads;
    await later(HOUR);
    expect(pc.reads - reads).toBeGreaterThan(8);
    expect(pc.reads - reads).toBeLessThan(25);
    pc.weather = () => weather(6);
    await later(5 * MINUTE);
    expect(said()).toContain(degrees(6));
    expect(said()).not.toMatch(unreachable);
  });

  it("asks again after a phone's night, when the link is back and not only a quarter of an hour later", async () => {
    await show(weatherCard);
    const reads = pc.reads;
    // Back after a moment: the weather is as new as it gets.
    await later(MINUTE);
    await link("closed");
    await link("open");
    expect(pc.reads).toBe(reads);
    // Asleep: the page's own timers stood still.
    vi.setSystemTime(noon + 8 * HOUR);
    pc.weather = () => weather(9);
    await link("closed");
    await link("open");
    expect(said()).toContain(degrees(9));
  });

  it("never shows weather older than three hours, neither from the page nor while the PC has nothing newer", async () => {
    await show(weatherCard);
    await show(null);
    await link("closed");
    vi.setSystemTime(noon + 3 * HOUR + MINUTE);
    await show(weatherCard);
    expect(said()).not.toContain(degrees(6));
    expect(said()).toContain("Wetter wird geladen …");
    // The PC itself says so with the old weather it still has.
    pc.weather = () => weather(7, { updatedAt: new Date(noon).toISOString(), stale: "Open-Meteo ist nicht erreichbar." });
    await link("open");
    expect(said()).not.toContain(degrees(7));
    await later(15_000);
    expect(said()).not.toContain(degrees(7));
    expect(said()).toContain("Wetter nicht erreichbar");
  });

  it("says how old its weather is once the PC cannot renew it", async () => {
    pc.weather = () => weather(6, { updatedAt: new Date(noon - HOUR).toISOString(), stale: "Open-Meteo ist nicht erreichbar." });
    await show(weatherCard);
    expect(said()).toContain(degrees(6));
    await later(15_000);
    expect(said()).toContain(degrees(6));
    expect(said()).toMatch(/Stand 11:00/);
  });

  it("has the newer weather a moment after the PC could fetch it again, also after a long time without", async () => {
    const old = () => weather(6, { updatedAt: new Date(noon - HOUR).toISOString(), stale: "Open-Meteo ist nicht erreichbar.", renewing: true });
    pc.weather = old;
    await show(weatherCard);
    await later(HOUR);
    expect(said()).toContain(degrees(6));
    expect(pc.reads).toBeLessThan(50);
    // The PC answers with what it has and fetches the newer one: that is asked for a second later, not after the next pause.
    let asked = 0;
    pc.weather = () => (asked++ ? weather(8) : old());
    await later(5 * MINUTE + 2_000);
    expect(said()).toContain(degrees(8));
    expect(said()).not.toMatch(/Stand/);
  });

  it("asks again when the PC gives no answer at all", async () => {
    pc.weather = () => "silent";
    await show(weatherCard);
    pc.weather = () => weather(6);
    await later(30_000);
    expect(said()).toContain(degrees(6));
  });

  it("is not there, and asks for nothing, on a device without the data area Weather", async () => {
    await show(weatherCard, scopeNames.filter((scope) => scope !== "weather"));
    expect(said()).toContain("Für dieses Gerät nicht freigegeben");
    await later(HOUR);
    expect(pc.reads).toBe(0);
  });
});
