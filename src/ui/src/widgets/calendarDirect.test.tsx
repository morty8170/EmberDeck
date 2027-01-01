// The calendar's card on a phone or tablet: the next appointment first (when, what, where), below or beside it as many
// further ones as the card holds, "+N" for the others and never one more or less; a tap opens the details, "+N" the sheet
// with all of them by day. An outage stays visible. In German and in English (AM and PM too). What fits where is agendaPlan.test.ts, how
// things are said agendaWords.test.ts. Invented data; the clock stands at Wednesday, 16 December 2026, 10:00.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarEvent } from "../extraWidgets";
import { setHour12 } from "../calendarTime";
import { setLanguage } from "../i18n";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render, settle } from "../test/dom";
import { CalendarDirect } from "./CalendarDirect";
import type { DirectStatus } from "./direct/FitList";

const day = (offset: number, hour = 0, minute = 0) => new Date(2026, 11, 16 + offset, hour, minute).getTime();
const now = day(0, 10);
const timed = (title: string, from: number, minutes = 60, location?: string): CalendarEvent =>
  ({ calendar: "Familie", title, start: new Date(from).toISOString(), end: new Date(from + minutes * 60_000).toISOString(), allDay: false, ...(location ? { location } : {}) });
const doctor = timed("Zahnarzt", day(0, 11), 60, "Praxis am Markt, Musterstraße 12, 12345 Musterstadt");
const many = [doctor, timed("Training", day(0, 18, 30)), timed("Elternabend in der Grundschule", day(1, 19, 30), 90), timed("Paket abholen", day(1, 17)),
  timed("Auto in die Werkstatt bringen", day(3, 8)), timed("Abendessen mit Alex und Sam", day(3, 18, 45), 120, "Musterstraße 12"), timed("Projektplanung für das nächste Quartal", day(5, 9))];

/** The card with `events` in a room of `width` × `height` px. Its parts are as large as the browser makes them. */
async function card(events: readonly CalendarEvent[], { width = 336, height = 324, status, at = now, text = 1 }: { width?: number; height?: number; status?: DirectStatus; at?: number; text?: number } = {}) {
  const room = (el: HTMLElement) => {
    const rest = el.closest<HTMLElement>(".agenda-rest"), lead = rest?.previousElementSibling as HTMLElement | null | undefined;
    if (!rest || !lead) return { width, height };
    const high = parseFloat(lead.style.height), most = parseFloat(rest.style.maxHeight || rest.style.height.replace(/^.*,/, "")) || Infinity;
    return high ? { width, height: Math.min(most, height - high - 12) } : { width: width - parseFloat(lead.style.width) - 12, height: Math.min(most, height) };
  };
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) { return room(this).width; });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) { return room(this).height; });
  const size = getComputedStyle;
  vi.stubGlobal("getComputedStyle", (el: Element) => { const style = size(el), read = style.getPropertyValue.bind(style); style.getPropertyValue = (name) => (name === "--card-text" ? String(text) : read(name)); return style; });
  await render(<div className="app"><div className="grid-stack-item-content"><CalendarDirect events={events} now={at} status={status} /></div></div>);
}
const box = () => document.querySelector<HTMLElement>(".agenda-box")!;
const lead = () => box().querySelector<HTMLElement>(".agenda-lead, .agenda-parts[data-form=one] .fit-cell")!;
const rows = () => [...box().querySelectorAll<HTMLElement>(".agenda-rest .fit-cell")];
/** How many the card says there are besides those it shows. */
const others = () => Number(/(\d+) (?:weitere anzeigen|more)/i.exec(allByRole("button", box()).map(nameOf).join(" | "))?.[1] ?? /\+(\d+)/.exec(box().textContent ?? "")?.[1] ?? 0);
const sheets = () => [...document.querySelectorAll<HTMLElement>(".widget-sheet")];
const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** The language, and how times are written: "en-US" with AM and PM ("Uhrzeit" in the settings), "en-GB" with 24 hours. */
const speak = (tag: "de-DE" | "en-US" | "en-GB") => { setLanguage(tag === "de-DE" ? "de" : "en"); setHour12(tag === "en-US"); vi.spyOn(navigator, "language", "get").mockReturnValue(tag); };
const close = async () => { await click(getByRole("button", /^(Schließen|Close)$/, sheets().at(-1)!)); await settle(); };

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); setLanguage("de"); setHour12(false); });

describe("the calendar's card on a phone or tablet", () => {
  it.each([["de-DE", "Zahnarzt, Heute, 11:00 – 12:00 · in 1 Std.: Details. Praxis am Markt"], ["en-US", "Zahnarzt, Today, 11:00 AM – 12:00 PM · in 1 h: details. Praxis am Markt"],
    ["en-GB", "Zahnarzt, Today, 11:00 – 12:00 · in 1 h: details. Praxis am Markt"]] as const)("puts the next appointment first and says how many it does not show, at every size (%s)", async (language, name) => {
    speak(language);
    for (const [width, height] of [[140, 84], [147, 70], [200, 84], [316, 84], [140, 112], [147, 111], [140, 168], [316, 168], [316, 280], [140, 616], [316, 616], [600, 90], [600, 180], [760, 1100], [1200, 640]]) {
      await card(many, { width, height });
      expect(nameOf(lead())).toContain(name);
      expect(text(lead().querySelector("strong"))).toBe("Zahnarzt");
      expect(text(lead().querySelector(".agenda-when"))).toContain("11:00");
      expect([width, height, 1 + rows().length + others()]).toEqual([width, height, many.length]);
      cleanup();
    }
  });

  it("fills a large card with all of them, by time and without \"+N\"", async () => {
    await card(many, { width: 760, height: 1100 });
    expect(rows().map((row) => nameOf(row).split(",")[0])).toEqual(["Training", "Paket abholen", "Elternabend in der Grundschule", "Auto in die Werkstatt bringen", "Abendessen mit Alex und Sam", "Projektplanung für das nächste Quartal"]);
    expect(others()).toBe(0);
    // In front of a row its time over its day.
    expect(text(rows()[1].querySelector(".agenda-time"))).toBe("17:00Morgen");
  });

  it("on a card that holds one, that one opens all of them", async () => {
    await card(many, { width: 140, height: 84 });
    expect(nameOf(lead())).toMatch(/6 weitere anzeigen$/);
    await click(lead());
    expect(sheets()).toHaveLength(1);
    expect(allByRole("heading", sheets()[0]).map(text)).toEqual(["Termine", "Heute", "Morgen", "Samstag, 19. Dez.", "Montag, 21. Dez."]);
  });

  it("does not shrink for a smaller text size: it would fall below what can be read", async () => {
    const letters = () => box().querySelector<HTMLElement>(".agenda-parts")!.style.getPropertyValue("--card-text");
    for (const [text, drawn] of [[.7, "1.000"], [1, "1.000"], [1.4, "1.400"]] as const) {
      await card(many, { width: 300, height: 300, text });
      expect(letters()).toBe(drawn);
      cleanup();
    }
  });

  it("with a single appointment is about that one: in the middle, a tap opens its details", async () => {
    await card([doctor]);
    expect(box().querySelector(".agenda-next[data-only]")).not.toBeNull();
    expect(allByRole("button", box())).toHaveLength(1);
    expect(others()).toBe(0);
    await click(lead());
    expect(text(sheets()[0])).toContain("11:00 – 12:00");
  });
});

describe("long words and little room, in German and in English", () => {
  it.each([["de-DE", "Weihnachtsferienbeginn der Kinder"], ["en-US", "Misunderstandings between neighbours"]] as const)("the title of the next one is always there, its button has all of it (%s)", async (language, title) => {
    speak(language);
    for (const width of [108, 140, 176]) for (const height of [44, 69, 114, 155, 379]) for (const events of [[timed(title, day(0, 11))], [timed(title, day(0, 11)), ...many.slice(1)]]) {
      await card(events, { width, height, text: 1.08 });
      const shown = text(lead().querySelector("strong")), first = title.split(" ")[0];
      expect(shown.length, `${width}×${height}: „${shown}“`).toBeGreaterThan(5);
      expect(first.startsWith(shown.split(" ")[0].replace("…", "")), `${width}×${height}: „${shown}“`).toBe(true);
      expect(nameOf(lead())).toContain(title);
      cleanup();
    }
  });

  it.each([["de-DE", ["Morgen, 14:30", "Do, 14:30"]], ["en-US", ["Tomorrow, 2:30 PM", "Thu, 2:30 PM"]]] as const)("a narrow row with \"+N\" says a shorter time instead of a cut one (%s)", async (language, wordings) => {
    speak(language);
    let short = 0;
    for (let width = 270; width <= 420; width += 6) {
      await card([doctor, timed("Training", day(1, 14, 30)), ...many.slice(2)], { width, height: 76, text: 1.08 });
      const badge = box().querySelector(".agenda-rest .fit-badge"), line = text(rows()[0]?.querySelector(".fit-meta > span")).replace(/[\u202f\u00a0]/g, " ");
      if (badge) { expect(wordings, `${width} px`).toContain(line); short += Number(line === wordings[1]); }
      cleanup();
    }
    expect(short).toBeGreaterThan(0);
  });
});

describe("the rows of one card are alike, in German and in English", () => {
  /** Four tomorrow, what is said about when they are of different length, then one on another day. */
  const holidays: CalendarEvent = { calendar: "Familie", title: "Ferien", start: "2026-12-17", end: "2027-01-04", allDay: true };
  const tomorrow = [doctor, timed("Training", day(1, 3, 15)), timed("Kino", day(1, 10, 45)), timed("Paket abholen", day(1, 17), 30, "Musterstraße 12"), timed("Elternabend in der Grundschule", day(1, 22, 30)), timed("Werkstatt", day(3, 8))];
  const said = () => rows().map((row) => text(row.querySelector(".fit-meta > span")).replace(/[\u202f\u00a0]/g, " "));

  it.each([["de-DE", /^Morgen, /, /^Do, /], ["en-US", /^Tomorrow, /, /^Thu, /]] as const)("the same day has the same name in all of them, its long one where that fits everywhere (%s)", async (language, long, short) => {
    speak(language);
    const seen = { long: 0, short: 0 };
    // (From 280 px on the time stands in front of the rows.)
    for (let width = 120; width < 280; width += 12) for (const height of [280, 420]) {
      await card([doctor, holidays, ...tomorrow.slice(1)], { width, height, text: 1.08 });
      const names = said().slice(0, 4), at = `${width}×${height}: ${names.join(" | ")}`;
      if (names.length > 1) {
        const all = names.filter((name) => long.test(name)).length;
        expect(all === names.length || names.every((name) => short.test(name)), at).toBe(true);
        seen[all ? "long" : "short"]++;
      }
      cleanup();
    }
    expect(seen.long).toBeGreaterThan(5);
    expect(seen.short).toBeGreaterThan(0);
  });

  it("the time is in front of all of them or of none, also in a last one over two columns", async () => {
    const forms = new Set<boolean>();
    for (let width = 340; width <= 900; width += 40) for (const height of [110, 170, 300]) {
      await card(tomorrow.slice(0, 4), { width, height });
      const front = rows().map((row) => !!row.querySelector(".agenda-time"));
      if (front.length > 1) { expect(new Set(front).size, `${width}×${height}`).toBe(1); forms.add(front[0]); }
      cleanup();
    }
    expect(forms.size).toBe(2);
  });

  it("a place that has room in the normal letters stays: the letters grow only as far as it does", async () => {
    // Two rows with a lot of height: larger letters would push the place out.
    const events = [doctor, timed("Training", day(1, 9), 60, "Halle am Stadtpark"), timed("Kino", day(1, 20), 90, "Am Markt")];
    for (const width of [250, 270]) {
      await card(events, { width, height: 420 });
      expect(rows().map((row) => text(row.querySelector(".fit-meta"))), `${width} px`).toEqual(["Morgen, 09:00Halle am Stadtpark", "Morgen, 20:00Am Markt"]);
      cleanup();
    }
  });
});

describe("what a tap opens", () => {
  it("the details of the next one: when, all of the place, the calendar; then the focus is back on it", async () => {
    await card(many);
    lead().focus();
    await click(lead());
    const [sheet] = sheets();
    expect(text(getByRole("heading", "Zahnarzt", sheet))).toBe("Zahnarzt");
    expect([...sheet.querySelectorAll("dl > div")].map(text)).toEqual(["Zeit11:00 – 12:00", "OrtPraxis am Markt, Musterstraße 12, 12345 Musterstadt", "KalenderFamilie"]);
    await close();
    expect(sheets()).toHaveLength(0);
    expect(document.activeElement).toBe(lead());
  });

  it("the details of a further one", async () => {
    await card(many);
    await click(rows()[0]);
    expect(text(sheets()[0])).toContain("Training");
    expect(text(sheets()[0])).toContain("18:30 – 19:30");
  });

  it("\"+N\": all of them by day, from and until, each with its details over the list", async () => {
    await card(many, { width: 316, height: 168 });
    await click(getByRole("button", /weitere anzeigen$/, box()));
    const [sheet] = sheets(), entries = [...sheet.querySelectorAll<HTMLElement>(".agenda-day .fit-cell")];
    expect(text(sheet)).toContain("7 Termine");
    expect(entries.map((entry) => nameOf(entry).split(",")[0])).toEqual(["Zahnarzt", "Training", "Paket abholen", "Elternabend in der Grundschule", "Auto in die Werkstatt bringen", "Abendessen mit Alex und Sam", "Projektplanung für das nächste Quartal"]);
    expect(text(entries[0].querySelector(".agenda-time"))).toBe("11:0012:00");
    await click(entries[5]);
    expect(sheets()).toHaveLength(2);
    expect(text(sheets()[1])).toContain("Musterstraße 12");
    await close();
    expect(sheets()).toHaveLength(1);
  });

  it("says all of it in English too", async () => {
    speak("en-US");
    await card(many, { width: 316, height: 168 });
    await click(getByRole("button", /^Show \d more$|more$/, box()));
    expect(allByRole("heading", sheets()[0]).map(text)).toEqual(["Events", "Today", "Tomorrow", "Saturday, Dec 19", "Monday, Dec 21"]);
    expect(text(sheets()[0])).toContain("7 events");
    expect(text(sheets()[0].querySelector(".agenda-time"))).toBe("11:00 AM12:00 PM");
    expect(text(document.body)).not.toMatch(/Heute|Morgen|Termin|Uhr|ganztägig|Min\.|Std\./);
  });
});

describe("what goes on now, begins soon or is missing", () => {
  const when = () => box().querySelector<HTMLElement>(".agenda-when")!;
  it("has the accent colour from a quarter of an hour before it on, and says until when it goes on", async () => {
    await card([doctor], { at: day(0, 10, 44) });
    expect(when().dataset.soon).toBeUndefined();
    cleanup();
    await card([doctor], { at: day(0, 10, 45) });
    expect(when().dataset).toMatchObject({ soon: "true" });
    expect(when().dataset.now).toBeUndefined();
    cleanup();
    await card([doctor], { at: day(0, 11, 20) });
    expect(when().dataset).toMatchObject({ soon: "true", now: "true" });
    expect(text(when())).toBe("Läuft gerade · bis 12:00");
  });

  it("a whole day is neither: no accent colour, no time until then", async () => {
    await card([{ calendar: "Familie", title: "Geburtstag", start: "2026-12-16", end: "2026-12-17", allDay: true }]);
    expect(text(when())).toBe("Heute, ganztägig");
    expect(when().dataset.soon).toBeUndefined();
  });

  it("says on the card and in its sheets what could not be loaded", async () => {
    const status: DirectStatus = { warn: true, lines: ["Nicht geladen: Arbeit"], short: ["1 Kalender fehlt"] };
    for (const events of [[doctor], many]) {
      await card(events, { status });
      expect(text(box().querySelector(".fit-status"))).toMatch(/Nicht geladen: Arbeit|1 Kalender fehlt/);
      await click(lead());
      expect(text(sheets()[0].querySelector(".direct-status-full"))).toBe("Nicht geladen: Arbeit");
      cleanup();
    }
  });

  it.each([["de-DE", "Nicht geladen: Arbeit"], ["en-US", "Not loaded: Work"]] as const)("on a low card a sign says so, with the words as its name, and the appointments keep the room; the sheets say all of it (%s)", async (language, line) => {
    speak(language);
    const status: DirectStatus = { warn: true, lines: [line], short: ["1"] };
    for (const [width, height] of [[352, 44], [248, 58], [483, 44]]) {
      await card(many, { width, height, status });
      expect(box().querySelector(".fit-status")).toBeNull();
      expect(nameOf(getByRole("img", line, box()))).toBe(line);
      expect(text(lead().querySelector("strong"))).toBe("Zahnarzt");
      await click(getByRole("button", /weitere anzeigen$|more$/, box()));
      expect(sheets()[0].querySelectorAll(".direct-status-full")).toHaveLength(1);
      expect(text(sheets()[0].querySelector(".direct-status-full"))).toBe(line);
      await click(sheets()[0].querySelectorAll<HTMLElement>(".agenda-day .fit-cell")[1]);
      expect(text(sheets()[1].querySelector(".direct-status-full"))).toBe(line);
      cleanup();
    }
    // A higher card has its line, and no sign.
    await card(many, { width: 316, height: 168, status });
    expect(box().querySelector(".fit-status")).not.toBeNull();
    expect(queryByRole("img", line, box())).toBeNull();
  });

  it("has nothing that changes a calendar and no list that scrolls", async () => {
    await card(many);
    expect(queryByRole("textbox")).toBeNull();
    expect(allByRole("button", box()).every((button) => /Details|weitere anzeigen$/.test(nameOf(button)))).toBe(true);
  });
});
