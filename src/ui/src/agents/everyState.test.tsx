// Every state of Codex and Claude Code in every place that names one (happy-dom, no host): the settings card, the mark of
// the KI-Center's list, the Development page, the limits card and the agent's own card on the PC, the line in Hilfe & Info,
// and the cards of a phone or tablet, which knows the host's status text alone. None of them may say that an agent works
// that does not, nor hide a known reason behind "Keine Daten". Each state comes as the host sends it (AgentConnection.cs);
// a sign-in read before a check failed stays in `auth` and must fool nobody.
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { AgentSettings } from "../AgentSettings";
import { limitsMissing } from "../agentLimits";
import { agentMark } from "../agentStatus";
import { ModePage } from "../ModePages";
import { newWidget } from "../profile";
import { HelpPanel } from "../onboarding/HelpPanel";
import { shortName } from "../development/now";
import { AgentOverview, AgentUnset, agentUnset, type AgentOnDevice } from "../remote/AgentOverview";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { AgentSetup, AgentState } from "../types";
import { AgentWidget, LimitsWidget } from "../widgets/Agents";
import { AgentState as StateLine } from "./AgentState";
import type { AgentName } from "./connection";

const readyTexts: Record<AgentName, string[]> = { codex: ["Verbunden", "Bereit (pausiert)"], claude: ["CLI angemeldet", "Lokale Hooks eingerichtet"] };
/** What the host sends for each state: its one line, and what a word of the interface must then say. */
const notReady: [setup: AgentSetup, status: string, says: string][] = [
  ["off", "Nicht verbunden", "Ausgeschaltet"], ["checking", "Nicht verbunden", "Wird geprüft"], ["missing", "Nicht installiert", "Nicht installiert"], ["installing", "Wird installiert", "Wird installiert"],
  ["signedOut", "Nicht angemeldet", "Nicht angemeldet"], ["otherAccount", "Ohne ChatGPT-Anmeldung", "Ohne ChatGPT-Anmeldung"], ["signingIn", "Anmeldung läuft", "Anmeldung läuft"],
  ["failed", "Startet nicht", "Startet nicht"], ["failed", "Nicht verbunden", "Nicht verbunden"],
];
const looksReady = /\bBereit\b|(?<!Nicht )\b[Vv]erbunden\b|Angemeldet mit|CLI angemeldet|Lokale Hooks/;
const agents: AgentName[] = ["codex", "claude"], names = { codex: "Codex", claude: "Claude Code" };

const onPc = (agent: AgentName, setup: AgentSetup, status: string): AgentState => ({
  status, sessions: [], installed: !["missing", "installing"].includes(setup), connection: { setup, canInstall: true },
  ...(agent === "codex" ? { connectionId: "c1", account: setup === "otherAccount" ? { type: "apiKey" } : { type: "chatgpt", planType: "plus" } } : { auth: { loggedIn: true, authMethod: "claude.ai" }, observationEnabled: true }),
});
/** The same as RemoteProjection passes it on: status, whether it is installed, counts. */
const onDevice = (status: string, installed = true) => ({ status, installed, sessions: [], sessionCount: 0, activeCount: 0, waitingCount: 0 }) as unknown as AgentOnDevice;
const start = (agent: AgentName, state: AgentState) => fakeDeck.reset({ snapshot: { ...emptySnapshot, [agent]: state } });
const text = (selector: string) => { const found = document.querySelector(selector); expect(found, selector).not.toBeNull(); return found!.textContent!.replace(/\s+/g, " "); };
const tone = (selector: string) => document.querySelector(selector)?.getAttribute("data-tone");

/** Each place on the PC: draws it and gives the text of the part about this agent. */
const places: Record<string, (agent: AgentName) => Promise<string>> = {
  "settings card": async (agent) => { await render(<AgentSettings />); return text(`.agent-connect-card:nth-child(${agent === "codex" ? 1 : 2})`); },
  "list of the KI-Center": async (agent) => { await render(<StateLine agent={agent} />); return text(".agent-state"); },
  "limits card": async (agent) => { await render(<LimitsWidget widget={{ ...newWidget("limits"), config: { limitsAgent: agent } }} />); return text(".empty-state"); },
  "agent's card": async (agent) => { await render(<AgentWidget widget={{ ...newWidget("agents"), config: { agent } }} />); return text(".dev-card"); },
  "Hilfe & Info": async (agent) => {
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />);
    return [...document.querySelectorAll(".help-checks > div")].find((row) => row.querySelector("strong")?.textContent === names[agent])!.textContent!;
  },
};

afterEach(cleanup);

describe.each(agents)("%s on the PC", (agent) => {
  const mine = notReady.filter(([setup, status]) => agent === "codex" || (setup !== "otherAccount" && !(setup === "failed" && status === "Nicht verbunden")));
  it.each(mine)("%s (%s) says „%s“ in every place, never that it works or that there is no data", async (setup, status, says) => {
    for (const [place, show] of Object.entries(places)) {
      start(agent, onPc(agent, setup, status));
      const said = await show(agent);
      expect(said, place).toContain(says);
      expect(said, place).not.toMatch(looksReady);
      expect(said, place).not.toContain("Keine Daten");
      cleanup();
    }
  });

  it.each(readyTexts[agent])("ready (%s) looks ready in every place", async (status) => {
    for (const [place, show] of Object.entries(places)) {
      start(agent, onPc(agent, "ready", status));
      const said = await show(agent);
      if (place !== "limits card") expect(said, place).toMatch(/Bereit|Verbunden/);
      expect(said, place).not.toMatch(/Einrichten|Nicht (angemeldet|installiert|verbunden)|Startet nicht/);
      cleanup();
    }
  });

  it("a failure looks like a warning, also when it was signed in before", async () => {
    const failed = onPc(agent, "failed", "Startet nicht");
    start(agent, failed);
    await places["settings card"](agent);
    expect(tone(`.agent-connect-card:nth-child(${agent === "codex" ? 1 : 2}) .agent-state`)).toBe("bad");
    cleanup();
    await places["agent's card"](agent);
    expect(tone(".dev-card .agent-state")).toBe("bad");
    cleanup();
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(tone(`.dev-now[aria-label="${shortName[agent]}"] .agent-state`)).toBe("bad");
    cleanup();
    await places["Hilfe & Info"](agent);
    expect([...document.querySelectorAll(".help-checks > div")].find((row) => row.querySelector("strong")?.textContent === names[agent])!.querySelector("svg")!.classList.contains("state-warn")).toBe(true);
    expect(agentMark(failed).tone).toBe("bad");
  });
});

describe.each(agents)("%s on the Development page", (agent) => {
  const page = async (setup: AgentSetup, status: string) => { start(agent, onPc(agent, setup, status)); await render(<ModePage mode="development" onOpen={() => undefined} />); return document.querySelector(`.dev-now[aria-label="${shortName[agent]}"]`)?.textContent ?? null; };
  it.each(notReady.filter(([setup]) => setup !== "failed" && (agent === "codex" || setup !== "otherAccount")))("%s (%s) takes no room, and nothing claims that it works", async (setup, status) => {
    expect(await page(setup, status)).toBeNull();
    expect(document.querySelector(".dev-page")!.textContent).not.toMatch(looksReady);
  });
  it.each(readyTexts[agent])("ready (%s) has its card", async (status) => {
    // (Claude's conversations elsewhere are shown here; of Codex nobody knows them.)
    expect(await page("ready", status)).toMatch(agent === "codex" ? /Bereit.*In\u00a0EmberDeck läuft nichts/ : /Bereit.*Gerade läuft nichts/);
  });
});

describe.each(agents)("%s on a phone or tablet, from the status text alone", (agent) => {
  const texts = [...new Set(notReady.map(([, status]) => status))];
  it.each(texts)("„%s“ is what the card and the limits say", async (status) => {
    const state = onDevice(status, status !== "Nicht installiert");
    expect(agentUnset(agent, state)).toBe(true);
    await render(<AgentUnset provider={agent} state={state} />);
    const said = text(".device-empty");
    expect(said).toContain(`${shortName[agent]}: ${status}`);
    // Never an empty box: what it is, or where the way there is.
    expect(said).toMatch(/am PC/);
    expect(said).not.toMatch(looksReady);
    expect(limitsMissing(agent, onDevice(status))?.text).toBe(status);
  });
  it.each(readyTexts[agent])("„%s“ works; without limits yet there are no data", async (status) => {
    expect(agentUnset(agent, onDevice(status))).toBe(false);
    await render(<AgentOverview provider={agent} state={onDevice(status)} />);
    expect(text(".agent-overview")).toContain("Nutzungslimits: Keine Daten");
    expect(text(".agent-now strong")).toBe(status === "Lokale Hooks eingerichtet" ? "Gerade läuft nichts" : "In EmberDeck läuft nichts");
  });
  it("what is still known of it stays: its limits, a task that runs", () => {
    const limits = { rateLimits: { primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: 1 } } };
    expect(agentUnset(agent, { ...onDevice("Nicht angemeldet"), limits } as unknown as AgentOnDevice)).toBe(false);
    expect(agentUnset(agent, { ...onDevice("Nicht verbunden"), activeCount: 1 } as AgentOnDevice)).toBe(false);
  });
});
