// Logic of the data widgets (weather, hardware, Home switches, game covers): fixtures are invented.
import { afterEach, describe, expect, it } from "vitest";
import { Cloud, CloudLightning, CloudMoon, CloudSun, Moon, Sun } from "lucide-react";
import { placeTime, usableWeather, weatherCondition, weatherExpired, WEATHER_KEPT_MS } from "./weather";
import { mainGpuLoad, thresholdUnit } from "./hardware";
import { gpuSensorLabels } from "./hardwareNames";
import { gridCapacity, overflowSplit } from "./gridCapacity";
import { ArtworkCache } from "./artworkCache";
import { setLanguage } from "./i18n";
import { readStyle } from "./test/styles";
import type { Sensor, Weather } from "./types";

afterEach(() => setLanguage("de"));

describe("weather codes", () => {
  it("tells mostly clear, partly cloudy and overcast apart instead of calling all three cloudy", () => {
    expect(weatherCondition(1).label).toBe("Überwiegend klar");
    expect(weatherCondition(2).label).toBe("Teils bewölkt");
    expect(weatherCondition(3).label).toBe("Bedeckt");
    expect(new Set([1, 2, 3].map((code) => weatherCondition(code).label)).size).toBe(3);
  });
  it("names drizzle and freezing rain, not plain rain", () => {
    expect(weatherCondition(53).label).toBe("Niesel");
    expect(weatherCondition(56).label).toBe("Gefrierender Regen");
    expect(weatherCondition(67).label).toBe("Gefrierender Regen");
    expect(weatherCondition(63).label).toBe("Regen");
    expect(weatherCondition(45).label).toBe("Nebel");
    expect(weatherCondition(75).label).toBe("Schnee");
    expect(weatherCondition(81).label).toBe("Regenschauer");
    expect(weatherCondition(86).label).toBe("Schneeschauer");
    expect(weatherCondition(95).label).toBe("Gewitter");
  });
  it("chooses the symbol by the weather and by day or night", () => {
    expect(weatherCondition(0, true).icon).toBe(Sun);
    expect(weatherCondition(0, false).icon).toBe(Moon);
    expect(weatherCondition(2, true).icon).toBe(CloudSun);
    expect(weatherCondition(2, false).icon).toBe(CloudMoon);
    expect(weatherCondition(3).icon).toBe(Cloud);
    expect(weatherCondition(99).icon).toBe(CloudLightning);
  });
});

describe("kept weather", () => {
  const now = Date.parse("2026-12-12T15:00:00Z");
  it("is shown for three hours after the last good refresh, then replaced", () => {
    expect(weatherExpired(new Date(now - WEATHER_KEPT_MS + 60_000).toISOString(), now)).toBe(false);
    expect(weatherExpired(new Date(now - WEATHER_KEPT_MS - 60_000).toISOString(), now)).toBe(true);
    expect(weatherExpired(undefined, now)).toBe(true);
    expect(weatherExpired("not a date", now)).toBe(true);
  });
  it("starts the forecast at the place's present hour, also for kept weather", () => {
    const data = { current: { time: "2026-12-12T13:00", temperature_2m: 1, weather_code: 0, is_day: 1 }, utc_offset_seconds: 3600 } as Weather["data"];
    // 15:00 UTC is 16:00 at the place: two hours after the kept "current" time.
    expect(placeTime(data, now)).toBe("2026-12-12T16:00");
    expect(placeTime({ ...data, utc_offset_seconds: undefined }, now)).toBe("2026-12-12T13:00");
  });
});

describe("weather answer check", () => {
  const good = (): Weather => ({
    provider: "Open-Meteo", attribution: "x", updatedAt: "2026-12-12T08:00:00Z",
    data: {
      current: { time: "2026-12-12T08:00", temperature_2m: 4, weather_code: 1, is_day: 1 },
      hourly: { time: ["2026-12-12T09:00"], temperature_2m: [5], weather_code: [1] },
      daily: { time: ["2026-12-12"], weather_code: [1], temperature_2m_max: [7], temperature_2m_min: [1] },
      current_units: { temperature_2m: "°C" },
    },
  });
  it("accepts a complete answer and refuses one that lacks a field the card reads", () => {
    expect(usableWeather(good())).toBe(true);
    expect(usableWeather(undefined)).toBe(false);
    const noHours = good(); delete (noHours.data as Partial<Weather["data"]>).hourly;
    expect(usableWeather(noHours)).toBe(false);
    const text = good(); (text.data.current as { temperature_2m: unknown }).temperature_2m = "warm";
    expect(usableWeather(text)).toBe(false);
    const emptyDays = good(); emptyDays.data.daily.temperature_2m_min = [];
    expect(usableWeather(emptyDays)).toBe(false);
  });
});

describe("hardware rows", () => {
  const gpu = (name: string, kind: string, unit: string): Sensor => ({ id: `/gpu-nvidia/0/${kind.toLowerCase()}/${name}`, name, group: "NVIDIA GeForce RTX 4070", kind, unit, value: 50 });
  it("gives the model name only to the GPU's main load, and names every other GPU sensor by itself", () => {
    expect(mainGpuLoad(gpu("GPU Core", "Load", "%"))).toBe(true);
    expect(mainGpuLoad(gpu("D3D 3D", "Load", "%"))).toBe(true);
    expect(mainGpuLoad({ id: "unavailable/gpu/load", name: "GPU", group: "", kind: "", unit: "", value: null })).toBe(true);
    for (const other of [gpu("GPU Core", "Temperature", "°C"), gpu("GPU Memory", "Load", "%"), gpu("GPU Core", "Clock", "MHz"), gpu("GPU Fan", "Fan", "RPM")])
      expect(mainGpuLoad(other)).toBe(false);
    const labels = [gpu("GPU Core", "Temperature", "°C"), gpu("GPU Memory", "Load", "%"), gpu("GPU Core", "Clock", "MHz"), gpu("GPU Fan", "Fan", "RPM")].map((s) => gpuSensorLabels(s)[0]);
    expect(labels).toEqual(["GPU Core · Temperatur", "GPU Memory · Last", "GPU Core · Takt", "GPU Fan"]);
    expect(new Set(labels).size).toBe(labels.length);
    expect(gpuSensorLabels(gpu("D3D Copy", "Load", "%"))).toEqual(["GPU · D3D Copy · Last", "GPU · D3D Copy"]);
    expect(gpuSensorLabels(gpu("GPU Hot Spot", "Temperature", "°C"))).toEqual(["GPU Hot Spot"]);
    // A chosen sensor that is missing keeps the plain "GPU" instead of its technical id.
    expect(gpuSensorLabels({ id: "/gpu-nvidia/0/load/9", name: "/gpu-nvidia/0/load/9", group: "", kind: "", unit: "", value: null })).toEqual(["GPU"]);
    setLanguage("en");
    expect(gpuSensorLabels(gpu("GPU Core", "Temperature", "°C"))[0]).toBe("GPU Core · Temperature");
  });
  it("applies the warning threshold to percent and degrees only", () => {
    expect(thresholdUnit("%")).toBe(true);
    expect(thresholdUnit("°C")).toBe(true);
    expect(["MHz", "RPM", "W", "V", "GB", ""].some(thresholdUnit)).toBe(false);
  });
  it("lets many chosen sensors scroll in the card instead of cutting off the first rows", () => {
    const css = readStyle("features.css");
    const rule = /\.app \.widget \.sensor-list:not\(\.default-sensors\) \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("justify-content: safe center");
    expect(rule).toContain("overflow-y: auto");
  });
  it("lets the graph give way on a flat card, never the temperature and memory lines", () => {
    const layout = readStyle("../design/widgetLayout.css");
    expect(layout).toMatch(/\.sensor-row \.sensor-caption \{[^}]*flex-shrink:0/);
    expect(layout).toMatch(/\.sensor-row \.sensor-detail \{flex:none\}/);
    expect(layout).toMatch(/\.sensor-row > :is\(\.sparkline,\.sparkline-placeholder\) \{flex:1 1 0;min-height:0;/);
  });
  it("shows the line with CPU, GPU and RAM above the model names in all columns or in none", () => {
    const rules = [readStyle("../design/dashboard.css"), readStyle("../design/widgetLayout.css")].flatMap((css) => css.match(/[^\n{}]*\.sensor-type\s*\{[^}]*display:flex/g) ?? []);
    expect(rules).toHaveLength(2);
    // The condition belongs to the card (.default-sensors.graphs), not to a single column (.sensor-row).
    for (const rule of rules) expect(rule).toMatch(/\.graphs:not\(:has\(\.sensor-range,\.sensor-issue,[^)]*\)\) \.sensor-type/);
  });
});

describe("tiles that do not fit", () => {
  it("counts the tiles that fit and puts the rest behind +N", () => {
    expect(gridCapacity(135, "150px 150px", "8px", 60)).toBe(4);
    expect(gridCapacity(0, "150px", "8px", 60)).toBe(Infinity);
    expect(gridCapacity(40, "", "", 60)).toBe(1);
    expect(overflowSplit(["a", "b", "c"], 4)).toEqual({ shown: ["a", "b", "c"], more: 0 });
    expect(overflowSplit(["a", "b", "c", "d", "e"], 4)).toEqual({ shown: ["a", "b", "c"], more: 2 });
    expect(overflowSplit(["a", "b"], 1)).toEqual({ shown: [], more: 2 });
  });
});

describe("game cover requests", () => {
  it("asks the host once when the widget and the library want the same cover at the same time", async () => {
    const cache = new ArtworkCache();
    let calls = 0;
    let answer!: (value: string) => void;
    const fetch = () => { calls++; return new Promise<string>((resolve) => { answer = resolve; }); };
    const first = cache.load("steam:1", fetch);
    const second = cache.load("steam:1", fetch);
    expect(calls).toBe(1);
    answer("https://games.emberdeck.local/0123456789abcdef0123456789abcdef.jpg?v=1");
    expect(await first).toBe(await second);
    expect(cache.get("steam:1")).toMatch(/^https:\/\/games\.emberdeck\.local\//);
    await cache.load("steam:1", fetch);
    expect(calls).toBe(1);
  });
  it("keeps a failed request only as a short miss, and an answer after a clear not at all", async () => {
    let now = 0;
    const cache = new ArtworkCache(10 * 60_000, () => now);
    expect(await cache.load("a", () => Promise.reject(new Error("offline")))).toBeNull();
    expect(cache.has("a")).toBe(true);
    now += 10 * 60_000 + 1;
    expect(await cache.load("a", async () => "https://games.emberdeck.local/x.jpg")).toBe("https://games.emberdeck.local/x.jpg");
    let late!: (value: string) => void;
    const pending = cache.load("b", () => new Promise<string>((resolve) => { late = resolve; }));
    cache.clear();
    late("old");
    await pending;
    expect(cache.has("b")).toBe(false);
  });
});
