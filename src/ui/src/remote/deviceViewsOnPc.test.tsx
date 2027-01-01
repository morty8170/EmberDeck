// The fixed pages of a phone or tablet ("Automatische Ansichten") and the PC. Their cards are no saved widgets
// (DeviceViews.tsx), so the PC keeps its own list of them (RemoteDashboard.Views.cs) and answers a command that names a card
// only when it stands there. The PC below refuses as the real one does, by that very list. With every right no card is
// closed (found on an iPhone that was allowed everything: Codex, Claude Code and the calendar said "nicht freigegeben");
// with one missing exactly its cards are, naming the switch; and what cannot work (one monitor only, no Home Assistant) says
// so itself. Standby is one page whose lines are its cards: there a line without its right is simply not there (standby/OneThing.tsx).
// The DeckContext hooks read a fake; invented data.
import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { demoSnapshot } from "../../showcase/demo-data";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { forgetHostTime } from "../hostClock";
import { cleanup, click, getByRole, queryByRole, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import { nowhere, type StandbyNav } from "../standby/standbyNav";
import type { Mode, Snapshot, Widget, WidgetKind } from "../types";
import { clearRefused, markRefused, WidgetGateContext } from "../widgetContext";
import { DeviceModePage, deviceViewCards } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

type View = Exclude<Mode, "standard">;
const views = Object.keys(deviceViewCards) as View[];
/** The pages that are cards below each other. Gaming is one picture: what it lacks without a right is checked in gaming/DeviceGaming.test.tsx. */
const stacks = views.filter((view) => view !== "gaming");
/** The PC's list, page by page: a JSON text in its source. */
const pcCards = JSON.parse(/ViewCardsJson = """([\s\S]*?)"""/.exec(readFileSync(join(__dirname, "../../../EmberDeck/Services/Remote/RemoteDashboard.Views.cs"), "utf8"))![1]) as Record<View, Pick<Widget, "id" | "kind" | "config">[]>;
/** The commands whose card the PC looks up on the device's dashboard, and the kind it must have (RemoteCommands: WidgetOf,
 * AgentOf, DashboardWidget). */
const ofCard: Record<string, WidgetKind> = { "agents.activity": "agents", "agents.requests": "agents", "agents.decide": "agents", "ha.events": "calendar", "display.list": "oled", "oled.toggle": "oled", "dnd.set": "dnd", "steam.friends": "friends", "capture.read": "capture", "notifications.list": "notifications", "timer.read": "notifications" };

/** Every right a device can have. */
const everything: Partial<LinkState> = { tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, files: true, scopes: [...scopeNames] };
function link(rights: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, secure: false, name: "Testgerät",
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null, ...everything, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
async function show(view: View, rights: Partial<LinkState> = {}, nav: StandbyNav = nowhere) {
  await render(<RemoteLinkContext.Provider value={link(rights)}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode={view} nav={nav} /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
  await settle();
}
const card = (kind: WidgetKind) => [...document.querySelectorAll<HTMLElement>(`.device-view-card[data-widget-kind="${kind}"] .mode-card-body`)];
/** The closed cards of the page shown: each kind with the switch it names. */
const closed = () => [...document.querySelectorAll<HTMLElement>(".device-view-card")].flatMap((el) => {
  const way = el.querySelector(".remote-placeholder-way")?.textContent;
  return way ? [[el.dataset.widgetKind, /^Am PC unter Handy & Tablet → „Testgerät“ → Einstellungen → Rechte → (.+) freigeben\.$/.exec(way)?.[1] ?? way]] : [];
});
/** What the cards asked the PC in their own name. */
const asked = () => [...new Set(fakeDeck.actions.run.mock.calls.filter(([method]) => ofCard[method]).map(([method, args]) => `${method} ${(args as { widget?: string }).widget}`))].sort();

const request = (agent: string, detail: string) => ({ id: `h-${agent}`, agent, project: "app", kind: "command", tool: null, detail, reason: null, where: null,
  files: [], moreFiles: 0, complete: true, external: false, confirm: false, choices: ["accept", "decline"], at: null });
const displays = (count: number, target: string | null) => ({ monitors: Array.from({ length: count }, (_, i) => ({ id: `h${i + 1}`, label: `Monitor ${i + 1}`, primary: i === 0, panel: i === 0 })),
  oledActive: false, oledTarget: target });
const home = (haStatus: string, calendars = 1): Partial<Snapshot> => ({ haStatus, haControls: Array.from({ length: calendars }, (_, i) => ({ id: `calendar.demo_${i}`, domain: "calendar", state: "off", name: "Familie" })) } as Partial<Snapshot>);

/** What the PC answers, per command (a function gets the card's id). */
let answers: Record<string, unknown>;
function pc(state: Partial<Snapshot> = {}) {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, ...demoSnapshot(false), ...home("Verbunden"), ...state } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const kind = ofCard[method], id = (args as { widget?: string } | undefined)?.widget ?? "";
    // "Für dieses Gerät nicht freigegeben.": DeckContext closes the card that asked. (The device's own timers and when the agents
    // worked need no card: their data area alone decides.)
    if (kind && (id || !["timer.read", "agents.activity"].includes(method)) && !Object.values(pcCards).flat().some((known) => known.id === id && known.kind === kind)) { markRefused(id, "not-shared"); return undefined; }
    const answer = answers[method];
    return typeof answer === "function" ? answer(id) : answer;
  });
}

beforeEach(() => {
  clearRefused();
  answers = {
    "agents.requests": (id: string) => (id === "view-claude" ? [request("Claude Code", "dotnet test")] : [request("Codex", "npm test")]),
    "agents.decide": true, "ha.events": { events: [], failed: [] }, "display.list": displays(2, "h2"), "oled.toggle": true,
    "notifications.list": [], "timer.read": { now: Date.now(), timers: {}, running: [] },
  };
  pc();
  setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); setLanguage("de"); });

describe("the cards of the fixed pages on the PC", () => {
  it("are known there with the same id, kind and settings", () => {
    expect(Object.keys(pcCards).sort()).toEqual([...views].sort());
    for (const view of views) for (const { id, kind, config } of deviceViewCards[view]) expect(pcCards[view], `${view}: ${id}`).toContainEqual({ id, kind, config });
    // The PC keeps a card that stands on two pages once: the same id is the same card.
    const all = Object.values(pcCards).flat();
    for (const known of all) expect(known).toEqual(all.find(({ id }) => id === known.id));
    // And no other: only what the device draws belongs to its dashboard.
    const more = views.flatMap((view) => pcCards[view].filter((known) => !deviceViewCards[view].some(({ id }) => id === known.id)).map((known) => `${view}: ${known.id}`));
    expect(more).toEqual([]);
  });

  it("are all open on a device with every right", async () => {
    for (const view of views) {
      await show(view);
      expect([view, closed()]).toEqual([view, []]);
      if (view === "gaming") expect(document.querySelector(".gm-closed")).toBeNull();
      cleanup();
    }
    // Not an empty check: these cards asked in their own name, and the PC looked them up.
    // (One question about the hour for all that show it.)
    expect(asked()).toEqual(["agents.activity view-codex", "agents.requests view-claude", "agents.requests view-codex", "capture.read view-capture", "display.list view-oled", "ha.events view-calendar", "notifications.list view-notifications", "steam.friends view-friends", "timer.read view-notifications"]);
  });

  it("Development shows the open requests of each agent in its own card, or how it is doing", async () => {
    await show("development");
    expect(card("agents").map((el) => [el.textContent!.includes("npm test"), el.textContent!.includes("dotnet test")])).toEqual([[true, false], [false, true]]);
    cleanup();
    answers["agents.requests"] = [];
    await show("development");
    expect(card("agents").map((el) => /Arbeitet|Bereit/.test(el.textContent!))).toEqual([true, true]);
  });

  describe("Standby, one page", () => {
    const at = (days: number, hour: number, minute = 0) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, minute, 0, 0); return date; };
    const text = (selector: string) => document.querySelector(selector)?.textContent ?? null;
    const lines = async () => { const more = document.querySelector<HTMLElement>(".ot-more"); if (more) await click(more); return [...document.querySelectorAll(".ot-row")].map((row) => row.textContent); };
    const appointment = (start: Date, title = "Zahnarzt") => ({ events: [{ calendar: "Familie", title, start: start.toISOString(), end: new Date(start.getTime() + 3_600_000).toISOString(), allDay: false }], failed: [] });
    const notice = (title: string, more: object = {}) => ({ id: "h9", source: "Home Assistant", title, message: "Der ganze Text", priority: "normal", time: at(0, 12, 20).toISOString(), read: false, ...more });
    const agent = (waitingCount: number) => ({ status: "Bereit", sessions: [], sessionCount: 1, activeCount: 1, waitingCount });
    beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(at(0, 14, 48)); forgetHostTime(); answers["timer.read"] = { now: Date.now(), timers: {}, running: [] }; pc({ media: { available: false }, discord: { ready: false }, claude: agent(0), codex: agent(0) } as unknown as Partial<Snapshot>); });
    afterEach(() => { vi.useRealTimers(); forgetHostTime(); });

    it("counts down to an appointment and says when nothing is on", async () => {
      answers["ha.events"] = appointment(at(0, 15, 0));
      await show("standby");
      expect([text(".ot-big"), text(".ot-line")]).toEqual(["12Min", "Zahnarzt um 15:00, bis 16:00"]);
      cleanup();
      answers["ha.events"] = { events: [], failed: [] };
      await show("standby");
      expect([text(".ot-big"), text(".ot-line")]).toEqual(["14:48", "Heute nichts mehr"]);
    });

    it.each([
      ["Home Assistant has no calendar", home("Verbunden", 0)], ["Home Assistant cannot be reached", home("Verbinde …")], ["Home Assistant is not set up", home("Nicht eingerichtet", 0)],
    ])("never says that the day is free when %s", async (_, state) => {
      pc(state);
      answers["ha.events"] = { events: [], failed: [] };
      await show("standby");
      expect([text(".ot-line"), text(".ot-clock")]).toEqual(["", "14:48"]);
    });

    it("nor when a calendar did not answer or the area is not shared", async () => {
      answers["ha.events"] = { events: [], failed: ["Familie"] };
      await show("standby");
      expect(text(".ot-line")).toBe("");
      cleanup();
      answers["ha.events"] = { events: [], failed: [] };
      await show("standby", { scopes: scopeNames.filter((name) => name !== "calendar") });
      expect(text(".ot-line")).toBe("");
    });

    it("says that an agent waits, and nothing else about it; the way leads to its card, the button needs the right", async () => {
      const go = vi.fn(), nav = { ...nowhere, go };
      pc({ claude: { ...agent(1), sessions: [{ id: "x", title: "Geheimer Titel", cwd: "C:\\geheim", status: "waiting" }] } } as unknown as Partial<Snapshot>);
      await show("standby", {}, nav);
      expect(text(".ot-big")).toBe("Claude wartetFreigabe ansehen");
      await click(getByRole("button", "Freigabe ansehen"));
      expect(go).toHaveBeenCalledWith("development");
      expect(document.body.innerHTML).not.toMatch(/geheim/i);
      // Since when it waits comes from the PC's record and is not said here; after ten minutes the clock has the place again.
      cleanup();
      answers["agents.activity"] = { since: at(0, 12, 48).toISOString(), spans: [{ agent: "claude", state: "waiting", from: at(0, 14, 31).toISOString(), to: null }] };
      await show("standby", {}, nav);
      expect([text(".ot-big"), text(".ot-row[data-ask]")]).toEqual(["14:48", "Claude wartet auf dich"]);
      await click(getByRole("button", "Claude wartet auf dich"));
      expect(go).toHaveBeenCalledTimes(2);
      answers["agents.activity"] = { since: at(0, 12, 48).toISOString(), spans: [] };
      cleanup();
      await show("standby", { agentApprovals: false }, nav);
      expect(text(".ot-big")).toBe("Claude wartetAntworte am PC.");
      cleanup();
      await show("standby", { scopes: scopeNames.filter((name) => name !== "agents") }, nav);
      // The PC sends such a device no agents at all (RemoteFieldPolicy).
      expect(asked()).not.toContain("agents.requests view-claude");
    });

    it("names notifications without their text and the PC's running timers without a name, both with “Meldungen” only", async () => {
      answers["notifications.list"] = [notice("Waschmaschine fertig"), notice("Akku fast leer: Maus", { id: "h8", read: true })];
      answers["timer.read"] = { now: Date.now(), timers: {}, running: [{ end: Date.now() + 760_000, duration: 900 }] };
      await show("standby");
      expect(await lines()).toEqual(["Timer12:40", "Waschmaschine fertig12:20"]);
      expect(document.body.innerHTML).not.toContain("Der ganze Text");
      cleanup();
      fakeDeck.actions.run.mockClear();
      answers["timer.read"] = { now: Date.now(), timers: { "w-own": { duration: 300, end: Date.now() + 100_000, remaining: 300, dndSet: false } } };
      await show("standby", { scopes: scopeNames.filter((name) => name !== "notifications") });
      // Its own pages' timers it has anyway.
      expect([text(".ot-count"), asked()]).toEqual(["1:40", ["display.list view-oled", "ha.events view-calendar", "timer.read undefined"]]);
    });

    it("highlights a new notification for a moment and an urgent one of the home until it is read, both by the headline alone", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(at(0, 14, 48));
      const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); }), row = () => [text(".ot-row"), document.querySelector(".ot-row")?.getAttribute("data-fresh") ?? null];
      answers["notifications.list"] = [];
      await show("standby");
      answers["notifications.list"] = [notice("Waschmaschine fertig", { time: at(0, 14, 48).toISOString() })];
      await wait(15_100);
      expect(row()).toEqual(["Waschmaschine fertig", "new"]);
      await wait(7_100);
      expect(row()).toEqual(["Waschmaschine fertig14:48", null]);
      answers["notifications.list"] = [notice("Wasser im Keller", { id: "h10", priority: "high", time: at(0, 14, 48).toISOString() }), ...(answers["notifications.list"] as object[])];
      await wait(60_000);
      expect(row()).toEqual(["Wichtig Wasser im Keller14:48", "urgent"]);
      expect(document.body.innerHTML).not.toContain("Der ganze Text");
      answers["notifications.list"] = (answers["notifications.list"] as object[]).slice(1);
      await wait(15_100);
      expect(row()).toEqual(["Waschmaschine fertig14:48", null]);
    });

    it("counts on the PC's clock when its own is wrong", async () => {
      // The device is seven minutes behind; the PC says so with its answer.
      const now = Date.now() + 7 * 60_000;
      answers["timer.read"] = { now, timers: {}, running: [{ end: now + 120_000, duration: 300 }] };
      await show("standby");
      await settle();
      expect([text(".ot-time"), text(".ot-count")]).toEqual(["14:55", "2:00"]);
    });

    it("only shows the music with “Nur ansehen”, and says it in English, too", async () => {
      setLanguage("en");
      pc({ media: { available: true, playing: true, title: "Slow Ember", artist: "Demo Ensemble" }, discord: { ready: false }, claude: agent(0), codex: agent(1) } as unknown as Partial<Snapshot>);
      await show("standby", { tier: "view", agentApprovals: false });
      expect([text(".ot-big"), await lines(), queryByRole("button", "Pause")]).toEqual(["Codex is waitingAnswer on the PC.", ["Slow EmberDemo Ensemble"], null]);
      expect(getByRole("button", "Back to Home")).toBeTruthy();
    });

    it("switches OLED protection on the PC and offers it only where that works", async () => {
      await show("standby");
      await click(getByRole("button", "OLED-Schutz"));
      expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "oled.toggle")).toEqual([["oled.toggle", { widget: "view-oled" }]]);
      expect(fakeDeck.actions.worked).toHaveBeenCalledWith("OLED-Schutz am PC eingeschaltet.");
      for (const [list, rights] of [[displays(1, null), {}], [displays(2, "h2"), { pcControl: false }], [displays(2, "h2"), { tier: "view" }]] as [unknown, Partial<LinkState>][]) {
        cleanup();
        answers["display.list"] = list;
        await show("standby", rights);
        expect(queryByRole("button", /OLED/)).toBeNull();
      }
    });
  });

  it.each<[string, Partial<LinkState>, WidgetKind[], string]>([
    ...([
      ["system", [], ""], ["media", ["media", "mixer", "audiodevices", "volume"], "Medien"], ["weather", ["weather"], "Wetter"],
      ["games", [], ""], ["homeAssistant", ["calendar"], "Smart Home"], ["calendar", ["calendar"], "Kalender"], ["agents", ["agents"], "KI-Agenten"],
      ["discordVoice", ["discord"], "Discord-Sprachkanal"], ["notes", [], ""], ["photos", [], ""], ["notifications", ["notifications"], "Meldungen"], ["friends", [], ""], ["windows", [], ""],
    ] as [Scope, WidgetKind[], string][]).map(([scope, kinds, label]): [string, Partial<LinkState>, WidgetKind[], string] =>
      [`the data area ${scope}`, { scopes: scopeNames.filter((name) => name !== scope) }, kinds, label]),
    ["“PC-Steuerung”", { pcControl: false }, ["oled"], "PC-Steuerung"],
    ["“Bedienen”", { tier: "view" }, ["oled"], "Bedienen, PC-Steuerung"],
    ["“KI-Freigaben”", { agentApprovals: false }, [], ""],
    ["“Discord bedienen”", { discordControl: false }, [], ""],
    ["“Programme und Shortcuts starten”", { tier: "control" }, [], ""],
    ["“PC-Aktionen” and the scripts", { pcActions: false, haScripts: false }, [], ""],
  ])("without %s exactly its cards are closed and name that switch", async (_, rights, kinds, label) => {
    for (const view of stacks) {
      await show(view, rights);
      // Development says once that the agents are closed, and has no place for a focus timer the device may not start; Standby leaves out
      // what it may not show, and the Discord page the mixer: the call has its room.
      const cards = view === "standby" ? [] : deviceViewCards[view].filter(({ kind }) => kinds.includes(kind) && !(view === "discord" && kind === "mixer"));
      expect([view, closed()]).toEqual([view, (view === "development" ? cards.slice(0, 1) : cards).map(({ kind }) => [kind, label])]);
      cleanup();
    }
    // A closed card asks nothing; without "KI-Freigaben" the agents' cards show how the agents are doing only.
    const own = ["agents.requests", "agents.decide"], mayNot = rights.agentApprovals === false || rights.tier === "view";
    expect(fakeDeck.actions.run.mock.calls.filter(([method, args]) => (kinds.includes(ofCard[method]) && !(method === "timer.read" && !(args as { widget?: string }).widget)) || (mayNot && own.includes(method)))).toEqual([]);
  });
});
