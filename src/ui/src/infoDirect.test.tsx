// Direct controls of the reading widgets (lane L9i2): on a phone (and a tablet card too small for the normal look) the
// agents' status, the limits, the clock and the picture frame open their details with a tap. News and prices are the shared
// list on every phone and tablet card (direct/FitList.tsx; what their cells hold: newsDirect.test.tsx,
// marketsDirect.test.tsx). (Games, Steam friends and GitHub: widgets/*Direct.test.tsx.) A tablet card with room keeps the
// others' normal look, and the PC's panel is unchanged. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { newDeviceLayout } from "./deviceLayouts";
import { defaultProfile } from "./profile";
import type { LinkState, RemoteLink } from "./remote/remoteLink";
import { RemoteGate } from "./remote/RemoteWidgets";
import { RemoteLinkContext } from "./remote/useLink";
import { emptySnapshot } from "./snapshotStore";
import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle } from "./test/dom";
import { asRole } from "./test/roles";
import type { HostRole } from "./transport";
import type { DeviceLayout, Snapshot, Widget, WidgetKind } from "./types";
import { WidgetContent } from "./widgets";
import { clearRefused, WidgetFrame, WidgetGateContext } from "./widgetContext";
import { calendarWeek } from "./widgets/infoDirect";
import { marketsStatus } from "./widgets/MarketsDirect";

const widget = (kind: WidgetKind, config: Widget["config"] = {}): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 4, h: 3, config });
function fakeLink(tier: string, approvals = false): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes: ["system", "games", "agents", "photos"],
    secure: false, tier, agentApprovals: approvals, name: "Demo-Pixel", lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}

const now = Date.now();
const news = {
  feeds: [{ id: "f1", title: "Demo-News", ok: true, fetchedAt: now }],
  items: Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, feedId: "f1", title: `Schlagzeile ${i + 1}`, link: `https://example.com/${i}`,
    summary: i === 0 ? "Der ganze Text der ersten Meldung, nicht gekürzt." : null, published: now - 60_000 })),
};
const quotes = { at: now, errors: [], quotes: [
  { kind: "crypto", symbol: "bitcoin", name: "Bitcoin", ticker: "BTC", price: 42_000, currency: "EUR", changePercent: 2.5, chart: [1, 2, 3], updated: now, source: "Demo-Kurse" },
  { kind: "crypto", symbol: "ether", name: "Ether", ticker: "ETH", price: 2_000, currency: "EUR", changePercent: -1, updated: now, source: "Demo-Kurse" },
] };
const repos = { at: now, rate: { authenticated: false }, repos: [
  { repo: "example/one", ok: true, name: "one", stars: 12, url: "https://example.com/one" },
  { repo: "example/two", ok: true, name: "two", stars: 3 },
  { repo: "example/three", ok: true, name: "three", stars: 1 },
] };
const games = [{ id: "g1", title: "Demo Racer", source: "Steam" }, { id: "g2", title: "Demo Quest", source: "Epic" }, { id: "g3", title: "Demo Tiles", source: "GOG" }];
const pictures = { found: true, missing: 0, items: [{ url: "https://photos.emberdeck.local/a.jpg", name: "a.jpg", date: 0 }, { url: "https://photos.emberdeck.local/b.jpg", name: "b.jpg", date: 0 }] };
const host = async (method: string) => ({ "feeds.read": news, "markets.quotes": quotes, "github.repos": repos, "games.library": games, "photos.list": pictures } as Record<string, unknown>)[method];

const limits = { rateLimits: { primary: { usedPercent: 40, windowDurationMins: 300, resetsAt: Math.floor(now / 1000) + 3600 }, secondary: { usedPercent: 10, windowDurationMins: 10080, resetsAt: Math.floor(now / 1000) + 86_400 } } };
const agentSnapshot = { ...emptySnapshot, codex: { ...emptySnapshot.codex, status: "ready", sessions: [], limits, limitsAt: new Date(now).toISOString(), sessionCount: 2, activeCount: 1, waitingCount: 0 } } as unknown as Snapshot;

/** The widget in a card of `width` × `height` px on the PC's panel or a device with a layout of `form`. */
async function mount(w: Widget, { role = "remote", form = "phone", width = 320, height = 116, snapshot = emptySnapshot, tier = "launch", answers = {}, approvals = false, controlMode }:
  { role?: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; snapshot?: Snapshot; tier?: string; answers?: Record<string, unknown>; approvals?: boolean;
    controlMode?: DeviceLayout["controlMode"] } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [{ ...newDeviceLayout(form, "Gerät"), ...(controlMode ? { controlMode } : {}) }];
  fakeDeck.reset({ profile, snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => (method in answers ? answers[method] : host(method)));
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  const card = <div className="app"><div className="grid-stack-item-content"><div className="widget-body">
    <WidgetFrame widget={w}><WidgetContent widget={w} /></WidgetFrame></div></div></div>;
  await render(role === "panel" ? card : <RemoteLinkContext.Provider value={fakeLink(tier, approvals)}>
    <WidgetGateContext.Provider value={role === "remote" ? RemoteGate : null}>{card}</WidgetGateContext.Provider></RemoteLinkContext.Provider>);
  await settle();
  await settle();
}
const card = () => document.querySelector<HTMLElement>(".grid-stack-item-content")!;
const sheet = () => document.querySelector<HTMLElement>(".widget-sheet");
/** The entries of the shared list, on the card or in a sheet. */
const cells = (scope: ParentNode = card()) => [...scope.querySelectorAll<HTMLElement>(".fit-cell")];
const main = (cell: Element) => cell.querySelector("strong")?.textContent;

beforeEach(() => { localStorage.clear(); clearRefused(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the clock's details", () => {
  it("names the ISO calendar week", () => {
    expect(calendarWeek(new Date("2026-12-16T12:00:00Z"), "UTC")).toBe(51);
    expect(calendarWeek(new Date("2027-01-01T12:00:00Z"), "UTC")).toBe(53);
    expect(calendarWeek(new Date("2021-01-04T12:00:00Z"), "UTC")).toBe(1);
  });
});

describe("news", () => {
  const w = () => widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }] });
  it("distinguishes an unreachable feed from an empty unread ticker", async () => {
    const feeds = [{ ...news.feeds[0], ok: false, error: "Zeitüberschreitung" }];
    await mount(widget("news", { ...w().config, newsUnreadOnly: true }), { role: "panel", height: 75, answers: { "feeds.read": { feeds, items: [] } } });
    expect(card().querySelector(".news-none")?.textContent).toBe("Feeds gerade nicht erreichbar.");
  });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel" });
    expect(document.querySelectorAll(".news-item").length).toBe(5);
    expect(document.querySelector(".fit-box, .info-open, .plus-chip")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });
  it("shows whole headlines and “+N” on a phone; the sheet has all, a headline the whole text", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    await mount(w());
    expect(card().dataset.controlStyle).toBe("direct");
    expect(cells().map(main)).toEqual(["Schlagzeile 1", "Schlagzeile 2"]);
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(sheet()?.getAttribute("aria-label") ?? sheet()?.querySelector("h2")?.textContent).toBe("Nachrichten");
    expect(sheet()?.textContent).toContain("5 Schlagzeilen");
    expect(cells(sheet()!)).toHaveLength(5);
    await click(cells(sheet()!)[0]);
    const detail = [...document.querySelectorAll<HTMLElement>(".widget-sheet")].at(-1)!;
    expect(detail.querySelector("h2")?.textContent).toBe("Schlagzeile 1");
    expect(detail.textContent).toContain("Der ganze Text der ersten Meldung, nicht gekürzt.");
    // Reading the details counts as read; the article opens in the device's own browser.
    expect(JSON.parse(localStorage.getItem("emberdeck-news-read-w-news") ?? "[]")).toContain("n0");
    await click(getByRole("button", "Im Browser öffnen", detail));
    expect(open).toHaveBeenCalledWith("https://example.com/0", "_blank", "noopener,noreferrer");
  });
  it("keeps a failed feed visible: a short line on the card, the whole text in every sheet", async () => {
    const two = widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }, { id: "f2", url: "https://example.com/two", title: "Demo-Zwei" }] });
    await mount(two, { answers: { "feeds.read": { ...news, feeds: [...news.feeds, { id: "f2", ok: false, error: "Zeitüberschreitung", fetchedAt: now }] } } });
    const line = card().querySelector<HTMLElement>(".fit-status");
    expect(line?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
    expect(line?.hasAttribute("data-warn")).toBe(true);
    await click(getByRole("button", /weitere anzeigen$/));
    expect(sheet()?.querySelector(".direct-status-full")?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
    await click(cells(sheet()!)[0]);
    const detail = [...document.querySelectorAll<HTMLElement>(".widget-sheet")].at(-1)!;
    expect(detail.querySelector(".direct-status-full")?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
  });
  it("says why there are no headlines: which feed did not answer, or that all are read", async () => {
    const down = { ...news.feeds[0], ok: false, error: "Zeitüberschreitung" };
    await mount(w(), { height: 200, answers: { "feeds.read": { feeds: [down], items: [] } } });
    expect(card().textContent).toContain("Feeds gerade nicht erreichbar.");
    expect(card().textContent).toContain("Demo-News: Zeitüberschreitung");
    // The note says it all: no second line of the list repeats it.
    expect(card().querySelector(".fit-status")).toBeNull();
    cleanup();
    await mount(widget("news", { ...w().config, newsUnreadOnly: true }), { height: 200, answers: { "feeds.read": { ...news, items: [] } } });
    expect(card().textContent).toContain("Alles gelesen.");
    expect(card().querySelector(".device-empty button")).toBeNull();
  });
  it("asks the feeds again with a tap on a card without headlines", async () => {
    await mount(w(), { height: 200, answers: { "feeds.read": { feeds: [{ ...news.feeds[0], ok: false, error: "Zeitüberschreitung" }], items: [] } } });
    const asked = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "feeds.read").length;
    const before = asked();
    await click(getByRole("button", "Feeds gerade nicht erreichbar. Aktualisieren"));
    expect(asked()).toBe(before + 1);
  });
  it("leads out of a category without headlines, whose card has no title line to change it", async () => {
    const both = widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed", category: "Technik" }, { id: "f2", url: "https://example.com/two", category: "Sport" }] });
    await mount(both, { width: 360, height: 300, answers: { "feeds.read": { ...news, feeds: [...news.feeds, { id: "f2", ok: true, fetchedAt: now }] } } });
    await click(getByRole("tab", "Sport", card()));
    expect(cells()).toHaveLength(0);
    // The way back stands on the empty card itself; the categories, which its padding does not fit, are gone.
    expect(queryByRole("tab", "Sport")).toBeNull();
    await click(getByRole("button", "Keine Schlagzeilen. Alle zeigen"));
    expect(cells().length).toBeGreaterThan(0);
  });
  it("shows no status line while every feed answers", async () => {
    await mount(w());
    expect(cells()).toHaveLength(2);
    expect(card().querySelector(".fit-status")).toBeNull();
  });
  it("is the same list on a tablet card with room; the PC's look only where it is asked for", async () => {
    await mount(w(), { form: "tablet", width: 420, height: 400 });
    expect(card().dataset.controlStyle).toBe("direct");
    expect(cells().map(main)).toEqual(news.items.map((item) => item.title));
    expect(card().querySelector(".plus-chip")).toBeNull();
    cleanup();
    await mount(w(), { form: "tablet", width: 420, height: 400, controlMode: "buttons" });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".fit-list")).toBeNull();
    expect(document.querySelectorAll(".news-item").length).toBe(5);
    expect(document.querySelector<HTMLElement>(".news-list")!.style.getPropertyValue("--across")).toBe("");
  });
  it("ends below a whole headline on the PC, as a list and as tiles, and says a long title in full", async () => {
    await mount(w(), { role: "panel", width: 420, height: 400 });
    expect(document.querySelector<HTMLElement>(".news-list")!.style.getPropertyValue("--across")).toBe("1");
    expect([...document.querySelectorAll(".news-item strong")].map((title) => title.getAttribute("title"))).toEqual(news.items.map((item) => item.title));
    cleanup();
    await mount({ ...w(), config: { ...w().config, newsLayout: "cards" } }, { role: "panel", width: 420, height: 400 });
    expect(document.querySelectorAll(".news-cards .news-item")).toHaveLength(5);
  });
});

describe("prices", () => {
  const w = () => widget("markets", { marketSymbols: [{ id: "s1", kind: "crypto", symbol: "bitcoin", name: "Bitcoin" }, { id: "s2", kind: "crypto", symbol: "ether", name: "Ether" }] });
  it.each([165, 490])("marks stale quotes even without room for a footer (%i px)", async (width) => {
    await mount(w(), { role: "panel", width, height: 85, answers: { "markets.quotes": { ...quotes, stale: now } } });
    expect(card().querySelector(".market-warning")?.textContent).toContain("Anbieter nicht erreichbar");
    expect(card().querySelector(".market-change")).toBeNull();
  });
  it("uses the height of a narrow panel for both watched symbols", async () => {
    await mount(w(), { role: "panel", width: 215, height: 260 });
    expect(card().querySelectorAll(".market-row")).toHaveLength(2);
  });
  it.each([147, 151])("keeps both prices on short cards with different theme insets (%i px)", async (height) => {
    await mount(w(), { role: "panel", width: 365, height });
    expect(card().querySelectorAll(".market-cell")).toHaveLength(2);
  });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel", width: 400, height: 300 });
    expect(document.querySelectorAll(".market-row").length).toBe(2);
    expect(document.querySelector(".fit-box")).toBeNull();
    // A list that ends below a whole row; its last line says all of itself where it is shortened.
    expect(document.querySelector<HTMLElement>(".market-list")!.style.getPropertyValue("--across")).toBe("1");
    const footer = card().querySelector(".market-footer")!;
    expect(footer.textContent).toContain("Demo-Kurse");
    expect(footer.getAttribute("title")).toBe(footer.textContent);
  });
  it("shows every symbol on a phone and the details with a tap", async () => {
    await mount(w(), { height: 200 });
    expect(cells().map(main)).toEqual(["Bitcoin", "Ether"]);
    expect(cells()[0].getAttribute("aria-label")).toMatch(/^Bitcoin: .*42.000.*, \+2,50\u202f%\. BTC$/);
    await click(cells()[0]);
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Bitcoin");
    expect(sheet()?.textContent).toContain("Demo-Kurse");
    expect(sheet()?.querySelector(".market-spark")).not.toBeNull();
  });
  it("never looks current: old values of an unreachable provider and a closed exchange stay visible", async () => {
    const stale = { ...quotes, stale: now - 600_000, errors: ["Demo-Fehler"],
      quotes: [...quotes.quotes, { kind: "stock", symbol: "DEMO", name: "Demo AG", price: 10, currency: "EUR", changePercent: 0, marketOpen: false, updated: now }] };
    await mount(widget("markets", { marketSymbols: [{ id: "s1", kind: "crypto", symbol: "bitcoin", name: "Bitcoin" }, { id: "s3", kind: "stock", symbol: "DEMO", name: "Demo AG" }] }),
      { height: 200, answers: { "markets.quotes": stale } });
    const line = card().querySelector<HTMLElement>(".fit-status")!;
    expect(line.textContent).toMatch(/^Anbieter nicht erreichbar, Werte von .+ · Börse geschlossen · Demo-Fehler$/);
    expect(line.hasAttribute("data-warn")).toBe(true);
    await click(cells()[0]);
    expect([...sheet()!.querySelectorAll(".direct-status-full li")].map((li) => li.textContent)).toEqual([line.textContent!.split(" · ")[0], "Börse geschlossen", "Demo-Fehler"]);
  });
  it.each([200, 56])("marks a symbol without a price, so its error stays on every card (%i px high)", async (height) => {
    const broken = { ...quotes, quotes: [{ kind: "crypto", symbol: "bitcoin", error: "Demo-Fehler" }, quotes.quotes[1]] };
    await mount(w(), { height, answers: { "markets.quotes": broken } });
    expect(cells()[0].querySelector(".price-none")?.textContent).toBe("Demo-Fehler");
    expect(cells()[0].querySelector(".price-none svg")).not.toBeNull();
    expect(cells()[0].getAttribute("aria-label")).toMatch(/^Bitcoin: Demo-Fehler/);
    expect(cells()[1].querySelector(".price-none")).toBeNull();
    expect(cells()[1].querySelector(".price-value")?.textContent).toContain("2.000");
  });
  it("says when the last refresh failed, and that a closed exchange alone is no warning", () => {
    const result = { ...quotes, quotes: [{ ...quotes.quotes[0], kind: "stock", marketOpen: false }] } as Parameters<typeof marketsStatus>[0];
    const since = [expect.stringMatching(/^Stand \d\d:\d\d$/), expect.stringMatching(/^\d\d:\d\d$/)];
    expect(marketsStatus(result, true)).toEqual({ lines: ["Aktualisierung fehlgeschlagen", "Börse geschlossen"], warn: true, short: since });
    expect(marketsStatus(result, false)).toEqual({ lines: ["Börse geschlossen"], warn: false, short: ["Börse zu"] });
    expect(marketsStatus(quotes as Parameters<typeof marketsStatus>[0], false)).toEqual({ lines: [], warn: false, short: [] });
    // A low card has no room for a mere note, but for an outage.
    expect(marketsStatus(result, false, [], true).lines).toEqual([]);
    expect(marketsStatus(result, true, [], true).lines).toEqual(["Aktualisierung fehlgeschlagen"]);
    // A card too narrow for the reasons still says that they are old, and that some are missing: a very narrow one how many.
    expect(marketsStatus({ ...result, errors: ["Demo-Fehler"] }, true).short).toEqual([expect.stringMatching(/^Stand \d\d:\d\d · Kurse unvollständig$/), ...since]);
    expect(marketsStatus({ ...result, errors: ["Demo-Fehler"] }, false).short).toEqual(["Kurse unvollständig"]);
    const without = (count: number) => ({ ...result, errors: ["Demo-Fehler"], quotes: [...result.quotes, ...Array.from({ length: count }, () => ({ kind: "crypto" as const, symbol: "nichts", error: "Demo-Fehler" }))] });
    expect(marketsStatus(without(1), false).short).toEqual(["Kurse unvollständig", "1 fehlt"]);
    expect(marketsStatus(without(3), false).short).toEqual(["Kurse unvollständig", "3 fehlen"]);
    // Time and source only where there is nothing else to say.
    const footer = ["Stand 12:00", "Demo-Kurse"];
    expect(marketsStatus(quotes as Parameters<typeof marketsStatus>[0], false, footer)).toEqual({ lines: footer, warn: false, short: ["Stand 12:00", "12:00"] });
    // An English time without "PM" at last.
    expect(marketsStatus(quotes as Parameters<typeof marketsStatus>[0], false, ["As of 04:36 PM", "Demo-Kurse"]).short).toEqual(["As of 04:36 PM", "04:36 PM", "04:36"]);
    expect(marketsStatus(result, false, footer).lines).toEqual(["Börse geschlossen"]);
  });
});

describe("Steam friends on panels", () => {
  const friends = { ready: true, friends: [{ id: "1", name: "Nova", game: "Skyline", state: "online", visible: true }] };
  it("uses a short narrow card for an actual friend's name, game and profile action", async () => {
    await mount(widget("friends"), { role: "panel", width: 204, height: 110, answers: { "steam.friends": friends } });
    const row = card().querySelector<HTMLButtonElement>("button.friend-row")!;
    expect(row.textContent).toContain("Nova");
    expect(row.textContent).toContain("Skyline");
    await click(row);
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("steam.open", { action: "profile", id: "1" });
  });
  it.each([147, 151])("keeps all actions when only the theme inset changes (%i px)", async (height) => {
    await mount(widget("friends"), { role: "panel", width: 365, height, answers: { "steam.friends": friends } });
    expect(card().querySelectorAll(".friend-row button")).toHaveLength(3);
  });
});

describe("GitHub", () => {
  const w = () => widget("github", { githubRepos: ["example/one", "example/two", "example/three"] });
  it.each(["remote", "panel"] as const)("respects the selected metric on a short %s card", async (role) => {
    const data = { ...repos, repos: [{ ...repos.repos[0], openIssues: 7, actions: { conclusion: "success" } }] };
    await mount(widget("github", { ...w().config, githubShow: ["issues"] }), { role, answers: { "github.repos": data } });
    const entry = getByRole("button", "example/one: Offene Issues 7");
    expect(entry.textContent).toContain("7");
    expect(entry.textContent).not.toContain("12");
    expect(entry.querySelector(".gh-ok")).toBeNull();
  });
  it("keeps unavailable repositories distinct from zero-star repositories on tiny cards", async () => {
    const data = { ...repos, repos: [{ repo: "example/one", ok: false, error: "Nicht gefunden" }] };
    await mount(w(), { role: "panel", answers: { "github.repos": data } });
    const entry = getByRole("button", "example/one: Nicht gefunden");
    expect(entry.textContent).toContain("Nicht gefunden");
    expect(entry.querySelector("strong")).toBeNull();
  });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel", width: 400, height: 300 });
    expect(document.querySelectorAll(".gh-repo").length).toBe(3);
    expect(document.querySelector(".fit-box")).toBeNull();
  });
});

describe("usage limits", () => {
  it("are unchanged on the PC's panel", async () => {
    await mount(widget("limits", { limitsAgent: "codex" }), { role: "panel", snapshot: agentSnapshot });
    expect(document.querySelector(".info-open")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });
  it("open their reset times and forecast with a tap on a phone", async () => {
    await mount(widget("limits", { limitsAgent: "codex" }), { snapshot: agentSnapshot, width: 140, height: 90 });
    await click(getByRole("button", "Codex Nutzungslimits – Details"));
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Codex Nutzungslimits");
    expect(allByRole("group", sheet()!).map((g) => g.getAttribute("aria-label"))).toEqual(["5 Stunden: 40 Prozent genutzt", "Woche: 10 Prozent genutzt"]);
  });
});

describe("an agent's status", () => {
  it("opens its counts and limits with a tap on a phone; approvals are not touched", async () => {
    await mount(widget("agents", { agent: "codex" }), { snapshot: agentSnapshot });
    await click(getByRole("button", "Codex – Details"));
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Codex");
    expect(sheet()?.querySelector(".info-detail-facts")?.textContent).toBe("Sitzungen2Aktiv1Warten auf dich0");
    expect(allByRole("group", sheet()!)).toHaveLength(2);
  });
  it("keeps the plain status card on a tablet with room", async () => {
    await mount(widget("agents", { agent: "codex" }), { form: "tablet", width: 400, height: 300, snapshot: agentSnapshot });
    expect(queryByRole("button", "Codex – Details")).toBeNull();
  });
  it("is unchanged on the PC's panel", async () => {
    await mount(widget("agents", { agent: "codex" }), { role: "panel", snapshot: agentSnapshot });
    expect(document.querySelector(".development-card")).not.toBeNull();
    expect(document.querySelector(".info-open")).toBeNull();
  });
});

describe("an agent's card with the right “KI-Freigaben” (the approvals card)", () => {
  const request = { id: "hR0000000000000001", agent: "Codex", project: "demo", kind: "command", tool: null, detail: "npm test", reason: "Tests ausführen",
    where: null, files: [], moreFiles: 0, complete: true, external: false, confirm: false, choices: ["accept", "decline"], at: null };
  const approvals = (open: unknown[], extra: Parameters<typeof mount>[1] = {}) =>
    mount(widget("agents", { agent: "codex" }), { tier: "control", approvals: true, snapshot: agentSnapshot, answers: { "agents.requests": open }, ...extra });

  it("opens the counts and limits with a tap on the card while nothing waits", async () => {
    await approvals([]);
    expect(document.querySelector(".device-approvals")?.textContent).toContain("Keine offenen Freigaben");
    const open = getByRole("button", "Codex – Details");
    expect(open.parentElement?.classList.contains("device-approvals")).toBe(true);
    await click(open);
    expect(sheet()?.querySelector(".info-detail-facts")?.textContent).toBe("Sitzungen2Aktiv1Warten auf dich0");
    expect(allByRole("group", sheet()!)).toHaveLength(2);
  });
  it("puts the details on the head while a request waits; the request keeps its own buttons and answers", async () => {
    await approvals([request]);
    const open = getByRole("button", "Codex – Details");
    // Only the head line opens the details: the request with "Ablehnen" / "Zulassen" lies outside the button's place.
    expect(open.parentElement?.classList.contains("device-approvals-head")).toBe(true);
    expect([...document.querySelectorAll(".device-approval button")].map((b) => b.textContent)).toEqual(["Ablehnen", "Zulassen"]);
    await click(open);
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Codex");
    await click(getByRole("button", "Schließen", sheet()!));
    await click(getByRole("button", "Ablehnen"));
    expect(fakeDeck.actions.run.mock.calls.filter(([m]) => m === "agents.decide").map(([, args]) => args)).toEqual([{ widget: "w-agents", request: request.id, choice: "decline" }]);
  });
  it("keeps the approvals card as it is on a tablet with room", async () => {
    await approvals([request], { form: "tablet", width: 400, height: 400 });
    expect(queryByRole("button", "Codex – Details")).toBeNull();
    expect([...document.querySelectorAll(".device-approval button")].map((b) => b.textContent)).toEqual(["Ablehnen", "Zulassen"]);
  });
  it("shows the plain status card with its details without the right", async () => {
    await mount(widget("agents", { agent: "codex" }), { tier: "control", approvals: false, snapshot: agentSnapshot });
    expect(document.querySelector(".device-approvals")).toBeNull();
    expect(getByRole("button", "Codex – Details").parentElement?.classList.contains("remote-agent")).toBe(true);
  });
});

describe("the clock", () => {
  it("is unchanged on the PC's panel", async () => {
    await mount(widget("clock"), { role: "panel" });
    expect(document.querySelector(".clock-content")).not.toBeNull();
    expect(document.querySelector(".info-open, span[hidden]")).toBeNull();
  });
  it("shows seconds, date and calendar week with a tap on a phone", async () => {
    await mount(widget("clock", { timeZone: "Europe/Berlin" }));
    await click(getByRole("button", "Uhr Berlin – Details"));
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Berlin");
    expect(sheet()?.textContent).toContain("Kalenderwoche");
    expect(sheet()?.textContent).toContain("Europe/Berlin");
  });
  it("keeps the plain face on a tablet with room", async () => {
    await mount(widget("clock"), { form: "tablet", width: 400, height: 300 });
    expect(queryByRole("button", "Uhr – Details")).toBeNull();
  });
});

describe("games", () => {
  it("are unchanged on the PC's panel", async () => {
    await mount(widget("game"), { role: "panel", width: 400, height: 300 });
    expect(document.querySelectorAll(".game-tile").length).toBe(3);
    expect(document.querySelector(".fit-box")).toBeNull();
  });
});

describe("the picture frame", () => {
  const w = () => widget("photos", { photoSource: { id: "p1", name: "Demo", kind: "folder" }, photoOrder: "name" });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel" });
    expect(document.querySelector(".photo-frame.show")).not.toBeNull();
    expect(document.querySelector(".info-open")).toBeNull();
  });
  it("shows the picture large with a tap on a phone; the arrows stay", async () => {
    await mount(w(), { width: 100, height: 50 });
    const name = document.querySelector<HTMLImageElement>(".photo-layer.entering")!.alt;
    await click(getByRole("button", `Bild „${name}“ groß zeigen`));
    expect(sheet()?.querySelector("h2")?.textContent).toBe(name);
    expect(sheet()?.querySelector("img")?.getAttribute("alt")).toBe(name);
    // The arrows' place over the picture's button and their look: photoCard.test.tsx.
    expect(getByRole("button", "Nächstes Bild")).toBeTruthy();
  });
});
