// The table of the connection (connection.ts) and the one rule for "how far is this agent" (agentStatus.ts): for every
// state of both agents a word, sentences and at most one main step; without the host's `connection` (a phone or tablet,
// an older host) the answer still comes from the fields that were there before. Accounts and codes are invented.
import { afterEach, describe, expect, it } from "vitest";
import { agentMark, agentSetup, codexConnected } from "../agentStatus";
import { setLanguage } from "../i18n";
import type { AgentConnection, AgentSetup, AgentState } from "../types";
import { agentReady, connectionView, spelled, type AgentName, type ConnectionDeed } from "./connection";

const agents: AgentName[] = ["codex", "claude"];
const setups: AgentSetup[] = ["off", "checking", "missing", "installing", "signedOut", "otherAccount", "signingIn", "failed", "ready"];
const state = (connection: AgentConnection | undefined, more: Partial<AgentState> = {}): AgentState => ({ status: "Nicht verbunden", sessions: [], connection, ...more });
const view = (agent: AgentName, setup: AgentSetup, more: Partial<AgentConnection> = {}, state_: Partial<AgentState> = {}) => connectionView(agent, state({ setup, canInstall: true, ...more }, state_));
const deeds = (v: ReturnType<typeof view>) => [v.main?.deed ?? null, ...v.quiet.map((a) => a.deed)];
const since = "2026-12-31T12:00:00Z";
afterEach(() => setLanguage("de"));

describe("every state of both agents", () => {
  it.each(agents.flatMap((agent) => setups.map((setup) => [agent, setup] as const)))("%s, %s: says what it is and offers at most one main step", (agent, setup) => {
    const v = view(agent, setup);
    for (const text of [v.word, v.title, v.lead, v.short, v.dock.title, v.dock.lead]) expect(text).toBeTruthy();
    // Nobody has to know what these are (the start option in "off" is the one a person typed).
    const said = [v.title, v.lead, v.short, v.dock.title, v.dock.lead, v.hint, v.waiting, ...v.steps, v.main?.label, ...v.quiet.map((a) => a.label)].join(" ");
    expect(said).not.toMatch(/App[- ]Server|\bHooks?\b|\bCLI\b|winget|\bPATH\b/i);
    expect(said).not.toMatch(/\{\w+\}/);
    expect(new Set(deeds(v)).size).toBe(deeds(v).length);
    // Something that is not done has a way on, except where nothing can be done or it goes on by itself.
    if (!["off", "checking", "installing"].includes(setup)) expect(deeds(v).filter(Boolean).length).toBeGreaterThan(0);
  });

  it("offers these steps, the main one first", () => {
    const table: Record<AgentSetup, [ConnectionDeed | null, ...ConnectionDeed[]]> = {
      off: [null], checking: [null], missing: ["install", "check"], installing: [null], signedOut: ["signIn", "signInCode"],
      otherAccount: ["signIn", "check"], signingIn: ["openPage", "cancel"], failed: ["check", "install", "report"], ready: [null, "openCenter"],
    };
    for (const setup of setups) expect(deeds(view("codex", setup)), setup).toEqual(table[setup]);
    for (const setup of setups) expect(deeds(view("claude", setup)), setup).toEqual({ ...table, signedOut: ["signIn", "check"], signingIn: [null, "cancel"] }[setup]);
  });

  it("shows the way Installieren, Anmelden, Loslegen with what is done", () => {
    const path = (setup: AgentSetup) => view("codex", setup).path?.join(" ") ?? null;
    expect(setups.map(path)).toEqual([null, null, "now todo todo", "now todo todo", "done now todo", "done now todo", "done now todo", "done now todo", "done done done"]);
  });

  it("gives each state its own word and a tone that is never the only sign", () => {
    expect(new Set(setups.map((setup) => view("codex", setup).word)).size).toBe(setups.length);
    expect(setups.map((setup) => view("claude", setup).tone)).toEqual(["off", "busy", "todo", "busy", "todo", "todo", "busy", "bad", "ok"]);
  });

  it("has every text in English as well", () => {
    setLanguage("en");
    for (const agent of agents) for (const setup of setups) {
      const v = view(agent, setup);
      const said = [v.word, v.title, v.lead, v.short, v.dock.title, v.dock.lead, v.hint, v.waiting, ...v.steps, v.main?.label, ...v.quiet.map((a) => a.label)].filter(Boolean).join(" ");
      expect(said, `${agent} ${setup}`).not.toMatch(/[äöüÄÖÜß]|\b(und|nicht|ist|das|dein|Fenster|Anmeldung)\b/);
    }
  });
});

describe("what the state brings along", () => {
  it("names the plan that is needed: any ChatGPT account, a paid Claude account", () => {
    expect(view("codex", "missing").lead).toContain("Ein kostenloses reicht.");
    expect(view("claude", "missing").lead).toContain("bezahltes Claude-Konto");
  });
  it("without Windows' package manager says how to get it instead of a button that cannot work", () => {
    const v = view("codex", "missing", { canInstall: false });
    expect(deeds(v)).toEqual(["check"]);
    expect(v.steps.join(" ")).toContain("App-Installer");
  });
  it("signing in: a page, a page that wants the code, Claude's own window", () => {
    expect(view("codex", "signingIn", { login: { way: "browser", since } }).title).toBe("Melde dich jetzt im Browser an");
    const code = view("codex", "signingIn", { login: { way: "code", code: "7KQM-4XRT", since } });
    expect(code.code).toBe("7KQM-4XRT");
    expect(code.spokenCode).toBe("7, K, Q, M, Strich, 4, X, R, T");
    expect(code.hint).toBe("Nur auf dieser Seite eingeben. Nie in einem Chat oder einer E-Mail.");
    expect(deeds(code)).toEqual(["copyCode", "openPage", "cancel"]);
    // The code has not arrived yet: nothing to copy.
    expect(deeds(view("codex", "signingIn", { login: { way: "code", code: null, since } }))).toEqual(["openPage", "cancel"]);
    expect(view("claude", "signingIn", { login: { way: "window", since } }).title).toBe("Melde dich im Fenster von Claude Code an");
  });
  it("says why it failed, in the interface's language", () => {
    expect(view("codex", "failed", { problem: "Claude Code ist nicht installiert." }).problem).toBe("Grund: Claude Code ist nicht installiert.");
    setLanguage("en");
    expect(view("codex", "failed", { problem: "Claude Code ist nicht installiert." }).problem).toBe("Reason: Claude Code is not installed.");
    // A sign-in that failed leaves its reason beside the button to try again.
    expect(view("codex", "signedOut", { problem: "Claude Code ist nicht installiert." }).problem).toBe("Claude Code is not installed.");
  });
  it("installing: tells about the key the window waits for at its end, and offers nothing that would do nothing", () => {
    const v = view("claude", "installing");
    expect(v.lead).toContain("drück dort eine Taste");
    expect(deeds(v)).toEqual([null]);
  });
  it("failed: a new installation only where Windows can do it", () => {
    expect(deeds(view("codex", "failed", { canInstall: false }))).toEqual(["check", "report"]);
  });
  it("ready: with the plan when it is known", () => {
    expect(view("codex", "ready", {}, { account: { type: "chatgpt", planType: "plus" } }).short).toBe("Angemeldet mit deinem ChatGPT-Konto (Plus). Aufgaben gibst du im KI-Center.");
    expect(view("codex", "ready", {}, { account: { type: "chatgpt", planType: "prolite" } }).short).toContain("(Pro Lite)");
    expect(view("claude", "ready", { version: "2.1.0" }).lead).toBe("Angemeldet mit deinem Claude-Konto.");
    expect(view("claude", "ready", { version: "2.1.0" }).version).toBe("2.1.0");
  });
  it("spells a code letter by letter", () => expect(spelled("A-1")).toBe("A, Strich, 1"));
});

describe("how far an agent is", () => {
  it("is what the host says when it says it", () => {
    for (const setup of setups) {
      const s = state({ setup }, { status: "Verbunden", account: { type: "chatgpt" } });
      expect(agentSetup(s)).toBe(setup);
      expect(agentReady(s)).toBe(setup === "ready");
    }
  });
  it("without `connection` follows the older fields, so nothing changes there", () => {
    const old = (more: Partial<AgentState>) => { const s = { sessions: [], status: "Nicht verbunden", ...more } as AgentState; return [agentSetup(s), agentMark(s).word, agentMark(s).tone]; };
    expect(old({})).toEqual([null, "Nicht verbunden", "off"]);
    expect(old({ connectionId: "previous" })).toEqual(["failed", "Nicht verbunden", "bad"]);
    expect(old({ status: "Verbunden", connectionId: "a", account: { type: "chatgpt" } })).toEqual(["ready", "Verbunden", "ok"]);
    expect(old({ status: "Bereit (pausiert)", connectionId: "a", account: { type: "chatgpt" } })).toEqual(["ready", "Bereit (pausiert)", "ok"]);
    expect(old({ status: "Verbunden", connectionId: "a", account: { type: "apiKey" } })).toEqual(["otherAccount", "Ohne ChatGPT-Anmeldung", "todo"]);
    expect(old({ status: "CLI angemeldet", installed: true, auth: { loggedIn: true, authMethod: "claude.ai" } })).toEqual(["ready", "CLI angemeldet", "ok"]);
    expect(old({ status: "Nicht angemeldet", installed: true, auth: { loggedIn: false, authMethod: "none" } })).toEqual(["signedOut", "Nicht angemeldet", "todo"]);
    expect(old({ status: "Lokale Hooks eingerichtet", installed: false })[0]).toBe("missing");
    expect(old({ limitsBlocked: "agentsOff" })[0]).toBe("off");
  });
  it("on a phone or tablet reads it from the status text alone", () => {
    const words: Record<string, AgentSetup> = { "Nicht installiert": "missing", "Nicht angemeldet": "signedOut", "Anmeldung läuft": "signingIn", "Wird installiert": "installing",
      "Startet nicht": "failed", "Ohne ChatGPT-Anmeldung": "otherAccount", "Verbunden": "ready", "Bereit (pausiert)": "ready", "Lokale Hooks eingerichtet": "ready", "CLI angemeldet": "ready" };
    for (const [status, setup] of Object.entries(words)) expect(agentSetup({ status, sessions: [] }), status).toBe(setup);
    expect(agentReady(undefined)).toBe(false);
  });
  it("never calls a Codex connected that is not ready, and the other way round", () => {
    for (const status of ["Verbunden", "Bereit (pausiert)", "Nicht verbunden", "Nicht angemeldet", "Nicht installiert", "Startet nicht", "Ohne ChatGPT-Anmeldung"])
      expect(agentReady({ status, sessions: [] }), status).toBe(codexConnected(status));
  });
});
