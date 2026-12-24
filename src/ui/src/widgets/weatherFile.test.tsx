// Component test (happy-dom, no PC): the weather card's own file on a phone or tablet. Files come over the same network as the
// weather, so a card opened in a moment without it misses both; when the network is back, both come by themselves.
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const file = vi.hoisted(() => ({ missing: true, asked: 0 }));
vi.mock("./WeatherCard", async (original) => {
  file.asked++;
  if (file.missing) throw new TypeError("Failed to fetch dynamically imported module: ./WeatherCard-AbCdEfGh.js");
  return await original();
});
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { askAgainMs } from "../lazyPart";
import { defaultProfile } from "../profile";
import { cleanup, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { setTransport, webviewTransport } from "../transport";
import type { Weather } from "../types";
import { WeatherWidget } from "./Weather";

const weather = {
  provider: "Open-Meteo", updatedAt: "2026-12-20T12:00:00Z",
  data: { current: { time: "2026-12-20T12:00", temperature_2m: 6, weather_code: 3, is_day: 1 }, hourly: { time: ["2026-12-20T12:00"], temperature_2m: [6] },
    daily: { time: ["2026-12-20"], temperature_2m_max: [8], temperature_2m_min: [1] } },
} as unknown as Weather;
const text = () => document.body.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  vi.stubGlobal("reportError", vi.fn());
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(490);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(250);
  const profile = defaultProfile();
  profile.settings.weather = { ...profile.settings.weather, enabled: true, name: "Testort", latitude: 50, longitude: 10 };
  fakeDeck.reset({ profile });
  setTransport({ ...webviewTransport(), ready: () => true }, "remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); setTransport(webviewTransport(), "panel"); });

it("comes by itself when the network is back, like the weather it shows", async () => {
  fakeDeck.actions.run.mockResolvedValue(undefined);
  await render(<WeatherWidget />, { strict: false });
  await settle();
  expect(file.asked).toBe(1);
  file.missing = false;
  fakeDeck.actions.run.mockResolvedValue(weather);
  for (const pause of [1000, askAgainMs[0]]) { await act(async () => { await vi.advanceTimersByTimeAsync(pause); }); await settle(); }
  expect(text()).not.toContain("Erneut versuchen");
  expect(text()).toContain("6°");
});