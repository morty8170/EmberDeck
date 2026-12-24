// The weather card on a phone or tablet and on the dashboard: what it says at a few sizes, in both languages, without a
// place and with weather kept from before. That everything fits at every size is checked in weatherPlan.test.ts. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "../deviceLayouts";
import { setLanguage } from "../i18n";
import { defaultProfile } from "../profile";
import { allByRole, cleanup, click, getByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { Weather } from "../types";
import { WeatherCard } from "./WeatherCard";

const days = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"], time = days.flatMap((day) => Array.from({ length: 24 }, (_, i) => `${day}T${String(i).padStart(2, "0")}:00`));
const weather = (values: Partial<Weather> = {}): Weather => ({ provider: "Open-Meteo", attribution: "Testdaten", updatedAt: "2026-12-12T13:05:00", ...values, data: {
  current: { time: "2026-12-12T14:15", temperature_2m: 6.4, weather_code: 2, is_day: 1 },
  hourly: { time, temperature_2m: time.map((_, i) => 6 - i % 24 / 4), weather_code: time.map(() => 61) },
  daily: { time: days, weather_code: [2, 61, 3, 71, 0], temperature_2m_max: [9, 8, 7, 1, 2], temperature_2m_min: [2, 1, 0, -4, -11], sunrise: days.map((day) => `${day}T08:12`), sunset: days.map((day) => `${day}T16:04`) },
  current_units: { temperature_2m: "°C" }, utc_offset_seconds: 3600,
} });

const computed = window.getComputedStyle.bind(window);
interface Shown { place?: string; clock24?: boolean; answer?: Weather; failed?: boolean; title?: string; size?: number }
/** `title`: the dashboard's title row above the card (its letters count half of their size). `size`: the person's text size
 * (the test's page inherits no variables). */
async function show(width: number, height: number, { place = "Musterstadt", clock24 = true, answer = weather(), failed = false, title, size = 1 }: Shown = {}) {
  const sizes: Record<string, string> = { "--font-scale": String(size), "--card-text": String(size) };
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
    const style = computed(el, pseudo);
    return new Proxy(style, { get: (_, key) => key === "getPropertyValue" ? (name: string) => sizes[name] ?? style.getPropertyValue(name) : Reflect.get(style, key) });
  });
  const profile = defaultProfile();
  profile.settings.clock24 = clock24;
  profile.settings.weather = { ...profile.settings.weather, enabled: true, name: place, latitude: 50, longitude: 8 };
  profile.deviceLayouts = [newDeviceLayout("phone", "Gerät")];
  fakeDeck.reset({ profile });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue((title?.length ?? 0) * 10);
  await render(<div className="app"><div className="grid-stack-item-content widget">
    {title !== undefined && <header className="widget-title-bar" style={{ padding: "0 16px" }}><span className="widget-heading-text" style={{ fontSize: "20px" }}>{title}</span></header>}
    <div className="widget-body"><WeatherCard weather={answer} failed={failed} at="2026-12-12T14:15" /></div>
  </div></div>);
}
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const texts = (selector: string) => all(selector).map((el) => el.textContent);
const open = () => getByRole("button", /Stunden und nächste Tage|hours and next days/).getAttribute("aria-label");

beforeEach(() => asRole("remote"));
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); asRole("panel"); });

describe("the weather card of a phone or tablet", () => {
  it("small: symbol and temperature; the card as a whole opens all hours and days", async () => {
    await show(94, 70);
    expect(texts(".wx-main strong")).toEqual(["6°"]);
    expect(all(".wx-main svg")).toHaveLength(1);
    expect(all(".wx-hours, .wx-rows")).toEqual([]);
    expect(allByRole("button")).toHaveLength(1);
    expect(open()).toBe("Musterstadt: 6°, Teils bewölkt – Wetter: Stunden und nächste Tage");
    await click(allByRole("button")[0]);
    // Now, 24 hours, sunset and sunrise (WeatherSheet.test.tsx).
    expect(all(".weather-sheet .wxs-hour")).toHaveLength(27);
    expect(texts(".weather-sheet .wxs-day strong")).toEqual(["9°", "8°", "7°", "1°", "2°"]);
  });

  it("large: now with place, condition and span, the coming hours, every day, and the source", async () => {
    await show(342, 364);
    expect(texts(".wx-texts > *")).toEqual(["Musterstadt", "Teils bewölkt", "9°2°"]);
    expect(texts(".wx-hour > span:first-child").slice(0, 4)).toEqual(["15:00", "16:00", "17:00", "18:00"]);
    expect(texts(".wx-day-name")).toEqual(["Heute", "So", "Mo", "Di", "Mi"]);
    expect(texts(".wx-day-low")).toEqual(["2°", "1°", "0°", "−4°", "−11°"]);
    expect(all(".wx-bar > b")).toHaveLength(1);
    expect(texts(".wx-foot")).toEqual(["Open-Meteo · CC BY 4.0"]);
    expect(all(".wx")[0].title).toBe("Wetterdaten: Open-Meteo · CC BY 4.0");
    expect(texts(".wx > .sr-only")).toEqual(["Wetterdaten: Open-Meteo · CC BY 4.0"]);
  });

  it("English: condition, weekdays and hours as the clock setting writes them, on the card and in the sheet", async () => {
    setLanguage("en");
    await show(342, 364, { clock24: false });
    expect(texts(".wx-label")).toEqual(["Partly cloudy"]);
    expect(texts(".wx-hour > span:first-child").slice(0, 3)).toEqual(["3 PM", "4 PM", "5 PM"]);
    expect(texts(".wx-day-name")).toEqual(["Today", "Sun", "Mon", "Tue", "Wed"]);
    expect(open()).toBe("Musterstadt: 6°, Partly cloudy – Weather: hours and next days");
    await click(allByRole("button")[0]);
    expect(texts(".wxs-hour > div > span").slice(0, 4)).toEqual(["Now", "3 PM", "4 PM", "4:04 PM"]);
    expect(texts(".wxs-day > div > span:first-child")).toEqual(["Today", "Sun", "Mon", "Tue", "Wed"]);
  });

  it("weather kept after a failed refresh says how old it is, on every size", async () => {
    const answer = weather({ stale: "Open-Meteo ist nicht erreichbar." });
    // The source stands at the end of the same line where it has room.
    await show(786, 364, { answer, failed: true });
    expect(texts(".wx-foot")).toEqual(["Stand 13:05 · Aktualisierung fehlgeschlagen", "Open-Meteo · CC BY 4.0"]);
    cleanup();
    await show(518, 364, { answer, failed: true });
    expect(texts(".wx-foot")).toEqual(["Stand 13:05 · Aktualisierung fehlgeschlagen"]);
    expect([all(".wx-foot")[0].getAttribute("role"), all(".wx-foot")[0].title]).toEqual(["status", "Open-Meteo ist nicht erreichbar."]);
    cleanup();
    await show(94, 70, { answer, failed: true });
    expect(texts(".wx-foot")).toEqual(["Stand 13:05"]);
  });

  it("marks the temperature now on today's span only where that is long enough to be seen beside the mark", async () => {
    await show(265, 552);
    expect(texts(".wx-day-name")[0]).toBe("Heute");
    expect([all(".wx-bar").length, all(".wx-bar > b").length]).toEqual([5, 0]);
    cleanup();
    await show(342, 552);
    expect([all(".wx-bar").length, all(".wx-bar > b").length]).toEqual([5, 1]);
  });

  it("a day's row without room for its bar holds its name, symbol and temperatures, nothing else", async () => {
    await show(165, 552);
    expect(all(".wx-bar")).toEqual([]);
    expect(texts(".wx-day").slice(0, 3)).toEqual(["Heute2°9°", "So1°8°", "Mo0°7°"]);
  });

  it("without a place's name the button starts with the temperature and no empty line is kept", async () => {
    await show(342, 364, { place: "" });
    expect(open()).toBe("6°, Teils bewölkt – Wetter: Stunden und nächste Tage");
    expect(all(".wx-place")).toEqual([]);
  });
});

describe("the weather card of the dashboard", () => {
  beforeEach(() => asRole("panel"));

  it("has no button; the place stands in the title row, the source on the card and in its tooltip", async () => {
    await show(490, 350, { title: "Wetter" });
    expect(allByRole("button")).toEqual([]);
    expect(texts(".widget-title-bar > *")).toEqual(["Wetter", "Musterstadt"]);
    expect(texts(".wx-place")).toEqual([]);
    expect(texts(".wx-label")).toEqual(["Teils bewölkt"]);
    expect(texts(".wx-day-name")).toEqual(["So", "Mo", "Di", "Mi"]);
    expect(texts(".wx-foot")).toEqual(["Open-Meteo · CC BY 4.0"]);
    expect([all(".wx")[0].title, all(".wx-now")[0].title]).toEqual(["Wetterdaten: Open-Meteo · CC BY 4.0", "Musterstadt · Teils bewölkt"]);
    expect(texts(".wx > .sr-only")).toEqual(["Wetterdaten: Open-Meteo · CC BY 4.0"]);
  });

  it("without a title row, or where that has no room, the place stands on the card", async () => {
    await show(490, 350);
    expect(texts(".wx-place")).toEqual(["Musterstadt"]);
    cleanup();
    await show(490, 350, { title: "Wetter an einem Ort mit einem langen Namen" });
    expect([texts(".wx-town"), texts(".wx-place")]).toEqual([[], ["Musterstadt"]]);
  });

  it("a card with its place as the title does not repeat it", async () => {
    await show(490, 350, { title: "Musterstadt" });
    expect([texts(".wx-town"), texts(".wx-place")]).toEqual([[], []]);
    expect(texts(".wx > .sr-only")).toEqual(["Wetterdaten: Open-Meteo · CC BY 4.0"]);
  });

  it("the smallest card tells screen readers what it has no room for", async () => {
    await show(115, 50);
    expect(texts(".wx-main strong")).toEqual(["6°"]);
    expect(texts(".wx-texts > *")).toEqual([]);
    expect(texts(".wx > .sr-only")).toEqual(["Wetterdaten: Open-Meteo · CC BY 4.0", "Musterstadt · Teils bewölkt"]);
  });

  it("with large letters the days stand in one line: tomorrow and after, today is above already", async () => {
    await show(364, 270, { title: "Wetter", size: 1.78 });
    expect(texts(".wx-range")).toEqual(["9°2°"]);
    expect(texts(".wx-line > .wx-day > .wx-day-name").slice(0, 2)).toEqual(["So", "Mo"]);
    expect(texts(".wx-line > .wx-day").slice(0, 2)).toEqual(["So1°8°", "Mo0°7°"]);
    expect(all(".wx-rows, .wx-bar")).toEqual([]);
  });

  it("weather kept after a failed refresh says how old it is", async () => {
    await show(490, 250, { title: "Wetter", answer: weather({ stale: "Open-Meteo ist nicht erreichbar." }), failed: true });
    expect(texts(".wx-foot")).toEqual(["Stand 13:05 · Aktualisierung fehlgeschlagen"]);
    expect([all(".wx-foot")[0].getAttribute("role"), all(".wx-foot")[0].title]).toEqual(["status", "Open-Meteo ist nicht erreichbar."]);
  });
});
