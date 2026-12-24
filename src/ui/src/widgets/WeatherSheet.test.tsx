// The weather sheet of a phone or tablet: its head, the one row of hours and the days in both languages, clocks and units;
// nothing made up where the answer lacks a value; and how the row moves. Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../i18n";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, key, render } from "../test/dom";
import { asRole } from "../test/roles";
import type { Weather } from "../types";
import { WeatherSheet } from "./WeatherSheet";

const days = ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"], time = days.flatMap((day) => Array.from({ length: 24 }, (_, i) => `${day}T${String(i).padStart(2, "0")}:00`));
/** Five days; `old`: an answer from before 0.35.2, without what it feels like and the chances of rain. */
const weather = ({ old = false, unit = "°C" } = {}): Weather => ({ provider: "Open-Meteo", attribution: "Testdaten", updatedAt: "2026-12-12T13:05:00", data: {
  current: { time: "2026-12-12T14:15", temperature_2m: 6.4, weather_code: 2, is_day: 1, ...(old ? {} : { apparent_temperature: 2.7 }) },
  hourly: { time, temperature_2m: time.map((_, i) => 6 - i % 24 / 4), weather_code: time.map((_, i) => i % 24 < 17 ? 61 : 0), ...(old ? {} : { precipitation_probability: time.map((_, i) => i % 24 === 15 ? 78 : i % 24 === 16 ? 4 : 0) }) },
  daily: { time: days, weather_code: [2, 61, 3, 71, 0], temperature_2m_max: [9, 8, 7, 1, 2], temperature_2m_min: [2, 1, 0, -4, -11], sunrise: days.map((day) => `${day}T08:12`), sunset: days.map((day) => `${day}T16:04`),
    daylight_duration: days.map(() => 28_320), ...(old ? {} : { precipitation_probability_max: [78, 85, 5, 45, 0] }) },
  current_units: { temperature_2m: unit },
} });

const close = vi.fn();
async function show({ answer = weather(), place = "Musterstadt", hour12 = false, staleNote = null as string | null, calm = false } = {}) {
  document.body.append(Object.assign(document.createElement("div"), { className: `app${calm ? " reduce-motion" : ""}` }));
  await render(<WeatherSheet weather={answer} place={place} at="2026-12-12T14:15" hour12={hour12} staleNote={staleNote} onClose={close} />);
}
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const texts = (selector: string) => all(selector).map((el) => el.textContent?.replace(/\u202f/g, " "));
const dialog = () => getByRole("dialog"), said = () => document.getElementById(dialog().getAttribute("aria-describedby")!)?.textContent;

beforeEach(() => { close.mockClear(); asRole("remote"); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); setLanguage("de"); asRole("panel"); });

describe("the weather sheet", () => {
  it("says in its head the place, the weather now, what it feels like and today's highest and lowest temperature", async () => {
    await show();
    expect(texts(".widget-sheet-title")).toEqual(["Musterstadt"]);
    expect(texts(".wxs-now > strong, .wxs-now b, .wxs-now span")).toEqual(["6°", "Teils bewölkt", "Gefühlt 3°", "9°2°"]);
    // The same in one sentence for a screen reader; what the eye reads is not read out a second time.
    expect(said()).toBe("6°, Teils bewölkt, Gefühlt 3°, Höchstwert 9°, Tiefstwert 2°");
    expect(all(".wxs-now")[0].getAttribute("aria-hidden")).toBe("true");
    await click(getByRole("button", "Schließen"));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("has the hours in one row that begins with now, sunset and sunrise at their place", async () => {
    await show();
    expect(all(".wxs-row")).toHaveLength(1);
    expect(texts(".wxs-hour > div > span")).toEqual(["Jetzt", "15:00", "16:00", "16:04", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00", "00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00", "08:00", "08:12",
      "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"]);
    expect(texts(".wxs-hour strong").slice(0, 4)).toEqual(["6°", "2°", "2°", "2°"]);
    expect(texts(".wxs-hour small")).toEqual(["Untergang", "Aufgang"]);
    // Each column says itself as a whole.
    expect(texts(".wxs-hour > .sr-only").slice(0, 5)).toEqual(["Jetzt: 6°, Teils bewölkt, Regenwahrscheinlichkeit 78 %", "15:00: 2°, Regen, Regenwahrscheinlichkeit 78 %", "16:00: 2°, Regen", "16:04: Sonnenuntergang", "17:00: 2°, Klar"]);
    expect(texts(".wxs-hour > .sr-only")[20]).toBe("08:12: Sonnenaufgang");
  });

  it("shows a chance of rain only where there is one worth it; its room is there in every column", async () => {
    await show();
    expect(texts(".wxs-hour i").slice(0, 5)).toEqual(["78 %", "78 %", "", "", ""]);
    expect(all(".wxs-hour i")).toHaveLength(all(".wxs-hour").length);
    const line = cssRules(readFileSync(join(__dirname, "weatherSheet.css"), "utf8")).find((rule) => rule.selector === ".wxs-hour i");
    expect(line?.declarations.some(({ prop }) => prop === "min-height")).toBe(true);
    expect(texts(".wxs-day i")).toEqual(["78 %", "85 %", "", "45 %", ""]);
  });

  it("has a line for each day: weekday, symbol, lowest temperature, bar, highest temperature", async () => {
    await show();
    expect(texts(".wxs-day > div > span:first-child")).toEqual(["Heute", "So", "Mo", "Di", "Mi"]);
    expect(all(".wxs-day svg")).toHaveLength(5);
    expect(texts(".wxs-low")).toEqual(["2°", "1°", "0°", "−4°", "−11°"]);
    expect(texts(".wxs-day strong")).toEqual(["9°", "8°", "7°", "1°", "2°"]);
    expect(all(".wxs-bar > b").map((bar) => bar.getAttribute("style")).filter((style) => /linear-gradient/.test(style!))).toHaveLength(5);
    // Only today knows the temperature now: 6° of −11° to 9°.
    expect(all(".wxs-bar > em").map((mark) => mark.style.left)).toEqual(["85%"]);
    expect(texts(".wxs-day > .sr-only").slice(0, 3)).toEqual(["Heute: Teils bewölkt, Regenwahrscheinlichkeit 78 %, Höchstwert 9°, Tiefstwert 2°", "Sonntag: Regen, Regenwahrscheinlichkeit 85 %, Höchstwert 8°, Tiefstwert 1°", "Montag: Bedeckt, Höchstwert 7°, Tiefstwert 0°"]);
  });

  it("weather from before says nothing about what it lacks", async () => {
    await show({ answer: weather({ old: true }), staleNote: "Stand 13:05 · Aktualisierung fehlgeschlagen" });
    expect(said()).toBe("6°, Teils bewölkt, Höchstwert 9°, Tiefstwert 2°");
    expect(texts(".wxs-now span")).toEqual(["9°2°"]);
    expect(texts(".wxs-parts i").join("")).toBe("");
    expect(dialog().textContent).not.toMatch(/Gefühlt|Regenwahrscheinlichkeit|%|NaN|undefined|null/);
    expect(getByRole("status").textContent).toBe("Stand 13:05 · Aktualisierung fehlgeschlagen");
  });

  it("English with a 12-hour clock and °F; without a place it is called weather", async () => {
    setLanguage("en");
    await show({ answer: weather({ unit: "°F" }), hour12: true, place: "" });
    expect(texts(".widget-sheet-title")).toEqual(["Weather"]);
    expect(said()).toBe("6°, Partly cloudy, Feels like 3°, High 9°, low 2°");
    expect(texts(".wxs-hour > div > span").slice(0, 5)).toEqual(["Now", "3 PM", "4 PM", "4:04 PM", "5 PM"]);
    expect(texts(".wxs-hour small")).toEqual(["Sunset", "Sunrise"]);
    expect(texts(".wxs-hour > .sr-only").slice(0, 4)).toEqual(["Now: 6°, Partly cloudy, 78% chance of rain", "3 PM: 2°, Rain, 78% chance of rain", "4 PM: 2°, Rain", "4:04 PM: Sunset"]);
    expect(texts(".wxs-hour i")[0]).toBe("78%");
    expect(texts(".wxs-day > div > span:first-child")).toEqual(["Today", "Sun", "Mon", "Tue", "Wed"]);
    expect(texts(".wxs-day > .sr-only")[1]).toBe("Sunday: Rain, 85% chance of rain, High 8°, low 1°");
  });
});

describe("moving the hours", () => {
  /** The row with a size (there is no layout here): 27 columns of 60 px, 390 px of them in view. Returns where it was sent. */
  function row() {
    const el = getByRole("group", "Nächste Stunden"), sent: { left: number; behavior: string }[] = [];
    let left = 0;
    Object.defineProperties(el, { clientWidth: { value: 390 }, scrollWidth: { value: 27 * 60 }, scrollLeft: { get: () => left },
      scrollTo: { value: (to: { left: number; behavior: string }) => { sent.push(to); left = to.left; el.dispatchEvent(new Event("scroll")); } } });
    el.querySelector("li")!.getBoundingClientRect = () => ({ width: 60 }) as DOMRect;
    return { el, sent, at: () => left };
  }
  const wheel = async (el: HTMLElement, values: WheelEventInit) => {
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, ...values });
    // happy-dom's wheel event knows no modifier keys.
    if (values.ctrlKey) Object.defineProperty(event, "ctrlKey", { value: true });
    await act(async () => { el.dispatchEvent(event); });
    return event.defaultPrevented;
  };

  it("with the arrow keys by one hour, with Home and End to its ends; it says where more hours follow", async () => {
    await show();
    const { el, sent, at } = row(), more = () => all(".wxs-hours")[0].dataset.more;
    expect(el.tabIndex).toBe(0);
    const went = async (name: string) => { await key(el, name); return [at(), more()]; };
    expect(await went("ArrowRight")).toEqual([60, "left right"]);
    expect(await went("ArrowRight")).toEqual([120, "left right"]);
    expect(await went("End")).toEqual([1230, "left"]);
    // From the end, where half a column is left over, to a whole one.
    expect(await went("ArrowLeft")).toEqual([1200, "left right"]);
    expect(await went("Home")).toEqual([0, "right"]);
    expect(sent.every((to) => to.behavior === "smooth")).toBe(true);
    await key(el, "a");
    expect(sent).toHaveLength(5);
  });

  it("without a glide when less motion is asked for", async () => {
    await show({ calm: true });
    const { el, sent } = row();
    await key(el, "ArrowRight");
    expect(sent).toEqual([{ left: 60, behavior: "auto" }]);
  });

  it("with the wheel while it has more that way; then the wheel is the sheet's again", async () => {
    await show();
    const { el, at } = row();
    expect([await wheel(el, { deltaY: -100 }), at()]).toEqual([false, 0]);
    expect([await wheel(el, { deltaY: 100 }), at()]).toEqual([true, 120]);
    // A touchpad's small steps add up to an hour; its own way sideways stays the browser's.
    for (const moved of [120, 120, 180]) { expect(await wheel(el, { deltaY: 20 })).toBe(true); expect(at()).toBe(moved); }
    expect([await wheel(el, { deltaX: 80, deltaY: 10 }), await wheel(el, { deltaY: 100, ctrlKey: true }), at()]).toEqual([false, false, 180]);
    await key(el, "End");
    expect([await wheel(el, { deltaY: 100 }), at()]).toEqual([false, 1230]);
  });

  it("with the mouse's arrows by almost a whole view; the keyboard passes them by", async () => {
    await show();
    const { at } = row(), next = getByRole("button", "Spätere Stunden"), back = getByRole("button", "Frühere Stunden");
    await click(next);
    expect(at()).toBe(300);
    await click(back);
    expect(at()).toBe(0);
    expect([next.tabIndex, back.tabIndex]).toEqual([-1, -1]);
  });

  it("stays within itself: it rests on whole hours and takes neither the sheet nor the page along", () => {
    const rules = cssRules(readFileSync(join(__dirname, "weatherSheet.css"), "utf8")), value = (selector: string, prop: string) => rules.find((rule) => rule.selector === selector && rule.declarations.some((d) => d.prop === prop))?.declarations.find((d) => d.prop === prop)?.value;
    expect([value(".wxs-row", "scroll-snap-type"), value(".wxs-hour", "scroll-snap-align"), value(".wxs-row", "overscroll-behavior-x")]).toEqual(["x mandatory", "start", "contain"]);
  });
});
