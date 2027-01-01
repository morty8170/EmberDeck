// Component tests (happy-dom, no PC): what a phone or tablet reads only every few minutes or once – the appointments of the
// calendar and of the screen saver, the headlines and their pictures, the prices, the GitHub repositories and their lists,
// the pictures of the picture frame, the games, the music apps, the Steam friends, the last speed tests –, over a link that
// goes away and comes back. Until 0.35.1 a question that got lost with the link was asked again only at the card's usual
// time, 1 to 30 minutes later: "Termine nicht abrufbar", "Bilder nicht gefunden", "Keine Spiele gefunden", a list of issues
// that never came.
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { forgetMusicApps } from "../musicApps";
import { asked, card, connect, disconnect, later, link, pc, said, show, type Said } from "../test/devicePc";
import { click, getByRole, queryByRole } from "../test/dom";
import { SpeedTest } from "../widgets/hardware/SpeedTest";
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
  "photos.list": { found: true, missing: 0, items: [{ url: "https://example.com/hafen.jpg", name: "Hafen", date: 0 }] },
  "games.library": [{ id: "steam:1", title: "Demo Racer", source: "Steam", lastPlayed: null }],
  "media.apps": [{ id: "demo-player", name: "Demo-Player", icon: null, running: false }],
  "steam.friends": { ready: true, at: noon, friends: [{ id: "1", name: "Freund Eins", state: "online", game: null, avatar: null }] },
  "speedtest.history": { results: [{ at: noon - HOUR, download: 412.5, upload: 38.2, ping: 11, jitter: 1.4, connection: "lan", provider: "Cloudflare" }] },
};
const working = (method: string): Said | undefined => (method in answers ? { result: answers[method] } : undefined);
/** The PC answers everything but `method`, to which it says `word`. */
const but = (method: string, word: Said) => (asks: string) => (asks === method ? word : working(asks));

const news = card("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }], newsLayout: "cards" }), github = card("github", { githubRepos: ["demo-org/ember-tools"] });
const picture = () => document.querySelectorAll('img[src^="data:image/gif"]').length > 0;
const frame = card("photos", { photoSource: { id: "p1", kind: "folder", name: "Urlaub" } }), harbour = () => document.querySelectorAll('img[src="https://example.com/hafen.jpg"]').length > 0;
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
  ["the picture frame", { command: "photos.list", card: frame, there: harbour, every: 10 * MINUTE }],
  ["the games", { command: "games.library", card: card("game"), there: () => !!queryByRole("button", /^Demo Racer (starten|– Details)/), every: 2 * MINUTE }],
  ["the music apps on the media card", { command: "media.apps", card: card("media"), there: () => !!queryByRole("button", "Demo-Player öffnen"), every: 0 }],
  ["the Steam friends", { command: "steam.friends", card: card("friends"), there: shows("Freund Eins"), every: MINUTE }],
  ["the last speed tests", { command: "speedtest.history", card: <SpeedTest />, there: shows("Letzte Messungen"), every: 0 }],
];
/** Any words about a failure, on the card or as a message of the page. */
const failure = /nicht abrufbar|nicht erreichbar|nicht gefunden|Keine Spiele|nicht aktualisiert|fehlgeschlagen|Neuer Versuch|getrennt/;
const LOST = "Verbindung zum PC getrennt.";

beforeEach(() => {
  forgetMusicApps(); // (A page that just started: no app is known from the test before.)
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
    // Less and less often, should that go on (counted until the card's usual time comes as well).
    const watched = Math.min(every || HOUR, 4 * MINUTE) - 1;
    await later(watched);
    expect(asked(command)).toBe([0, 1, 4, 10, 25, 55, 115, 235].filter((seconds) => seconds * 1000 <= watched).length);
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

describe("the picture frame of a device, whose pictures have addresses for one session with the PC only", () => {
  const folder = (session: number) => but("photos.list", { result: { found: true, missing: 0, items: ["a", "b", "c", "d", "e", "f"].map((name, i) => ({ url: `/m/session-${session}/photos/${name}.jpg`, name, date: i })) } });
  const picture = () => document.querySelector<HTMLImageElement>(".photo-layer.entering"), from = (session: number) => picture()?.getAttribute("src")?.startsWith(`/m/session-${session}/`) ?? false;
  /** No picture of the first session can be loaded (any more): the frame tries the next ones until it stops. */
  const fail = async () => {
    for (let i = 0; i < 12 && from(1); i++) {
      await act(async () => { picture()!.dispatchEvent(new Event("error")); });
      await later(100);
    }
  };
  beforeEach(async () => { pc.says = folder(1); await show(frame); expect(from(1)).toBe(true); });

  it("shows them at once when the link is back, also when it had stopped meanwhile because none could be loaded", async () => {
    await link("closed");
    await later(2 * MINUTE);
    await fail();
    expect(from(1)).toBe(false);
    pc.says = folder(2);
    await link("open");
    expect(from(2)).toBe(true);
    expect(said()).not.toMatch(/nicht lesbar|nicht gefunden/);
  });

  it("goes on with the new addresses when the old ones no longer work after a short interruption", async () => {
    await link("closed");
    pc.says = folder(2);
    await link("open");
    // The picture on the card stays; the next ones come due half a minute later.
    await later(MINUTE);
    expect(from(1)).toBe(true);
    await fail();
    expect(from(2)).toBe(true);
    expect(said()).not.toMatch(/nicht lesbar|nicht gefunden/);
  });

  it("waits five minutes as before when the PC names the same pictures again and none can be read", async () => {
    await later(MINUTE);
    const first = asked("photos.list");
    await fail();
    // Asked for the list once more, not again and again.
    expect(asked("photos.list")).toBe(first + 1);
    expect(said()).toContain("Bilder nicht lesbar");
    const before = asked("photos.list");
    await later(5 * MINUTE - 1000);
    expect(asked("photos.list")).toBe(before);
    expect(picture()).toBeNull();
    await later(1000);
    expect(asked("photos.list")).toBe(before + 1);
    expect(from(1)).toBe(true);
  });

  it("says as before when the PC does not find the folder", async () => {
    pc.says = but("photos.list", { result: { found: false, exists: false, missing: 0, items: [] } });
    await later(10 * MINUTE);
    expect(said()).toContain("Bilder nicht gefunden");
  });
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
