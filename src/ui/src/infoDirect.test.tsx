// Direct controls of the reading widgets (lane L9i2): on a phone (and a tablet card too small for the normal look) news,
// prices, GitHub and the game library show whole rows with "+N" (a sheet with all of them) and a tap shows the details;
// the agents' status, the limits, the clock, the game being played and the picture frame open their details with a tap.
// A tablet card with room keeps the normal look, and the PC's panel is unchanged. Invented data only.
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import { calendarWeek, marketsStatus, rowsThatFit } from "./widgets/infoDirect";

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
async function mount(w: Widget, { role = "remote", form = "phone", width = 320, height = 116, snapshot = emptySnapshot, tier = "launch", answers = {}, approvals = false }:
  { role?: HostRole; form?: DeviceLayout["form"]; width?: number; height?: number; snapshot?: Snapshot; tier?: string; answers?: Record<string, unknown>; approvals?: boolean } = {}) {
  asRole(role);
  const profile = defaultProfile();
  if (role !== "panel") profile.deviceLayouts = [newDeviceLayout(form, "Gerät")];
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
const rows = (scope: ParentNode = card()) => [...scope.querySelectorAll<HTMLElement>(".direct-row")];

beforeEach(() => { localStorage.clear(); clearRefused(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the rules of the rows", () => {
  it("fits whole rows, at least one, and counts the rest for “+N”", () => {
    expect(rowsThatFit(0, 52, 4, 5)).toEqual({ shown: 5, hidden: 0 });
    expect(rowsThatFit(116, 52, 4, 5)).toEqual({ shown: 2, hidden: 3 });
    expect(rowsThatFit(40, 52, 4, 5)).toEqual({ shown: 1, hidden: 4 });
    expect(rowsThatFit(400, 52, 4, 3)).toEqual({ shown: 3, hidden: 0 });
  });
  it("counts rows as at the body's own size, so a smaller level never shows more of them (phone fit bench: stuck at zoom .7)", () => {
    // At zoom .7 the list has 1/.7 times the CSS px; counted so, the rows no longer fit the larger level, which then
    // stays at the smallest one. 200 CSS px at .7 are 140 screen px: two rows, as at the body's own size (not three).
    expect(rowsThatFit(200, 52, 4, 5, 0.7)).toEqual(rowsThatFit(140, 52, 4, 5));
    expect(rowsThatFit(200, 52, 4, 5, 0.7)).toEqual({ shown: 2, hidden: 3 });
    expect(rowsThatFit(30, 52, 4, 5, 0.7)).toEqual({ shown: 1, hidden: 4 });
  });
  it("names the ISO calendar week", () => {
    expect(calendarWeek(new Date("2026-12-16T12:00:00Z"), "UTC")).toBe(51);
    expect(calendarWeek(new Date("2027-01-01T12:00:00Z"), "UTC")).toBe(53);
    expect(calendarWeek(new Date("2021-01-04T12:00:00Z"), "UTC")).toBe(1);
  });
});

describe("news", () => {
  const w = () => widget("news", { newsFeeds: [{ id: "f1", url: "https://example.com/feed" }] });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel" });
    expect(document.querySelectorAll(".news-item").length).toBe(5);
    expect(document.querySelector(".direct-rows, .info-open, .plus-chip")).toBeNull();
    expect(card().dataset.controlStyle).toBeUndefined();
  });
  it("shows whole rows and “+N” on a phone; the sheet has all, a row the whole text", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    await mount(w());
    expect(card().dataset.controlStyle).toBe("direct");
    expect(rows().map((r) => r.textContent?.startsWith("Schlagzeile"))).toEqual([true, true]);
    await click(getByRole("button", "3 weitere anzeigen"));
    expect(sheet()?.getAttribute("aria-label") ?? sheet()?.querySelector("h2")?.textContent).toBe("Nachrichten");
    expect(rows(sheet()!)).toHaveLength(5);
    await click(rows(sheet()!)[0]);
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
    const line = card().querySelector<HTMLElement>(".direct-status");
    expect(line?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
    expect(line?.hasAttribute("data-warn")).toBe(true);
    await click(getByRole("button", /weitere anzeigen$/));
    expect(sheet()?.querySelector(".direct-status-full")?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
    await click(rows(sheet()!)[0]);
    const detail = [...document.querySelectorAll<HTMLElement>(".widget-sheet")].at(-1)!;
    expect(detail.querySelector(".direct-status-full")?.textContent).toBe("Demo-Zwei: Zeitüberschreitung");
  });
  it("shows no status line while every feed answers", async () => {
    await mount(w());
    expect(card().querySelector(".direct-status")).toBeNull();
  });
  it("keeps the normal list on a tablet card with room", async () => {
    await mount(w(), { form: "tablet", width: 420, height: 400 });
    expect(card().dataset.controlStyle).toBe("normal");
    expect(document.querySelector(".direct-rows")).toBeNull();
    expect(document.querySelectorAll(".news-item").length).toBe(5);
  });
});

describe("prices", () => {
  const w = () => widget("markets", { marketSymbols: [{ id: "s1", kind: "crypto", symbol: "bitcoin", name: "Bitcoin" }, { id: "s2", kind: "crypto", symbol: "ether", name: "Ether" }] });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel", width: 400, height: 300 });
    expect(document.querySelectorAll(".market-row").length).toBe(2);
    expect(document.querySelector(".direct-rows")).toBeNull();
  });
  it("shows a row per symbol on a phone and the details with a tap", async () => {
    await mount(w(), { height: 200 });
    expect(rows()).toHaveLength(2);
    expect(rows()[0].getAttribute("aria-label")).toMatch(/^Bitcoin: .*42.000.*, \+2,50 %$/);
    await click(rows()[0]);
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Bitcoin");
    expect(sheet()?.textContent).toContain("Demo-Kurse");
    expect(sheet()?.querySelector(".market-spark")).not.toBeNull();
  });
  it("never looks current: old values of an unreachable provider and a closed exchange stay visible", async () => {
    const stale = { ...quotes, stale: now - 600_000, errors: ["Demo-Fehler"],
      quotes: [...quotes.quotes, { kind: "stock", symbol: "DEMO", name: "Demo AG", price: 10, currency: "EUR", changePercent: 0, marketOpen: false, updated: now }] };
    await mount(widget("markets", { marketSymbols: [{ id: "s1", kind: "crypto", symbol: "bitcoin", name: "Bitcoin" }, { id: "s3", kind: "stock", symbol: "DEMO", name: "Demo AG" }] }),
      { height: 200, answers: { "markets.quotes": stale } });
    const line = card().querySelector<HTMLElement>(".direct-status")!;
    expect(line.textContent).toMatch(/^Anbieter nicht erreichbar, Werte von .+ · Börse geschlossen · Demo-Fehler$/);
    expect(line.hasAttribute("data-warn")).toBe(true);
    await click(rows()[0]);
    expect([...sheet()!.querySelectorAll(".direct-status-full li")].map((li) => li.textContent)).toEqual([line.textContent!.split(" · ")[0], "Börse geschlossen", "Demo-Fehler"]);
  });
  it("marks a symbol without a price, so its error stays on a low row", async () => {
    const broken = { ...quotes, quotes: [{ kind: "crypto", symbol: "bitcoin", error: "Demo-Fehler" }, quotes.quotes[1]] };
    await mount(w(), { height: 200, answers: { "markets.quotes": broken } });
    expect(rows()[0].hasAttribute("data-warn")).toBe(true);
    expect(rows()[0].querySelector("small")?.textContent).toBe("Demo-Fehler");
    expect(rows()[1].hasAttribute("data-warn")).toBe(false);
  });
  it("says when the last refresh failed, and that a closed exchange alone is no warning", () => {
    const result = { ...quotes, quotes: [{ ...quotes.quotes[0], kind: "stock", marketOpen: false }] } as Parameters<typeof marketsStatus>[0];
    expect(marketsStatus(result, true)).toEqual({ lines: ["Aktualisierung fehlgeschlagen", "Börse geschlossen"], warn: true });
    expect(marketsStatus(result, false)).toEqual({ lines: ["Börse geschlossen"], warn: false });
    expect(marketsStatus(quotes as Parameters<typeof marketsStatus>[0], false)).toEqual({ lines: [], warn: false });
  });
});

describe("GitHub", () => {
  const w = () => widget("github", { githubRepos: ["example/one", "example/two", "example/three"] });
  it("is unchanged on the PC's panel", async () => {
    await mount(w(), { role: "panel", width: 400, height: 300 });
    expect(document.querySelectorAll(".gh-repo").length).toBe(3);
    expect(document.querySelector(".direct-rows")).toBeNull();
  });
  it("shows whole rows with “+N” on a phone; a row opens the repository's detail view", async () => {
    await mount(w());
    expect(rows()).toHaveLength(2);
    await click(getByRole("button", "1 weitere anzeigen"));
    expect(rows(sheet()!)).toHaveLength(3);
    await click(getByRole("button", "example/three: 1 Sterne, Details öffnen", sheet()!));
    expect(getByRole("dialog", "three")).toBeTruthy();
  });
  it("keeps the rate limit and a last known state visible", async () => {
    const limited = { ...repos, rate: { authenticated: false, remaining: 1, reset: Math.floor(now / 1000) + 600 },
      repos: [{ ...repos.repos[0], stale: true }, repos.repos[1]] };
    await mount(w(), { answers: { "github.repos": limited } });
    const line = card().querySelector<HTMLElement>(".direct-status")!;
    expect(line.textContent).toMatch(/^GitHub-Limit erreicht, neue Werte ab .+ · Zuletzt bekannter Stand$/);
    expect(rows()[0].getAttribute("aria-label")).toBe("example/one: 12 Sterne, Details öffnen · Zuletzt bekannter Stand");
    expect(rows()[0].querySelector("small")?.textContent).toBe("example/one · Zuletzt bekannter Stand");
  });
  it("marks a repository that did not answer, so its error stays on a low row", async () => {
    const failing = { ...repos, repos: [{ repo: "example/one", ok: false, error: "Nicht gefunden" }, repos.repos[1]] };
    await mount(w(), { answers: { "github.repos": failing } });
    expect(rows()[0].hasAttribute("data-warn")).toBe(true);
    expect(rows()[0].querySelector("small")?.textContent).toBe("Nicht gefunden");
    expect(rows()[1].hasAttribute("data-warn")).toBe(false);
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
    expect(document.querySelector(".direct-rows")).toBeNull();
  });
  it("show the library as rows with “+N” on a phone; a row starts the game where the device may", async () => {
    await mount(widget("game"));
    // (The library's own order: alphabetical without recent games.)
    expect(rows().map((r) => r.getAttribute("aria-label"))).toEqual(["Demo Quest starten", "Demo Racer starten"]);
    await click(getByRole("button", "1 weitere anzeigen"));
    expect(rows(sheet()!)).toHaveLength(3);
  });
  it("only show the library without the tier “Programme starten”", async () => {
    await mount(widget("game"), { width: 200, height: 400, tier: "control" });
    expect(rows().map((r) => r.tagName)).toEqual(["DIV", "DIV", "DIV"]);
  });
  it("open the game being played with a tap on a phone", async () => {
    const snapshot = { ...emptySnapshot, game: { title: "Demo Racer", source: "Steam" } } as unknown as Snapshot;
    await mount(widget("game"), { snapshot });
    await click(getByRole("button", "Demo Racer – Details"));
    expect(sheet()?.querySelector("h2")?.textContent).toBe("Demo Racer");
    expect(sheet()?.textContent).toContain("Steam");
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
    expect(getByRole("button", "Nächstes Bild")).toBeTruthy();
  });
  it("keeps the one row and its “+N” inside a list lower than a row (phone fit bench: markets 127 × 66 px)", () => {
    // rowsThatFit always shows one row; in a list lower than 52 px the row (and the chip at its end) reached past the
    // card. The row now takes the list's height at most (still 44 px for the finger, .direct-row min-height).
    const css = readFileSync(join(__dirname, "widgets", "infoDirect.css"), "utf8");
    expect(css).toMatch(/\.direct-rows > li\s*\{[^}]*max-height:\s*100%/);
    expect(css).toMatch(/\.direct-row\s*\{[^}]*min-height:\s*44px/);
  });
  it("lets the second line, then the value at the row's end yield in small cards; outages stay (phone fit bench FF3)", () => {
    // Prices, GitHub and news in small phone cards: a row lower than its two lines (a flat card, the largest text) keeps
    // one line – an outage's text rather than the name; a narrow card leaves the value at the row's end out (its row's
    // name and sheet still say it), in the row with "+N" first; the status line under the rows takes less height.
    const css = readFileSync(join(__dirname, "widgets", "infoDirect.css"), "utf8").replace(/\s+/g, " ");
    expect(css).toMatch(/\.direct-rows > li \{[^}]*container-type: size/);
    expect(css).toMatch(/@container \(max-height: [\d.]+em\) \{ \.direct-row:not\(\[data-warn\]\) \.direct-row-text small, \.direct-row\[data-warn\] \.direct-row-text strong \{ display: none; \} \}/);
    expect(css).toMatch(/@container deck-widget \(max-width: [\d.]+em\) \{ li:has\(> \.plus-chip\) \.direct-row-side \{ display: none; \} \}/);
    expect(css).toMatch(/@container deck-widget \(max-width: [\d.]+em\) \{ \.direct-row-side \{ display: none; \} \}/);
    expect(css).toMatch(/\.direct-status \{[^}]*margin: -6px 0 0;[^}]*line-height: 1\.15/);
    expect(css).toMatch(/@container deck-widget \(max-height: 90px\) \{ \.info-direct \{ margin: -8px 0; height: calc\(100% \+ 16px\); \} \}/);
    // After the side's own rule (same weight: the later one wins).
    expect(css.indexOf("{ .direct-row-side { display: none; } }")).toBeGreaterThan(css.indexOf(".direct-row-side {"));
    // Never hidden: the status line itself.
    expect(css).not.toMatch(/\.direct-status[^{]*\{[^}]*display: none/);
  });

  it("leaves the frame's arrows above the picture's button and visible on a device (the stylesheet)", () => {
    // The test page applies no stylesheet: the rule itself is checked.
    const css = readFileSync(join(__dirname, "widgets", "infoDirect.css"), "utf8");
    const layer = (pattern: RegExp) => Number(css.match(pattern)?.[1] ?? NaN);
    const picture = layer(/\.photo-open\s*\{[^}]*z-index:\s*(\d+)/);
    const arrows = layer(/\[data-control-style="direct"\] \.photo-nav\s*\{[^}]*z-index:\s*(\d+)/);
    expect(arrows).toBeGreaterThan(picture);
    expect(css).toMatch(/\[data-control-style="direct"\] \.photo-nav\s*\{[^}]*opacity:\s*\.85/);
  });
});
