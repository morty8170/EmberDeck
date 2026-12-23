// Component tests of the clock designs (happy-dom, no host): the digital clock unchanged, 12/24 h of the clock, every
// other design as one named image, the word clock's lit words, the Flip's flaps, the day arc with and without a weather
// place, the world clock, and the clock's settings (design picker, the chosen design's options, places). Fixtures are
// invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render, type } from "../test/dom";
import { defaultProfile } from "../profile";
import { setLanguage } from "../i18n";
import type { Profile, Weather, WidgetConfig } from "../types";
import { clockDesigns } from "./clockConfig";
import { ClockFace } from "./ClockFace";
import { ClockSettings } from "./ClockSettings";

// This PC stands in Berlin, whatever the place of the machine that runs the tests.
vi.stubEnv("TZ", "Europe/Berlin");
const at = new Date(2026, 11, 14, 14, 35, 7);
const profileWith = (change: (p: Profile) => void) => { const p = defaultProfile(); change(p); return p; };
beforeEach(() => { fakeDeck.reset(); setLanguage("de"); });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("clock faces", () => {
  it("keep the digital clock of 0.33 exactly as it was", async () => {
    const host = await render(<ClockFace config={{}} time={at} />);
    const root = host.querySelector(".clock-content")!;
    expect(root.querySelector(".clock-digits")?.textContent).toBe("14:35");
    expect(root.querySelector("p")?.textContent).toBe("Montag, 14. Dezember");
    expect(root.hasAttribute("data-color")).toBe(false);
    expect(root.hasAttribute("style")).toBe(false);
    expect(host.querySelector(".cf")).toBeNull();
  });

  it("follow the settings' 12/24 h unless the clock chose its own", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.clock24 = true; }) });
    let host = await render(<ClockFace config={{ clockHours: "12" }} time={at} />);
    expect(host.querySelector(".clock-digits")?.textContent).toBe("2:35 PM");
    cleanup();
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.clock24 = false; }) });
    host = await render(<ClockFace config={{ clockHours: "24" }} time={at} />);
    expect(host.querySelector(".clock-digits")?.textContent).toBe("14:35");
  });

  it("show every other design as one image named with the whole time and date", async () => {
    for (const clockDesign of ["flip", "words", "led", "lcd", "matrix", "minimal", "outline", "stacked", "rings", "binary", "dayarc"] as const) {
      const host = await render(<ClockFace config={{ clockDesign, showSeconds: true }} time={at} />);
      const face = host.querySelector(".cf")!;
      expect(face.getAttribute("role"), clockDesign).toBe("img");
      expect(face.getAttribute("aria-label"), clockDesign).toMatch(/^14:35/);
      cleanup();
    }
    const host = await render(<ClockFace config={{ clockDesign: "minimal" }} time={at} />);
    expect(host.querySelector(".cf")!.getAttribute("aria-label")).toBe("14:35, Montag, 14. Dezember");
  });

  it("hide a preview from screen readers", async () => {
    const host = await render(<ClockFace config={{ clockDesign: "words" }} time={at} thumb />);
    const face = host.querySelector(".cf")!;
    expect(face.getAttribute("aria-hidden")).toBe("true");
    expect(face.hasAttribute("role")).toBe(false);
  });

  it("light the time's words on the word clock and count the minutes between as dots", async () => {
    let host = await render(<ClockFace config={{ clockDesign: "words" }} time={at} />);
    expect([...host.querySelectorAll(".words-grid span.on")].map((s) => s.textContent).join("")).toBe("ESISTFÜNFNACHHALBDREI");
    expect(host.querySelector(".words-sentence")?.textContent).toBe("ES IST FÜNF NACH HALB DREI");
    expect(host.querySelectorAll(".words-dots i.on")).toHaveLength(0);
    cleanup();
    host = await render(<ClockFace config={{ clockDesign: "words", clockWords: "en" }} time={new Date(2026, 11, 14, 14, 28)} />);
    expect(host.querySelector(".words-sentence")?.textContent).toBe("IT IS TWENTY FIVE PAST TWO");
    expect(host.querySelectorAll(".words-dots i.on")).toHaveLength(3);
  });

  it("flip a card on a new value: the old value falls with the upper flap, the new one lands", async () => {
    const host = await render(<ClockFace config={{ clockDesign: "flip" }} time={at} />);
    expect(host.querySelector(".flip-flaps")).toBeNull();
    await render(<ClockFace config={{ clockDesign: "flip" }} time={new Date(2026, 11, 14, 14, 36)} />);
    const minutes = host.querySelectorAll(".flip-card")[1];
    expect(minutes.querySelector(".flip-flap.top")?.textContent).toBe("35");
    expect(minutes.querySelector(".flip-flap.bottom")?.textContent).toBe("36");
    expect(minutes.querySelector(".flip-half.top")?.textContent).toBe("36");
    // The hours stay: no flap on their card.
    expect(host.querySelectorAll(".flip-card")[0].querySelector(".flip-flaps")).toBeNull();
    // The Flip moves whatever "Bewegung reduzieren" says: it needs no data-motion of its own.
    expect(host.querySelector(".cf")!.hasAttribute("data-motion")).toBe(false);
  });

  it("give a design with motion its data-motion only as chosen or as the settings say", async () => {
    let host = await render(<ClockFace config={{ clockDesign: "minimal" }} time={at} />);
    expect(host.querySelector(".cf")!.hasAttribute("data-motion")).toBe(false);
    cleanup();
    host = await render(<ClockFace config={{ clockDesign: "minimal", clockMotion: "on" }} time={at} />);
    expect(host.querySelector(".cf")!.hasAttribute("data-motion")).toBe(true);
  });

  it("show the day arc without invented times while there is no weather place, and ask nothing", async () => {
    const host = await render(<ClockFace config={{ clockDesign: "dayarc" }} time={at} />);
    expect(host.textContent).toContain("Wetterstandort");
    expect(host.querySelector(".arc-sun")).toBeNull();
    expect(host.querySelector(".arc-rise")?.textContent).toBe("");
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
  });

  it("draw the sun between the weather place's sunrise and sunset", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.weather = { enabled: true, name: "Testort", latitude: 50, longitude: 10, unit: "celsius" }; }) });
    const day = "2026-12-14";
    const weather = {
      provider: "Open-Meteo", attribution: "Testdaten", updatedAt: "2026-12-14T12:00:00Z",
      data: {
        current: { time: `${day}T14:00`, temperature_2m: 3, weather_code: 1, is_day: 1 }, hourly: { time: [`${day}T14:00`], temperature_2m: [3], weather_code: [1] },
        daily: { time: [day], weather_code: [1], temperature_2m_max: [4], temperature_2m_min: [0], sunrise: [`${day}T08:00`], sunset: [`${day}T16:00`], daylight_duration: [28_800] },
        current_units: { temperature_2m: "°C" }, utc_offset_seconds: -at.getTimezoneOffset() * 60,
      },
    } as Weather;
    fakeDeck.actions.run.mockImplementation(async (method: string) => (method === "weather.read" ? weather : undefined));
    const host = await render(<ClockFace config={{ clockDesign: "dayarc" }} time={at} />);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("weather.read", expect.objectContaining({ latitude: 50, longitude: 10 }), { quiet: true });
    expect(host.querySelector(".arc-sun")).not.toBeNull();
    expect(host.querySelector(".arc-rise")?.textContent).toBe("08:00");
    expect(host.querySelector(".arc-set")?.textContent).toBe("16:00");
    expect(host.querySelector(".arc-line")?.textContent).toBe("Noch 1 h 25 min Tageslicht");
  });

  it("put the world clock's places side by side with their offsets and days", async () => {
    const winter = new Date("2026-12-14T22:30:00Z");
    const host = await render(<ClockFace config={{ clockDesign: "world", timeZone: "Europe/Berlin", clockZones: [{ zone: "Asia/Tokyo", label: "Tokio" }] }} time={winter} />);
    expect([...host.querySelectorAll(".wp-name")].map((n) => n.textContent)).toEqual(["Berlin", "Tokio"]);
    expect([...host.querySelectorAll(".wp-time")].map((n) => n.textContent)).toEqual(["23:30", "07:30"]);
    expect(host.querySelectorAll(".wp-meta")[1].textContent).toBe("Morgen · +8 h");
    expect(host.querySelector(".cf")!.getAttribute("aria-label")).toBe("Berlin 23:30, Tokio 07:30");
  });

  it("count the world clock's offsets from this PC's place", async () => {
    try {
      for (const [place, offset] of [["UTC", "Morgen · +9 h"], ["America/New_York", "Morgen · +14 h"], ["Asia/Seoul", "Heute"]]) {
        vi.stubEnv("TZ", place);
        const host = await render(<ClockFace config={{ clockDesign: "world", timeZone: "Europe/Berlin", clockZones: [{ zone: "Asia/Tokyo" }] }} time={new Date("2026-12-14T22:30:00Z")} />);
        expect(host.querySelectorAll(".wp-meta")[1].textContent, place).toBe(offset);
        cleanup();
      }
    } finally { vi.stubEnv("TZ", "Europe/Berlin"); }
  });
});

describe("clock faces planned for a card of a phone or tablet", () => {
  const card = (width: number, height: number) => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  };
  afterEach(() => { vi.restoreAllMocks(); });

  it("plan every design, keep its name for screen readers and leave the PC's faces alone", async () => {
    for (const { id } of clockDesigns) for (const [width, height] of [[336, 158], [102, 325], [117, 56]]) {
      card(width, height);
      let host = await render(<ClockFace config={{ clockDesign: id, clockStyle: id === "analog" ? "analog" : undefined, showSeconds: true, clockHours: "12", clockWeek: true, timeZone: "Asia/Tokyo" }} time={at} fit />);
      expect(host.querySelector(id === "world" ? ".world-row[data-form]" : ".face-plan"), `${id} ${width}x${height}`).not.toBeNull();
      if (id !== "digital" && id !== "analog") expect(host.querySelector(".cf")!.getAttribute("aria-label"), id).toMatch(/^Tokyo,? 10:35/);
      cleanup();
      host = await render(<ClockFace config={{ clockDesign: id, clockStyle: id === "analog" ? "analog" : undefined }} time={at} />);
      expect(host.querySelector(".face-plan, [data-planned], .world-row[data-form]"), id).toBeNull();
      cleanup();
    }
  });

  it("write hours above minutes in a tall card, read as one time, with the date below", async () => {
    card(102, 325);
    const host = await render(<ClockFace config={{}} time={at} fit />);
    const time = host.querySelector(".face-digits")!;
    expect(time.getAttribute("aria-label")).toBe("14:35");
    expect([...time.children].map((line) => line.textContent)).toEqual(["14", "35"]);
    expect(host.querySelector(".face-date")?.textContent).toBe("Montag14. Dezember");
  });

  it.each(clockDesigns.map(({ id }) => id))("show on a larger card at least what a smaller one shows, AM/PM before date, week and seconds: %s", async (design) => {
    const words = (node: Node): string => (node.childNodes.length ? [...node.childNodes].map(words).join(" ") : node.textContent ?? "");
    /** What stands on the card, each as a rank that may only grow with it. */
    const content = (host: Element) => {
      const text = [...host.querySelectorAll(".face-texts, .lcd-top, .lcd-bottom, .lcd-aside, .rings-date")].map(words).join(" ");
      return {
        half: Number(/[AP]M/.test(host.textContent!)), place: Number(/Tokyo|New York/.test(host.textContent!)), week: Number(text.includes("KW")),
        // The LCD writes the whole date in its housing, in digits: weekday, day and month, as the short date does.
        date: text.includes("Dezember") || host.querySelector(".lcd-date") || design === "lcd" && /\bMO\b/i.test(text) ? 3 : /\bMO\b/i.test(text) ? 2 : text.includes("Dez") ? 1 : 0,
        seconds: Number(!!host.querySelector(".tx-s, .stack-s, .flip-card.small, .led-seconds, .lcd-seconds, .mx-seconds, .ring-fill.sec, .face-digits small + small") || host.querySelectorAll(".bin-group").length > 2),
      };
    };
    const shown: { width: number; height: number; is: ReturnType<typeof content> }[] = [];
    // Cards of a phone, some with the border that takes two pixels from their inside and some without.
    for (const width of [91, 117, 160, 251, 336, 614]) for (const height of [56, 63, 101, 156, 217, 435]) {
      card(width, height);
      const host = await render(<ClockFace config={{ clockDesign: design, clockStyle: design === "analog" ? "analog" : undefined, showSeconds: true, clockHours: "12", clockWeek: true, timeZone: "Asia/Tokyo", clockZones: design === "world" ? [{ zone: "America/New_York" }] : undefined }} time={at} fit />);
      const is = content(host);
      shown.push({ width, height, is });
      // Seconds without AM/PM read as another time.
      if (is.seconds && design !== "analog") expect(is.half, `${width}x${height}`).toBe(1);
    }
    for (const small of shown) for (const large of shown) if (large.width >= small.width && large.height >= small.height) for (const part of ["half", "place", "week", "date", "seconds"] as const)
      if (large.is[part] < small.is[part]) expect.fail(`${part} is on ${small.width}x${small.height} (${small.is[part]}), but not on ${large.width}x${large.height} (${large.is[part]})`);
    // From a card of three by three cells on the time has its AM/PM (a word clock and a dial with hands have none).
    if (design !== "words" && design !== "analog") for (const { width, height, is } of shown) if (width > 117 && height > 63) expect(is.half, `${width}x${height}`).toBe(1);
  });

  it("write the LCD's day and month as the language does", async () => {
    card(336, 158);
    const date = async () => {
      const host = await render(<ClockFace config={{ clockDesign: "lcd" }} time={at} fit />), parts = [...host.querySelector(".lcd-date")!.children];
      const lit = (el: Element) => [...el.querySelectorAll("polygon")].map((x) => (x.classList.contains("on") ? 1 : 0)).join("");
      const read = { digits: parts.filter((el) => el.matches("svg")).map(lit), sign: parts.find((el) => el.matches(".lcd-dot"))!.getAttribute("data-sign") };
      cleanup();
      return read;
    };
    const german = await date();
    expect(german.sign).toBeNull();
    setLanguage("en");
    // The language of the browser decides between 14/12 and 12/14 (locale()).
    const browser = vi.spyOn(navigator, "language", "get").mockReturnValue("en-GB");
    expect(await date()).toEqual({ digits: german.digits, sign: "/" });
    browser.mockReturnValue("en-US");
    expect(await date()).toEqual({ digits: [...german.digits.slice(2), ...german.digits.slice(0, 2)], sign: "/" });
  });

  it("write the time beside a dial without hands on the smallest cards too", async () => {
    for (const clockDial of ["orbit", "sector"] as const) for (const [width, height] of [[91, 63], [117, 56], [102, 98]]) {
      card(width, height);
      const host = await render(<ClockFace config={{ clockStyle: "analog", clockDial, clockHours: "12" }} time={at} fit />);
      expect(host.querySelector(".face-time")?.textContent, `${clockDial} ${width}x${height}`).toBe("2:35 PM");
      cleanup();
    }
  });

  it("never give AM/PM a line of its own", async () => {
    for (const clockDesign of ["digital", "flip", "led", "lcd", "matrix", "minimal", "outline", "stacked"] as const) for (const [width, height] of [[102, 325], [162, 662], [336, 662], [220, 437]]) {
      card(width, height);
      const host = await render(<ClockFace config={{ clockDesign, clockHours: "12" }} time={at} fit />);
      // In the row, behind the minutes of a tower ("side") or on the card of the Flip's hours.
      expect(host.textContent, `${clockDesign} ${width}x${height}`).toContain("PM");
      expect(host.querySelector('[data-tower=""]:not(:has(.flip-card:first-child .flip-corner))'), `${clockDesign} ${width}x${height}`).toBeNull();
      cleanup();
    }
    card(336, 158);
    const host = await render(<ClockFace config={{ clockHours: "12" }} time={at} fit />);
    expect(host.querySelector(".face-digits")?.textContent).toBe("2:35PM");
  });

  it("keep the plan while only the seconds change", async () => {
    card(336, 158);
    const host = await render(<ClockFace config={{ showSeconds: true }} time={at} fit />);
    const size = host.querySelector<HTMLElement>(".face-digits")!.style.fontSize;
    await render(<ClockFace config={{ showSeconds: true }} time={new Date(2026, 11, 14, 14, 35, 41)} fit />);
    expect(host.querySelector(".face-digits")?.textContent).toBe("14:3541");
    expect(host.querySelector(".face-digits")?.getAttribute("aria-label")).toBe("14:35:41");
    expect(host.querySelector<HTMLElement>(".face-digits")!.style.fontSize).toBe(size);
  });

  it("show the lit words as a sentence on a small card and the grid with its place on a large one", async () => {
    card(102, 158);
    let host = await render(<ClockFace config={{ clockDesign: "words" }} time={at} fit />);
    expect(host.querySelector(".words-sentence")?.textContent).toBe("ES IST FÜNF NACH HALB DREI");
    expect(host.querySelector(".words-grid")).toBeNull();
    cleanup();
    card(336, 437);
    host = await render(<ClockFace config={{ clockDesign: "words", timeZone: "Asia/Tokyo" }} time={at} fit />);
    expect(host.querySelectorAll(".words-grid > span")).toHaveLength(108);
    expect(host.querySelector(".words-sentence")).toBeNull();
    expect(host.querySelector(".face-zone")?.textContent).toContain("Tokyo");
  });

  it("have room for the longest sentences on the smallest cards, in German and English", async () => {
    for (const [clockWords, hour, minute, said] of [["de", 0, 15, "ES IST VIERTEL NACH ZWÖLF"], ["de", 7, 20, "ES IST ZWANZIG NACH SIEBEN"], ["en", 12, 15, "IT IS QUARTER PAST TWELVE"], ["en", 10, 35, "IT IS TWENTY FIVE TO ELEVEN"]] as const) {
      for (const [width, height] of [[91, 63], [117, 56], [102, 98]]) {
        card(width, height);
        const host = await render(<ClockFace config={{ clockDesign: "words", clockWords }} time={new Date(2026, 11, 14, hour, minute)} fit />);
        expect(host.querySelector(".face-plan .words-sentence")?.textContent, `${said} ${width}x${height}`).toBe(said);
        cleanup();
      }
    }
  });
});

describe("clock settings", () => {
  const settings = async (draft: WidgetConfig) => {
    const setDraft = vi.fn();
    await render(<ClockSettings draft={draft} setDraft={setDraft} />);
    return setDraft;
  };
  const toggle = (name: string) => document.querySelector(`[role="switch"][aria-label="${name}"]`);

  it("offer every design as one radio with a still preview, and the chosen design's options only", async () => {
    const setDraft = await settings({});
    const group = getByRole("radiogroup", "Design");
    expect(allByRole("radio", group)).toHaveLength(14);
    expect(getByRole("radio", "Digital", group).getAttribute("aria-checked")).toBe("true");
    expect(group.querySelectorAll('.clock-thumb[aria-hidden="true"]')).toHaveLength(14);
    // The digital clock: seconds, date, colour, font, 12/24 h, glow and zone; no animation, no words.
    expect(toggle("Sekunden anzeigen")).not.toBeNull();
    expect(queryByRole("radiogroup", "Datum")).not.toBeNull();
    expect(queryByRole("radiogroup", "Animation")).toBeNull();
    expect(queryByRole("radiogroup", "Sprache der Wörter")).toBeNull();
    await click(getByRole("radio", "Wortuhr", group));
    expect(setDraft).toHaveBeenLastCalledWith({ clockDesign: "words" });
  });

  it("show the word clock's own options and no seconds", async () => {
    await settings({ clockDesign: "words" });
    expect(queryByRole("radiogroup", "Sprache der Wörter")).not.toBeNull();
    expect(toggle("Minutenpunkte")).not.toBeNull();
    expect(toggle("„viertel drei“ und „dreiviertel drei“")).not.toBeNull();
    expect(toggle("Sekunden anzeigen")).toBeNull();
    expect(queryByRole("radiogroup", "Animation")).not.toBeNull();
  });

  it("offer the six analog faces and write analog and the new dials the way older versions keep", async () => {
    const setDraft = await settings({ clockStyle: "analog" });
    expect(allByRole("radio", getByRole("radiogroup", "Zifferblatt"))).toHaveLength(6);
    expect(toggle("Sekundenzeiger")).not.toBeNull();
    await click(getByRole("radio", "Umlauf"));
    // Saved so that 0.33 keeps the clock: clockFace stays on a dial it knows, the new dial goes into clockDial.
    expect(setDraft).toHaveBeenLastCalledWith({ clockStyle: "analog", clockDial: "orbit" });
  });

  it("say that the Flip moves anyway and offer it no animation choice", async () => {
    await settings({ clockDesign: "flip" });
    expect(document.body.textContent).toContain("auch mit „Bewegung reduzieren“");
    expect(queryByRole("radiogroup", "Animation")).toBeNull();
  });

  it("add a further place to the world clock from the time zone search", async () => {
    const setDraft = await settings({ clockDesign: "world" });
    await type(getByRole("textbox", "Ort suchen"), "tokyo");
    await click(getByRole("button", "Asia/Tokyo"));
    expect(setDraft).toHaveBeenLastCalledWith({ clockDesign: "world", clockZones: [{ zone: "Asia/Tokyo" }] });
  });

  it("keep the own colour with the clock", async () => {
    const setDraft = await settings({ clockDesign: "led" });
    await click(getByRole("radio", "Eigene"));
    const written = setDraft.mock.lastCall![0] as WidgetConfig;
    expect(written.clockColor).toBe("own");
    expect(written.clockOwnColor).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
