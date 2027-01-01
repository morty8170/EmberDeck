// Who has a place on the Development page and how each agent stands right now (now.ts), on the PC from its tasks and requests and
// on a phone or tablet from counts and times alone; and the last thing an agent said, made short.
import { describe, expect, it } from "vitest";
import { taskOf, tasksOf } from "../agents/tasks";
import type { AgentSetup, AgentState, PendingRequest } from "../types";
import type { Turn } from "./hour";
import { hintsOff, nowOnDevice, placesOf, unseenOf } from "./now";
import { heardTurns, nowOf } from "./tasksNow";
import { lastWords, planOf } from "./said";

const now = Date.parse("2026-12-31T15:00:00Z"), MIN = 60_000, iso = (ago: number) => new Date(now - ago * MIN).toISOString();
const setUp = (setup: AgentSetup): AgentState => ({ status: "", sessions: [], connection: { setup } });
const turn = (agent: "codex" | "claude", from: number, to: number | null, more: Partial<Turn> = {}): Turn => ({ agent, from: now - from * MIN, to: to === null ? null : now - to * MIN, held: [], ...(to === null ? {} : { end: "done" as const }), ...more });
const session = (id: string, status: string, more = {}) => ({ id, title: `Task ${id}`, cwd: "C:\\Projects\\demo", status, owned: true, headless: true, updatedAt: iso(0), ...more });
const request = (sessionId: string): PendingRequest => ({ key: `r-${sessionId}`, agent: "Claude Code", connectionId: "c", sessionId, project: "demo", method: "PermissionRequest", payload: {}, choices: ["accept", "decline"], createdAt: iso(4), stale: false });

describe("who has a place", () => {
  const places = (codex: AgentSetup, claude: AgentSetup, turns: Turn[] = [], options = {}) => {
    const { cards, rows, hints } = placesOf({ codex: setUp(codex), claude: setUp(claude) }, turns, options);
    return [cards, rows, hints.map(({ agent, kind }) => `${agent} ${kind}`)];
  };

  it("one that is ready, and one that is set up but does not start", () => {
    expect(places("ready", "failed")).toEqual([["codex", "claude"], ["codex", "claude"], []]);
  });
  it.each(["missing", "signedOut", "otherAccount"] as const)("one that is %s has none: only a small hint", (setup) => {
    expect(places(setup, "ready")).toEqual([["claude"], ["claude"], ["codex setup"]]);
  });
  it("the hint can be taken away for good, per agent, and the agent is back once it is set up", () => {
    expect(places("missing", "ready", [], { off: ["codex"] })).toEqual([["claude"], ["claude"], []]);
    expect(places("missing", "signedOut", [], { off: ["codex"] })).toEqual([[], [], ["claude setup"]]);
    expect(places("ready", "ready", [], { off: ["codex", "claude"] })).toEqual([["codex", "claude"], ["codex", "claude"], []]);
  });
  it("one that worked in the last hour and is signed out now keeps its row, not its card", () => {
    expect(places("ready", "signedOut", [turn("claude", 40, 20)])).toEqual([["codex"], ["codex", "claude"], ["claude again"]]);
    expect(places("ready", "signedOut", [turn("claude", 40, 20)], { off: ["claude"] })).toEqual([["codex"], ["codex", "claude"], []]);
  });
  it("a setup that runs is said, also where the hint was taken away: somebody is at it", () => {
    expect(places("installing", "ready", [], { off: ["codex"] })).toEqual([["claude"], ["claude"], ["codex runs"]]);
    expect(places("signingIn", "ready")).toEqual([["claude"], ["claude"], ["codex runs"]]);
  });
  it("while the first check runs those stand there that did before, and nobody else is asked for", () => {
    expect(places("checking", "checking", [], { known: ["claude"] })).toEqual([["claude"], ["claude"], []]);
    expect(places("checking", "checking")).toEqual([[], [], []]);
  });
  it("switched off, there is nothing to set up", () => {
    expect(places("off", "off")).toEqual([[], [], []]);
    expect(placesOf({ codex: setUp("off"), claude: setUp("off") }, [], {}).off).toBe(true);
  });
  it("on a phone or tablet it goes by the status text, what it worked and its limits", () => {
    const device = (codex: string, claude: string, turns: Turn[] = [], limits?: AgentState["limits"]) => placesOf({ codex: { status: codex, sessions: [], limits }, claude: { status: claude, sessions: [] } }, turns, {}).cards;
    expect(device("Verbunden", "Nicht angemeldet")).toEqual(["codex"]);
    expect(device("Startet nicht", "Lokale Hooks eingerichtet")).toEqual(["codex", "claude"]);
    // "Nicht verbunden" may be a PC that is still looking for it, or a Codex that was lost: known only where it was in use.
    expect(device("Nicht verbunden", "Nicht installiert")).toEqual([]);
    expect(device("Nicht verbunden", "Nicht installiert", [], { rateLimits: {} })).toEqual(["codex"]);
    expect(device("Nicht verbunden", "Nicht installiert", [turn("codex", 30, 20)])).toEqual(["codex"]);
  });
  it("on a phone or tablet those that had a place keep it while EmberDeck starts and has not looked for them yet", () => {
    // Right after a restart every agent is "Nicht verbunden", without limits and without an hour: the page said that nobody had set any up.
    const start = { status: "Nicht verbunden", sessions: [] }, device = (options: object, codex: AgentState = start) => placesOf({ codex, claude: start }, [], options);
    expect(device({ known: ["codex", "claude"] })).toMatchObject({ cards: ["codex", "claude"], rows: ["codex", "claude"] });
    expect(device({}).cards).toEqual([]);
    // The PC has looked: what it says counts. And one whose hint was taken away is not set up here.
    expect(device({ known: ["codex", "claude"] }, { status: "Nicht installiert", sessions: [] }).cards).toEqual(["claude"]);
    expect(device({ known: ["codex", "claude"], off: ["codex"] }).cards).toEqual(["claude"]);
  });
  it("reads the saved hints from the page's settings", () => {
    expect(hintsOff({})).toEqual([]);
    expect(hintsOff({ codexHintOff: true, claudeHintOff: false })).toEqual(["codex"]);
  });
});

describe("how an agent stands on the PC", () => {
  const claude = (...sessions: ReturnType<typeof session>[]): AgentState => ({ ...setUp("ready"), sessions });
  const at = (state: AgentState, requests: PendingRequest[] = [], turns: Turn[] = []) => nowOf("claude", state, tasksOf({ codex: setUp("missing"), claude: state }, requests), turns, now);

  it("works: since the turn began, as the host says it, else by its stretches, else nobody knows", () => {
    expect(at(claude(session("a", "running", { turnStartedAt: iso(19) })))).toMatchObject({ mood: "works", since: now - 19 * MIN, more: 0, task: { id: "a" } });
    expect(at(claude(session("a", "running")), [], [turn("claude", 12, null, { session: "a" })]).since).toBe(now - 12 * MIN);
    expect(at(claude(session("a", "running"))).since).toBeNull();
  });
  it("waits for the person before everything else, since then", () => {
    const state = claude(session("a", "running", { turnStartedAt: iso(3) }), session("b", "waiting", { turnStartedAt: iso(19) }));
    expect(at(state, [request("b")], [turn("claude", 19, null, { session: "b", held: [{ from: now - 6 * MIN, to: null }] })])).toMatchObject({ mood: "asks", since: now - 6 * MIN, more: 1, task: { id: "b", request: { key: "r-b" } } });
    expect(at(state, [request("b")]).since).toBe(now - 4 * MIN);
  });
  it("of two that run it names the one begun last, whoever wrote something just now", () => {
    const state = claude(session("a", "running", { turnStartedAt: iso(30), updatedAt: iso(0) }), session("b", "running", { turnStartedAt: iso(5), updatedAt: iso(2) }));
    expect(at(state)).toMatchObject({ task: { id: "b" }, more: 1 });
  });
  it("rests, and says what ended last, how and when", () => {
    const state = claude(session("a", "completed", { updatedAt: iso(7) }), session("b", "interrupted", { updatedAt: iso(20) }));
    expect(at(state, [], [turn("claude", 40, 20, { session: "b", end: "stopped" }), turn("claude", 19, 7, { session: "a" })])).toMatchObject({ mood: "rests", since: null, last: { at: now - 7 * MIN, end: "done", title: "Task a" } });
    // Without the hour's stretches the list knows it.
    expect(at(state).last).toEqual({ at: now - 7 * MIN, end: "done", title: "Task a" });
    expect(at(claude()).last).toBeNull();
  });
  it("a session that was stopped at its prompt rests, although its list still says that it runs", () => {
    const state = claude(session("a", "running", { updatedAt: iso(9), owned: false }));
    expect(at(state, [], [turn("claude", 30, 8, { session: "a", end: "stopped" })]).mood).toBe("rests");
    // It began anew meanwhile: the stretches are read a moment later.
    expect(at(claude(session("a", "running", { updatedAt: iso(0), turnStartedAt: iso(0) })), [], [turn("claude", 30, 8, { session: "a", end: "stopped" })]).mood).toBe("works");
  });
  it("gives an agent whose request waits a card, however it is set up", () => {
    expect(placesOf({ codex: setUp("missing"), claude: setUp("signedOut") }, [], { busy: ["claude"], off: ["claude"] })).toMatchObject({ cards: ["claude"], rows: ["claude"] });
  });
  it("claims nothing about a session in a terminal that it does not know", () => {
    const watched = (id: string, status: string, heard: number) => session(id, status, { owned: false, headless: false, turnStartedAt: iso(80), updatedAt: iso(heard) }), open = [turn("claude", 80, null, { session: "a" })];
    // It seems to wait: a tool allowed there still counts as waiting for a while.
    expect(at(claude(watched("a", "waiting", 1)), [], open)).toMatchObject({ mood: "asks", soft: true, word: "Wartet wohl auf dich", heard: null });
    // With a request that can be answered here there is no doubt.
    expect(at(claude(watched("a", "waiting", 30)), [request("a")], open)).toMatchObject({ mood: "asks", soft: false, word: "Wartet auf dich" });
    // Quiet for a while, then over: a terminal that was closed says nothing any more.
    expect(at(claude(watched("a", "running", 25)), [], open)).toMatchObject({ mood: "works", heard: now - 25 * MIN });
    expect(at(claude(watched("a", "running", 70)), [], open).mood).toBe("rests");
    // A task of EmberDeck itself is known at every moment, however long it is silent.
    expect(at(claude(session("a", "running", { turnStartedAt: iso(80), updatedAt: iso(70) })), [], open)).toMatchObject({ mood: "works", heard: null });
  });
  it("lets the turn of such a session fade from the last news on, and ends it after an hour", () => {
    const tasks = (status: string, heard: number, more = {}) => tasksOf({ codex: setUp("missing"), claude: claude(session("a", status, { owned: false, headless: false, updatedAt: iso(heard), ...more })) }), open = [turn("claude", 80, null, { session: "a" })];
    expect(heardTurns(open, tasks("running", 25), now)[0]).toMatchObject({ to: null, heard: now - 25 * MIN, soft: true });
    expect(heardTurns(open, tasks("running", 2), now)[0].heard).toBeUndefined();
    expect(heardTurns(open, tasks("running", 70), now)[0]).toMatchObject({ to: now - 70 * MIN });
    expect(heardTurns(open, tasks("running", 70, { owned: true, headless: true }), now)).toEqual(open);
    expect(heardTurns([turn("claude", 40, 20, { session: "gone" })], tasks("running", 1), now)).toHaveLength(1);
  });
  it("leaves it to the PC to give up a session whose agents work in the background: it has nothing to tell until one reports back", () => {
    const state = claude(session("a", "running", { owned: false, headless: false, background: true, step: "Agent", turnStartedAt: iso(90), updatedAt: iso(74) })), open = [turn("claude", 90, null, { session: "a" })];
    expect(at(state, [], open)).toMatchObject({ mood: "works", since: now - 90 * MIN, heard: now - 74 * MIN });
    expect(heardTurns(open, tasksOf({ codex: setUp("missing"), claude: state }), now)[0]).toMatchObject({ to: null, heard: now - 74 * MIN });
    // One of them that seemed to wait for the person is over after an hour as every other: the PC gives up only what works.
    expect(at(claude(session("a", "waiting", { owned: false, headless: false, background: true, updatedAt: iso(74) })), [], open).mood).toBe("rests");
  });
  it("knows what it does not see: Claude's conversations elsewhere while their switch is off, Codex' never", () => {
    const shows = (more: Partial<AgentState>) => unseenOf("claude", { ...setUp("ready"), ...more });
    expect([shows({ observationEnabled: true }), shows({ observationEnabled: false }), shows({})]).toEqual([null, "off", "off"]);
    // A phone or tablet has the status alone.
    expect([shows({ status: "Lokale Hooks eingerichtet" }), shows({ status: "CLI angemeldet" }), shows({ status: "CLI angemeldet", observationEnabled: true })]).toEqual([null, "off", null]);
    expect(unseenOf("codex", { ...setUp("ready"), status: "Verbunden" })).toBe("never");
    expect(at({ ...claude(), observationEnabled: true }).unseen).toBeNull();
    expect(at(claude()).unseen).toBe("off");
  });
  it("saved conversations of another program are no task of today", () => {
    const codex: AgentState = { ...setUp("ready"), sessions: [{ ...session("s", "saved"), owned: false }] };
    expect(nowOf("codex", codex, tasksOf({ codex, claude: setUp("missing") }), [], now).last).toBeNull();
  });
  it("does not start, or is still being looked for", () => {
    expect(nowOf("codex", setUp("failed"), [], [], now)).toMatchObject({ mood: "bad", tone: "bad", word: "Startet nicht" });
    expect(nowOf("codex", setUp("checking"), [], [], now)).toMatchObject({ mood: "checking", tone: "busy", word: "Wird geprüft" });
  });
  it("has one word and one tone for each, the same as the KI-Center", () => {
    expect([at(claude(session("a", "running"))), at(claude(session("a", "waiting"))), at(claude())].map(({ tone, word }) => [tone, word])).toEqual([["busy", "Arbeitet"], ["ask", "Wartet auf dich"], ["ok", "Bereit"]]);
  });
});

describe("how an agent stands on a phone or tablet", () => {
  const device = (activeCount: number, waitingCount: number, turns: Turn[] = [], status = "Verbunden") => nowOnDevice("codex", { status, sessions: [], sessionCount: 3, activeCount, waitingCount } as AgentState, turns);
  it("knows counts and times, never which task", () => {
    expect(device(1, 0, [turn("codex", 40, 30), turn("codex", 19, null)])).toEqual({ agent: "codex", mood: "works", tone: "busy", word: "Arbeitet", since: now - 19 * MIN, more: 0, heard: null, soft: false, task: null, last: null, unseen: "never" });
    expect(device(2, 1, [turn("codex", 19, null, { held: [{ from: now - 4 * MIN, to: null }] })])).toMatchObject({ mood: "asks", since: now - 4 * MIN, more: 1 });
    expect(device(0, 0, [turn("codex", 40, 30, { end: "failed" })])).toMatchObject({ mood: "rests", last: { at: now - 30 * MIN, end: "failed", title: "" } });
  });
  it("says the PC's own word where it is not ready", () => {
    expect(device(0, 0, [], "Startet nicht")).toMatchObject({ mood: "bad", word: "Startet nicht" });
    expect(device(0, 0, [], "Nicht angemeldet")).toMatchObject({ mood: "bad", tone: "todo", word: "Nicht angemeldet" });
  });
});

describe("the plan", () => {
  const steps = (...status: string[]) => taskOf("codex", session("a", "running", { plan: status.map((one, i) => ({ step: `Step ${i + 1}`, status: one })) }));
  it("is where the running step is, else the next one", () => {
    expect(planOf(steps("completed", "completed", "inProgress", "pending"))).toEqual({ at: 2, all: 4, step: "Step 3" });
    expect(planOf(steps("completed", "pending"))).toEqual({ at: 1, all: 2, step: "Step 2" });
    expect(planOf(steps("completed", "completed"))).toEqual({ at: -1, all: 2, step: "" });
    expect(planOf(steps())).toBeNull();
    expect(planOf(null)).toBeNull();
  });
});

describe("the last thing it said", () => {
  it("is its last paragraph, without marks", () => {
    expect(lastWords("# Done\n\nThe **list** follows the shop.\n\nThe order is right. Now come the `tests`.")).toBe("The order is right. Now come the tests.");
    expect(lastWords("Two things:\n\n- the first\n- the [second](https://example.com/x)\n")).toBe("the second");
  });
  it("never quotes code or a table, and says nothing rather than half a thing", () => {
    expect(lastWords("I changed this:\n\n```ts\nconst a = 1;\n```\n")).toBe("I changed this:");
    expect(lastWords("I change this:\n\n```ts\nconst a = 1;")).toBe("I change this:");
    expect(lastWords("```\nonly code\n```")).toBe("");
    expect(lastWords("  \n ")).toBe("");
    expect(lastWords(undefined)).toBe("");
  });
  it("keeps the last sentences of a long one, whole", () => {
    const long = `${"A sentence that goes on for a while and says little. ".repeat(12)}The end is what counts.`;
    const said = lastWords(long);
    expect(said.endsWith("The end is what counts.")).toBe(true);
    expect(said.startsWith("A sentence")).toBe(true);
    expect(said.length).toBeLessThanOrEqual(220);
    // One without any end is cut at a word.
    expect(lastWords("word ".repeat(200))).toMatch(/^(word ){10,}word…$/);
  });
  it("leaves out what hides or turns a text", () => {
    expect(lastWords("safe\u202Etxt.exe\u200B")).toBe("safetxt.exe");
  });
});
