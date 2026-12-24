// Component tests (happy-dom, no PC): what a phone or tablet reads only every few minutes – the appointments of the calendar
// and of the screen saver, the headlines and their pictures, the prices, the GitHub repositories and their lists –, over a
// link that goes away and comes back. Until 0.35.1 a question that got lost with the link was asked again only at the card's
// usual time, 5 to 30 minutes later: "Termine nicht abrufbar", "Kurse nicht abrufbar", a list of issues that never came.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asked, card, connect, disconnect, later, link, pc, said, show, type Said } from "../test/devicePc";
import { click, getByRole } from "../test/dom";
import { SaverPanel } from "./SaverPanel";

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const noon = new Date(2026, 11, 20, 12, 0, 0).getTime();

/** What a working PC says. */
const answers: Record<string, unknown> = {
  "ha.events": { failed: [], events: [{ calendar: "Familie", title: "Zahnarzt", start: "2026-12-21T09:30:00", end: "2026-12-21T10:30:00", allDay: false }] },
  "feeds.read": { feeds: [{ id: "f1", title: "Demo-News", ok: true, error: null, fetchedAt: noon }],
    items: [{ id: "f1:1", feedId: "f1", title: "Schlagzeile des Tages", link: "https://example.com/1", summary: null, image: null, imagePending: true, published: noon - MINUTE }] },
  "feeds.images": { "f1:1": "data:image/gif;base64,R0lGODlhAQABAAAAACw=" },
  "markets.quotes": { at: noon, errors: [], quotes: [{ kind: "crypto", symbol: "ember-coin", name: "Ember Coin", ticker: "EMB", price: 42.5, currency: "EUR", changePercent: 1.2, updated: noon, source: "Demo-Kurse" }] },
  "github.repos": { at: noon, rate: { authenticated: false, limit: 60, remaining: 52, reset: 0 }, repos: [{ repo: "demo-org/ember-tools", ok: true, name: "ember-tools", stars: 4321 }] },
  "github.details": { items: [{ number: 7, title: "Knopf zu klein", state: "open", comments: 0 }] },
};
const working = (method: string): Said | undefined => (method in answers ? { result: answers[method] } : undefined);
/** The PC answers everything but `method`, to which it says `word`. */
const but = (method: string, word: Said) => (asks: string) => (asks === method ? word : working(asks));

const news = card("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }], newsLayout: "cards" }), github = card("github", { githubRepos: ["demo-org/ember-tools"] });
const picture = () => document.querySelectorAll('img[src^="data:image/gif"]').length > 0;
const shows = (words: string) => () => said().includes(words);
interface Place { command: string; card: ReactNode; there: () => boolean; every: number; open?: () => Promise<void> }
/** Every place that reads so seldom, what it asks, when its answer shows, and how often it asks (0: only once; the pictures
 * come with the headlines). */
const places: [string, Place][] = [
  ["the calendar", { command: "ha.events", card: card("calendar"), there: shows("Zahnarzt"), every: 5 * MINUTE }],
  ["the screen saver's appointment", { command: "ha.events", card: <SaverPanel look={{ infoCalendar: true }} time={new Date(noon)} shift={{ x: 0, y: 0 }} />, there: shows("Zahnarzt"), every: 5 * MINUTE }],
  ["the headlines", { command: "feeds.read", card: news, there: shows("Schlagzeile des Tages"), every: 30 * MINUTE }],
  ["the pictures of the headlines", { command: "feeds.images", card: news, there: picture, every: 30 * MINUTE }],
  ["the prices", { command: "markets.quotes", card: card("markets", { marketSymbols: [{ id: "m1", kind: "crypto", symbol: "ember-coin" }] }), there: shows("42,50"), every: 5 * MINUTE }],
  ["the GitHub repositories", { command: "github.repos", card: github, there: shows("4.321"), every: 15 * MINUTE }],
  ["a list of a GitHub repository", { command: "github.details", card: github, there: shows("Knopf zu klein"), every: 0,
    open: async () => { await click(getByRole("button", /ember-tools/)); await click(getByRole("tab", "Issues")); } }],
];
/** Any words about a failure, on the card or as a message of the page. */
const failure = /nicht abrufbar|nicht erreichbar|nicht aktualisiert|fehlgeschlagen|Neuer Versuch|getrennt/;
const LOST = "Verbindung zum PC getrennt.";

beforeEach(() => {
  connect(noon);
  pc.says = working;
  pc.snapshot = { haStatus: "Verbunden", haControls: [{ entityId: "calendar.family", domain: "calendar", name: "Familie", state: "off" }] };
});
afterEach(disconnect);

describe.each(places)("what a device reads now and then: %s", (_, { command, card, there, every, open }) => {
  const see = async () => { await show(card); await open?.(); };

  it("comes as soon as the link is back, when the question went away with it, and nothing says that it failed", async () => {
    pc.says = but(command, "gone");
    await see();
    expect(asked(command)).toBe(1);
    expect(there()).toBe(false);
    expect(said()).not.toMatch(failure);
    await later(20_000);
    expect(said()).not.toMatch(failure);
    pc.says = working;
    await link("open");
    expect(there()).toBe(true);
    expect(asked(command)).toBe(2);
  });

  it("comes a moment later when only the question got lost and the link stays (a phone that changes to another way to the PC)", async () => {
    pc.says = but(command, { error: LOST });
    await see();
    expect(said()).not.toMatch(failure);
    // Less and less often, should that go on: after 1, 4, 10, 25, 55, 115, 235 seconds.
    await later(4 * MINUTE);
    expect(asked(command)).toBe(8);
    expect(said()).not.toMatch(failure);
    pc.says = working;
    await later(5 * MINUTE);
    expect(there()).toBe(true);
  });

  it("comes also when the link takes minutes to be built again, and until then nothing says that it failed", async () => {
    pc.says = but(command, "gone");
    await see();
    await link("connecting");
    pc.says = working;
    for (let minute = 0; minute < 8; minute++) {
      await later(MINUTE);
      expect(said()).not.toMatch(failure);
    }
    expect(asked(command)).toBe(1);
    await link("open");
    expect(there()).toBe(true);
    expect(asked(command)).toBe(2);
  });

  it("is asked for once more when the link is back, however long it was away and however often its time came", async () => {
    await see();
    expect(there()).toBe(true);
    const before = asked(command);
    await link("closed");
    await later(8 * HOUR);
    expect(there()).toBe(true);
    expect(asked(command)).toBe(before);
    await link("open");
    expect(asked(command)).toBe(before + (every ? 1 : 0));
  });

  it("waits for its usual time when the PC itself says that it cannot, also when the link goes and comes meanwhile", async () => {
    pc.says = but(command, { error: "GitHub-Limit erreicht." });
    await see();
    expect(asked(command)).toBe(1);
    await link("closed");
    await link("open");
    pc.says = working;
    await later((every || HOUR) - 1000);
    expect(asked(command)).toBe(1);
    expect(there()).toBe(false);
    if (!every) return;
    await later(1000);
    expect(asked(command)).toBe(2);
    expect(there()).toBe(true);
  });
});

it("asks anew for a card that was changed while the first answer is still on its way", async () => {
  // On a device the question names only its card; what that shows now the PC takes from its own profile. The answer to the
  // first question would lack the new price until the card's next time.
  const prices = (...symbols: string[]) => card("markets", { marketSymbols: symbols.map((symbol) => ({ id: symbol, kind: "crypto" as const, symbol })) });
  pc.says = but("markets.quotes", "silent");
  await show(prices("ember-coin"));
  await later(500);
  await show(prices("ember-coin", "demo-coin"));
  expect(asked("markets.quotes")).toBe(2);
});

it("says as before what the PC could not fetch, and for how long", async () => {
  pc.says = but("ha.events", { error: "Home Assistant antwortet nicht." });
  await show(card("calendar"));
  expect(said()).toContain("Termine nicht abrufbar");
  expect(said()).toContain("Neuer Versuch in 5 Minuten.");
  pc.says = but("markets.quotes", { error: "Unerwartete Antwort." });
  await show(card("markets", { marketSymbols: [{ id: "m1", kind: "crypto", symbol: "ember-coin" }] }));
  expect(said()).toContain("Kurse nicht abrufbar");
});
