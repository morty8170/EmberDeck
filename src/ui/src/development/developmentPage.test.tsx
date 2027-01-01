// Component test (happy-dom): the view "Development" on the PC. Which agent has a card, a row or only a small hint; what runs, with the
// way to exactly that task and to the approval dialog; the hint that goes for good; the focus timer; and that the page asks calmly.
// The deck is the fake from test/fakeDeck, nothing reaches WebView2. Tasks and requests are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSetup, AgentState, PendingRequest, Snapshot } from "../types";

const host = vi.hoisted(() => ({ calls: [] as [string, unknown][], requests: [] as PendingRequest[] }));
vi.mock("../bridge", async (original) => ({
  ...(await original<typeof import("../bridge")>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: vi.fn(async (method: string, args: unknown) => { host.calls.push([method, args]); return undefined; }),
}));
vi.mock("../DeckContext", async (original) => ({
  ...(await original<object>()),
  ...(await import("../test/fakeDeck")).fakeDeckHooks,
  useInbox: () => ({ requests: host.requests, notifications: [] }),
}));

import { openAgentsEvent, openRequestEvent, takeClaudeSwitch } from "../agents/open";
import { setLanguage } from "../i18n";
import { openSettingsEvent } from "../IntegrationGuide";
import { ModePage } from "../ModePages";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { act } from "react";
import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { forgetActivity } from "./useDevData";

const minute = 60_000, ago = (minutes: number) => new Date(Date.now() - minutes * minute).toISOString(), inHours = (hours: number) => Math.floor(Date.now() / 1000) + hours * 3600;
const limits = { rateLimits: { primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: inHours(1) }, secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: inHours(24) } } };
const agent = (setup: AgentSetup, more: Partial<AgentState> = {}) => ({ status: setup === "ready" ? "Verbunden" : "Nicht verbunden", installed: setup !== "missing", sessions: [], connection: { setup, canInstall: true, problem: null },
  ...(setup === "ready" ? { limits, limitsAt: ago(0), auth: { loggedIn: true, authMethod: "claude.ai" } } : {}), ...more }) as AgentState;
const task = (id: string, more: object = {}) => ({ id, title: "Einkaufsliste nach Regal sortieren", cwd: "C:\\Projekte\\Rezeptbuch", status: "running", owned: true, headless: true, step: "Edit", turnStartedAt: ago(19), startedAt: ago(19), updatedAt: ago(0), output: "Vorher.\n\nDie Reihenfolge steht. Jetzt kommen die Tests dran.", ...more });
const span = (name: "codex" | "claude", from: number, to: number | null, session: string, more: object = {}) => ({ agent: name, state: "working", from: ago(from), to: to === null ? null : ago(to), session, ...more });
const request = (key: string, more: Partial<PendingRequest> = {}): PendingRequest => ({ key, agent: "Claude Code", connectionId: "c1", sessionId: "list", project: "C:\\Projekte\\Rezeptbuch", method: "claude/permission", payload: { tool_name: "Bash", tool_input: { command: "npm test -- regale" } }, choices: ["accept", "decline"], createdAt: ago(4), stale: false, ...more });

interface Start { codex?: AgentState; claude?: AgentState; spans?: object[]; since?: number; profile?: ReturnType<typeof defaultProfile>; answers?: Record<string, unknown> }
async function show({ codex = agent("missing"), claude = agent("ready"), spans = [], since = 120, profile = defaultProfile(), answers = {} }: Start = {}) {
  forgetActivity();
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, codex, claude, agentActivity: 1 } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "agents.activity" ? { since: ago(since), spans } : answers[method]);
  await render(<ModePage mode="development" onOpen={() => undefined} />);
}
const card = (name: string) => document.querySelector<HTMLElement>(`.dev-now[aria-label="${name}"]`), row = (name: string) => [...document.querySelectorAll<HTMLElement>(".dev-lane")].find((lane) => lane.querySelector(".dev-lane-name")?.textContent === name);
const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ") ?? "";
/** What was asked for in these events while `act` ran. */
async function asked(event: string, act: () => Promise<unknown>): Promise<unknown[]> {
  const found: unknown[] = [], listen = (e: Event) => found.push((e as CustomEvent).detail);
  window.addEventListener(event, listen);
  try { await act(); } finally { window.removeEventListener(event, listen); }
  return found;
}

/** Waits for something that an answer of the host brings. */
const soon = async (check: () => void) => {
  for (let i = 0; ; i++) { try { check(); return; } catch (error) { if (i > 60) throw error; await act(async () => { await new Promise((done) => setTimeout(done, 10)); }); } }
}
const patch = (more: object) => act(async () => { fakeDeck.actions.patchSnapshot(more as Partial<Snapshot>); });

beforeEach(() => { host.calls = []; host.requests = []; localStorage.clear(); setLanguage("de"); });
afterEach(cleanup);

it("asks the host for agent data while it is shown", async () => {
  await show();
  expect(host.calls).toContainEqual(["demand.set", { topic: "agents", enabled: true }]);
});

describe("who has a place", () => {
  it("gives an agent that is not set up only a small hint, no card and no row", async () => {
    await show();
    expect([...document.querySelectorAll(".dev-now")].map((one) => one.getAttribute("aria-label"))).toEqual(["Claude"]);
    expect(row("Codex")).toBeUndefined();
    // (The button has a longer and a shorter form; only one of them is ever shown.)
    expect(text(card("Claude")!.querySelector(".dev-hint"))).toBe("Codex ist nicht eingerichtetEinrichtenCodex: EinrichtenNicht mehr zeigen");
    expect(await asked(openSettingsEvent, () => click(getByRole("button", "Codex: Einrichten")))).toEqual(["agents"]);
  });

  it("takes the hint away for good, for this agent alone, and says how to get it back", async () => {
    await show();
    await click(getByRole("button", "Hinweis zu Codex nicht mehr zeigen"));
    expect(fakeDeck.profile.settings.pages).toEqual({ codexHintOff: true });
    expect(document.querySelector(".dev-hint")).toBeNull();
    const [message, way] = fakeDeck.actions.toast.mock.calls.at(-1)! as [string, { label: string; run: () => void }];
    expect(message).toContain("Der Hinweis ist weg");
    expect(way.label).toBe("Rückgängig");
    way.run();
    expect(fakeDeck.profile.settings.pages).toEqual({});
  });

  it("brings an agent back by itself once it is set up, and its hint is due again some day", async () => {
    const profile = defaultProfile();
    profile.settings.pages = { codexHintOff: true };
    await show({ codex: agent("ready"), profile });
    expect([...document.querySelectorAll(".dev-now")].map((one) => one.getAttribute("aria-label"))).toEqual(["Codex", "Claude"]);
    await soon(() => expect(fakeDeck.profile.settings.pages?.codexHintOff).toBeUndefined());
  });

  it("keeps the row of an agent that worked in this hour and was signed out since, and one that does not start", async () => {
    await show({ codex: agent("signedOut", { status: "Nicht angemeldet" }), spans: [span("codex", 40, 20, "a", { end: "done" })] });
    expect(card("Codex")).toBeNull();
    expect(row("Codex")!.querySelectorAll(".dev-block")).toHaveLength(1);
    expect(text(card("Claude")!.querySelector(".dev-hint"))).toContain("Codex ist nicht angemeldet");
    cleanup();
    await show({ codex: agent("failed", { status: "Startet nicht" }) });
    expect(text(card("Codex"))).toContain("Startet nicht");
    expect(row("Codex")).toBeDefined();
  });

  it("has a focus timer and one invitation where no agent is set up, and neither card says it twice", async () => {
    await show({ claude: agent("missing") });
    expect(card("Fokus")!.querySelector(".dev-focus-time")!.textContent).toBe("25:00");
    expect(text(card("KI-Agenten"))).toContain("Lass dir beim Programmieren helfen");
    await click(getByRole("button", "Nicht mehr zeigen"));
    expect(fakeDeck.profile.settings.pages).toEqual({ codexHintOff: true, claudeHintOff: true });
    expect(card("KI-Agenten")).toBeNull();
    expect(card("Fokus")).not.toBeNull();
  });
});

describe("what runs now", () => {
  const working = agent("ready", { sessions: [task("list")] as AgentState["sessions"] });
  it("says it large: the task, since when, what the agent does, its last sentence, its limits", async () => {
    await show({ claude: working, spans: [span("claude", 19, null, "list")] });
    const now = card("Claude")!;
    expect(now.querySelector("h2")!.textContent).toBe("Einkaufsliste nach Regal sortieren");
    expect(text(now.querySelector(".dev-card-sub"))).toBe("Rezeptbuch, seit 19 Min.");
    expect(text(now.querySelector(".dev-card-doing"))).toBe("Bearbeitet Dateien");
    expect(text(now.querySelector(".dev-card-said"))).toBe("Die Reihenfolge steht. Jetzt kommen die Tests dran.");
    expect([...now.querySelectorAll(".limit-name")].map(text)).toEqual(["5 Stunden", "Woche"]);
    expect(text(now.querySelector(".limit-block > small"))).toMatch(/^Reset (um )?/);
  });

  it("opens the KI-Center at exactly this task, and at the one of a block in the hour", async () => {
    await show({ claude: agent("ready", { sessions: [task("list"), task("power", { title: "Messwerte behalten", status: "completed", updatedAt: ago(27) })] as AgentState["sessions"] }), spans: [span("claude", 41, 27, "power", { end: "done" }), span("claude", 19, null, "list")] });
    expect(await asked(openAgentsEvent, () => click(getByRole("button", "Einkaufsliste nach Regal sortieren")))).toEqual([{ agent: "claude", session: "list" }]);
    expect(await asked(openAgentsEvent, () => click(getByRole("button", /^Messwerte behalten, Fertig, 14 Min\./)))).toEqual([{ agent: "claude", session: "power" }]);
    expect(await asked(openAgentsEvent, () => click(getByRole("button", "Neue Aufgabe")))).toEqual([{ agent: "claude", fresh: true }]);
  });

  it("shows where Codex is in its plan", async () => {
    const plan = ["completed", "completed", "inProgress", "pending"].map((status, i) => ({ step: `Schritt ${i}`, status }));
    await show({ codex: agent("ready", { sessions: [task("rain", { plan })] as AgentState["sessions"] }), spans: [span("codex", 24, null, "rain")] });
    const now = card("Codex")!;
    expect(text(now.querySelector(".dev-card-doing"))).toBe("Schritt 2");
    expect(text(now.querySelector(".dev-card-step"))).toBe("Schritt 3 von 4");
    expect([...now.querySelectorAll(".dev-steps > i")].map((step) => step.getAttribute("data-step"))).toEqual(["done", "done", "now", null]);
  });

  it("makes a request large and warm, and only leads to the approval dialog", async () => {
    host.requests = [request("r-1")];
    await show({ claude: agent("ready", { sessions: [task("list", { status: "waiting" })] as AgentState["sessions"] }) });
    const now = card("Claude")!;
    expect(now.dataset.mood).toBe("asks");
    expect(text(now)).toContain("Darf Claude das ausführen?npm test -- regale");
    expect([...now.querySelectorAll(".dev-card-buttons button")].map(text)).toEqual(["Ansehen und entscheiden"]);
    expect(await asked(openRequestEvent, () => click(getByRole("button", "Ansehen und entscheiden")))).toEqual(["r-1"]);
    // Nothing on this page answers it.
    expect(fakeDeck.actions.run.mock.calls.map(([method]) => method).filter((method) => /decide|approve/.test(method))).toEqual([]);
  });

  it("gives an agent whose request waits a card, however it is set up", async () => {
    host.requests = [request("r-1")];
    await show({ claude: agent("signedOut") });
    expect(card("Claude")!.querySelector(".primary-button")!.textContent).toBe("Ansehen und entscheiden");
    // The list does not have its conversation: the folder names it, and a tap leads to what waits.
    expect(await asked(openAgentsEvent, () => click(getByRole("button", "Rezeptbuch")))).toEqual([{ agent: "claude" }]);
  });

  it("offers ways to begin at rest, each with its sentence", async () => {
    await show({ claude: agent("ready", { observationEnabled: true }), spans: [span("claude", 30, 7, "gone", { end: "done" })] });
    expect(text(card("Claude")!.querySelector("h2"))).toBe("Gerade läuft nichts");
    expect(card("Claude")!.querySelector(".dev-card-said")).toBeNull();
    expect(queryByRole("button", "Gespräche hier zeigen")).toBeNull();
    expect(text(card("Claude")!.querySelector(".dev-card-sub"))).toMatch(/^Zuletzt fertig um \d\d:\d\d$/);
    const opened = await asked(openAgentsEvent, () => click(getByRole("button", "Projekt erklären"))) as { agent: string; text: string }[];
    expect(opened[0]).toMatchObject({ agent: "claude" });
    expect(opened[0].text).toContain("Ändere nichts.");
  });

  it("does not claim that nothing runs where it cannot know, and leads to the switch for Claude", async () => {
    await show({ codex: agent("ready"), claude: agent("ready", { observationEnabled: false }) });
    for (const name of ["Codex", "Claude"]) {
      expect(text(card(name)!.querySelector("h2"))).toBe("In EmberDeck läuft nichts");
      expect(text(card(name)!.querySelector(".dev-card-said"))).toBe(`Was in der ${name}-App oder im Terminal läuft, siehst du hier nicht.`);
      expect(text(row(name))).toContain("Keine Aufgabe aus EmberDeck");
    }
    // Codex has no such switch.
    expect([...document.querySelectorAll(".dev-card-buttons")].map((one) => [...one.querySelectorAll("button")].map(text))).toEqual([["Neue Aufgabe"], ["Neue Aufgabe", "Gespräche hier zeigen"]]);
    expect(await asked(openSettingsEvent, () => click(getByRole("button", "Gespräche hier zeigen")))).toEqual(["agents"]);
    expect(takeClaudeSwitch()).toBe(true);
    // Switched on meanwhile: nothing is hidden any more.
    await patch({ claude: agent("ready", { observationEnabled: true }) });
    expect(text(card("Claude")!.querySelector("h2"))).toBe("Gerade läuft nichts");
    expect(queryByRole("button", "Gespräche hier zeigen")).toBeNull();
    expect(text(row("Claude"))).toMatch(/In der letzten Stunde keine Aufgabe$/);
  });

  it("says nothing of it while a task runs, and has the agents it lets work", async () => {
    await show({ claude: agent("ready", { observationEnabled: false, sessions: [task("list")] as never }) });
    expect(text(card("Claude"))).not.toContain("siehst du hier nicht");
    expect(queryByRole("button", "Gespräche hier zeigen")).toBeNull();
    cleanup();
    await show({ claude: agent("ready", { observationEnabled: true, sessions: [task("list", { owned: false, headless: false, step: "Agent", background: true, updatedAt: ago(74), turnStartedAt: ago(90) })] as never }), spans: [span("claude", 90, null, "list")] });
    expect(text(card("Claude")!.querySelector(".dev-card-doing"))).toBe("Lässt Helfer arbeiten");
    expect(text(card("Claude")!.querySelector(".agent-state"))).toBe("Arbeitet");
  });

  it("keeps old limits with their time, says why there are none, and offers Claude's refresh", async () => {
    await show({ claude: agent("ready", { limitsAt: ago(45) }) });
    expect(text(card("Claude")!.querySelector(".limits-age"))).toMatch(/^Stand \d\d:\d\d$/);
    cleanup();
    await show({ claude: agent("ready", { limits: undefined, limitsAt: undefined }) });
    expect(await asked(openSettingsEvent, () => click(getByRole("button", "Limits aktivieren")))).toEqual(["agents"]);
    cleanup();
    await show({ claude: agent("ready", { limits: undefined, limitsAt: undefined, limitsBlocked: "testCopy" }) });
    expect(text(card("Claude"))).toContain("Testkopie");
    expect(queryByRole("button", "Limits aktivieren")).toBeNull();
  });

  it("shows the single week of a plan without inventing a five-hour budget", async () => {
    await show({ claude: agent("ready", { limits: { rateLimits: { secondary: limits.rateLimits.secondary } } }) });
    expect([...card("Claude")!.querySelectorAll(".limit-name")].map(text)).toEqual(["Woche"]);
  });
});

describe("the last hour", () => {
  it("says right after the start that it only begins", async () => {
    await show({ since: 4 });
    expect(text(row("Claude"))).toMatch(/EmberDeck läuft erst seit \d\d:\d\d\. Die Stunde füllt sich ab jetzt\./);
    cleanup();
    await show({ claude: agent("ready", { observationEnabled: true }) });
    expect(text(row("Claude"))).toMatch(/In der letzten Stunde keine Aufgabe$/);
  });

  it("asks for the record once and again only when the state says that it changed", async () => {
    await show();
    const count = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "agents.activity").length;
    expect(count()).toBe(1);
    await patch({ time: "later" });
    expect(count()).toBe(1);
    await patch({ agentActivity: 2 });
    expect(count()).toBe(2);
  });

  it("shows the builds of the person's own GitHub card, and no row without such a card", async () => {
    await show();
    expect(row("GitHub")).toBeUndefined();
    expect(fakeDeck.actions.run.mock.calls.some(([method]) => method.startsWith("github."))).toBe(false);
    cleanup();
    const profile = defaultProfile();
    profile.layouts.standard.push({ id: "two", name: "Zwei", widgets: [{ ...newWidget("github", 0, 0), config: { githubRepos: ["demo-org/ember-tools", "demo-org/other"] } }] });
    await show({ profile, answers: { "github.repos": { repos: [{ repo: "demo-org/ember-tools", ok: true, name: "ember-tools", openPulls: 3 }], rate: {}, at: 0 },
      "github.details": { items: [{ name: "Build", status: "completed", conclusion: "failure", at: Date.now() - 43 * minute, url: "https://example.com/a" }] } } });
    await soon(() => expect(row("GitHub")!.querySelector('.dev-point[data-state="bad"]')).not.toBeNull());
    expect(text(row("GitHub"))).toContain("3 Pull Requests offen");
    // (Only the card's first repository.)
    expect([...new Set(fakeDeck.actions.run.mock.calls.filter(([method]) => method === "github.repos").flatMap(([, args]) => (args as { repos: string[] }).repos))]).toEqual(["demo-org/ember-tools"]);
  });
});

describe("the PC's row alone", () => {
  const times = Array.from({ length: 13 }, (_, i) => Date.now() - (60 - i * 5) * minute);
  const hour = (known: number) => ({ "hardware.history": { from: times[0], now: Date.now(), times, series: { "cpu.load": { values: times.map((_, i) => (i >= 13 - known ? 20 : null)) } } } });
  const said = () => document.querySelector(".dev-lane-load .dev-quiet")?.textContent ?? "";
  it("says since when EmberDeck runs, so the empty part of the hour does not look broken", async () => {
    await show({ claude: agent("missing"), since: 10, answers: hour(3) });
    await soon(() => expect(said()).toMatch(/^EmberDeck läuft erst seit \d\d:\d\d\. Die Stunde füllt sich ab jetzt\.$/));
    expect(document.querySelector(".dev-lane-load .dev-before")).not.toBeNull();
  });
  it("says it once: not below an agent's row, which says it already, and not in a full hour", async () => {
    await show({ since: 10, answers: hour(3) });
    await soon(() => expect(document.querySelector(".dev-lane-load .dev-before")).not.toBeNull());
    expect(said()).toBe("");
    cleanup();
    await show({ claude: agent("missing"), answers: hour(13) });
    await soon(() => expect(document.querySelector(".dev-lane-load .dev-chart")).not.toBeNull());
    expect(said()).toBe("");
  });
});

describe("the focus timer", () => {
  it("starts on the host with one tap, with notifications silent", async () => {
    await show({ claude: agent("ready", { sessions: [task("list")] as AgentState["sessions"] }), answers: { "timer.set": { timers: {} }, "timer.start": { timers: {} } } });
    await click(getByRole("button", "25 Min. Fokus"));
    await soon(() => expect(fakeDeck.actions.run.mock.calls.filter(([method]) => method.startsWith("timer.")).map(([method, args]) => [method, args])).toEqual([
      ["timer.set", { id: "view-focus", minutes: 25 }], ["timer.start", { id: "view-focus", dnd: true, dndOn: false }]]));
  });
});
