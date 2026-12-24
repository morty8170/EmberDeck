// The fixed pages of a phone or tablet ("Automatische Ansichten") and the PC. Their cards are no saved widgets
// (DeviceViews.tsx), so the PC keeps its own list of them (RemoteDashboard.Views.cs) and answers a command that names a card
// only when it stands there. The PC below refuses as the real one does, by that very list. With every right no card is
// closed (found on an iPhone that was allowed everything: Codex, Claude Code and the calendar said "nicht freigegeben");
// with one missing exactly its cards are, naming the switch; and what cannot work (one monitor only, no Home Assistant) says
// so itself. The DeckContext hooks read a fake; invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { demoSnapshot } from "../../showcase/demo-data";
import { setLanguage } from "../i18n";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import type { Mode, Snapshot, Widget, WidgetKind } from "../types";
import { clearRefused, markRefused, WidgetGateContext } from "../widgetContext";
import { DeviceModePage, deviceViewCards } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { RemoteGate } from "./RemoteWidgets";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

type View = Exclude<Mode, "standard">;
const views = Object.keys(deviceViewCards) as View[];
/** The PC's list, page by page: a JSON text in its source. */
const pcCards = JSON.parse(/ViewCardsJson = """([\s\S]*?)"""/.exec(readFileSync(join(__dirname, "../../../EmberDeck/Services/Remote/RemoteDashboard.Views.cs"), "utf8"))![1]) as Record<View, Pick<Widget, "id" | "kind" | "config">[]>;
/** The commands whose card the PC looks up on the device's dashboard, and the kind it must have (RemoteCommands: WidgetOf,
 * AgentOf, DashboardWidget). */
const ofCard: Record<string, WidgetKind> = { "agents.requests": "agents", "agents.decide": "agents", "ha.events": "calendar", "display.list": "oled", "oled.toggle": "oled" };

/** Every right a device can have. */
const everything: Partial<LinkState> = { tier: "launch", haScripts: true, pcActions: true, pcControl: true, discordControl: true, agentApprovals: true, scopes: [...scopeNames] };
function link(rights: Partial<LinkState>): RemoteLink {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, secure: false, name: "Testgerät",
    lastConnected: null, everOpen: true, attemptsFailed: 0, identify: null, ...everything, ...rights } as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
async function show(view: View, rights: Partial<LinkState> = {}) {
  await render(<RemoteLinkContext.Provider value={link(rights)}><WidgetGateContext.Provider value={RemoteGate}><DeviceModePage mode={view} /></WidgetGateContext.Provider></RemoteLinkContext.Provider>);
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
const displays = (count: number, target: string | null) => ({ monitors: Array.from({ length: count }, (_, i) => ({ id: `h${i + 1}`, label: `Display ${i + 1}`, primary: i === 0, panel: i === 0 })),
  oledActive: false, oledTarget: target });
const home = (haStatus: string, calendars = 1): Partial<Snapshot> => ({ haStatus, haControls: Array.from({ length: calendars }, (_, i) => ({ id: `calendar.demo_${i}`, domain: "calendar", state: "off", name: "Familie" })) } as Partial<Snapshot>);

/** What the PC answers, per command (a function gets the card's id). */
let answers: Record<string, unknown>;
function pc(state: Partial<Snapshot> = {}) {
  fakeDeck.reset({ snapshot: { ...emptySnapshot, ...demoSnapshot(false), ...home("Verbunden"), ...state } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    const kind = ofCard[method], id = (args as { widget?: string } | undefined)?.widget ?? "";
    // "Für dieses Gerät nicht freigegeben.": DeckContext closes the card that asked.
    if (kind && !Object.values(pcCards).flat().some((known) => known.id === id && known.kind === kind)) { markRefused(id, "not-shared"); return undefined; }
    const answer = answers[method];
    return typeof answer === "function" ? answer(id) : answer;
  });
}

beforeEach(() => {
  clearRefused();
  answers = {
    "agents.requests": (id: string) => (id === "view-claude" ? [request("Claude Code", "dotnet test")] : [request("Codex", "npm test")]),
    "agents.decide": true, "ha.events": { events: [], failed: [] }, "display.list": displays(2, "h2"), "oled.toggle": true,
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
    // And no other: only what the device draws belongs to its dashboard. (Discord's volume moves from the tile to the
    // mixer: the PC knows both.)
    const more = views.flatMap((view) => pcCards[view].filter((known) => !deviceViewCards[view].some(({ id }) => id === known.id)).map((known) => `${view}: ${known.id}`));
    expect(more.filter((name) => !["discord: view-volume", "discord: view-mixer"].includes(name))).toEqual([]);
  });

  it("are all open on a device with every right", async () => {
    for (const view of views) {
      await show(view);
      expect([view, closed()]).toEqual([view, []]);
      cleanup();
    }
    // Not an empty check: these cards asked in their own name, and the PC looked them up.
    expect(asked()).toEqual(["agents.requests view-claude", "agents.requests view-codex", "display.list view-oled", "ha.events view-calendar"]);
  });

  it("Development shows the open requests of each agent in its own card, or that there are none", async () => {
    await show("development");
    expect(card("agents").map((el) => [el.textContent!.includes("npm test"), el.textContent!.includes("dotnet test")])).toEqual([[true, false], [false, true]]);
    cleanup();
    answers["agents.requests"] = [];
    await show("development");
    for (const el of card("agents")) expect(el.textContent).toContain("Keine offenen Freigaben");
  });

  it("the calendar on Standby shows the appointments", async () => {
    // The test page has no layout: every box measures 340 × 260 px.
    const sizes = [vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(340), vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(260)];
    const tomorrow = (hour: number) => { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(hour, 0, 0, 0); return date.toISOString(); };
    answers["ha.events"] = { events: [{ calendar: "Familie", title: "Zahnarzt", start: tomorrow(9), end: tomorrow(10), allDay: false }], failed: [] };
    try {
      await show("standby");
      expect(card("calendar")[0].textContent).toContain("Zahnarzt");
    } finally { for (const size of sizes) size.mockRestore(); }
  });

  it.each([
    ["that nothing is on", home("Verbunden"), "Keine Termine"],
    ["that Home Assistant has no calendar", home("Verbunden", 0), "Kein Kalender in Home Assistant"],
    ["that Home Assistant cannot be reached", home("Verbinde …"), "Home Assistant nicht verbunden"],
    ["that Home Assistant is not set up, and where that is done", home("Nicht eingerichtet", 0), "Home Assistant nicht eingerichtetAm PC einrichten."],
  ])("the calendar on Standby says %s", async (_, state, says) => {
    pc(state);
    await show("standby");
    expect(card("calendar")[0].textContent).toContain(says);
    expect(document.body.textContent).not.toContain("nicht freigegeben");
  });

  it("the calendar says it in English, too", async () => {
    setLanguage("en");
    pc(home("Nicht eingerichtet", 0));
    await show("standby");
    expect(card("calendar")[0].textContent).toBe("Home Assistant not set upSet up on the PC.");
  });

  it.each(["gaming", "standby"] as const)("the OLED protection on %s works with a second monitor and says what is missing without", async (view) => {
    const tile = () => getByRole("button", /^OLED-Schutz/) as HTMLButtonElement;
    await show(view);
    expect(tile().textContent).toContain("Aus · Display 2");
    expect(tile().disabled).toBe(false);
    await click(tile());
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "oled.toggle")).toEqual([["oled.toggle", { widget: "view-oled" }]]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("OLED-Schutz am PC eingeschaltet.");
    for (const [list, says] of [[displays(1, null), "2. Monitor fehlt"], [displays(3, null), "Ziel am PC wählen"]] as const) {
      cleanup();
      answers["display.list"] = list;
      await show(view);
      expect(closed()).toEqual([]);
      expect([tile().textContent!.includes(says), tile().disabled]).toEqual([true, true]);
    }
  });

  it.each<[string, Partial<LinkState>, WidgetKind[], string]>([
    ...([
      ["system", ["sensors", "network"], "System"], ["media", ["micmute", "media", "mixer", "audiodevices", "volume"], "Medien"], ["weather", ["weather"], "Wetter"],
      ["games", ["game"], "Spiele"], ["homeAssistant", ["calendar"], "Smart Home"], ["calendar", ["calendar"], "Kalender"], ["agents", ["agents"], "KI-Agenten"],
      ["discordVoice", ["discord"], "Discord-Sprachkanal"], ["notes", [], ""], ["photos", [], ""], ["notifications", [], ""], ["friends", [], ""], ["windows", [], ""],
    ] as [Scope, WidgetKind[], string][]).map(([scope, kinds, label]): [string, Partial<LinkState>, WidgetKind[], string] =>
      [`the data area ${scope}`, { scopes: scopeNames.filter((name) => name !== scope) }, kinds, label]),
    ["“PC-Steuerung”", { pcControl: false }, ["oled"], "PC-Steuerung"],
    ["“Bedienen”", { tier: "view" }, ["oled"], "Bedienen, PC-Steuerung"],
    ["“KI-Freigaben”", { agentApprovals: false }, [], ""],
    ["“Discord bedienen”", { discordControl: false }, [], ""],
    ["“Programme und Shortcuts starten”", { tier: "control" }, [], ""],
    ["“PC-Aktionen” and the scripts", { pcActions: false, haScripts: false }, [], ""],
  ])("without %s exactly its cards are closed and name that switch", async (_, rights, kinds, label) => {
    for (const view of views) {
      await show(view, rights);
      expect([view, closed()]).toEqual([view, deviceViewCards[view].filter(({ kind }) => kinds.includes(kind)).map(({ kind }) => [kind, label])]);
      cleanup();
    }
    // A closed card asks nothing; without "KI-Freigaben" the agents' cards show status and counts only.
    const quiet = [...kinds, ...(rights.agentApprovals === false || rights.tier === "view" ? ["agents"] : [])];
    expect(fakeDeck.actions.run.mock.calls.filter(([method]) => quiet.includes(ofCard[method]))).toEqual([]);
  });
});
