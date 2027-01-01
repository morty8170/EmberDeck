// "Uhrzeit" in the settings (12 or 24 hours) holds wherever a time is said: shown for the Development page, the KI-Center and the limits
// on every card and on a phone, and as one rule for everything else (calendarTime.ts is the one place that writes a time). Component tests (happy-dom); the deck is a fake, agents and tasks are invented.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), nativeAvailable: () => true, subscribe: () => () => undefined, call: vi.fn(async () => undefined) }));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks, useInbox: () => ({ requests: [], notifications: [] }) }));

import { demoAgents } from "../../showcase/demo-agents";
import { FocusCard } from "../development/FocusCard";
import { focusTimer, forgetTimers, takeTimers } from "../kitchenTimer";
import { setLanguage } from "../i18n";
import { ModePage } from "../ModePages";
import { newWidget } from "../profile";
import { AgentOverview } from "../remote/AgentOverview";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { AgentState, Snapshot } from "../types";
import { AgentLimits } from "../widgets/infoDirect";
import { LimitsCard } from "../widgets/LimitsCard";
import { forgetActivity } from "../development/useDevData";
import { AgentCenterDialog } from "./lazyCenter";
import { forgetAll } from "./memory";

const minute = 60_000, ago = (minutes: number) => new Date(Date.now() - minutes * minute).toISOString(), inHours = (hours: number) => Math.floor(Date.now() / 1000) + hours * 3600;
/** Set up, at rest, its limits read a while ago: every line that has a time says it. */
const rests = (more: Partial<AgentState> = {}) => ({ status: "Verbunden", installed: true, connection: { setup: "ready", canInstall: true, problem: null }, auth: { loggedIn: true, authMethod: "claude.ai" }, limitsAt: ago(50),
  limits: { rateLimits: { primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: inHours(1) }, secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: inHours(30) } } },
  sessions: [{ id: "a", title: "Messwerte behalten", cwd: "C:\\Projekte\\Rezeptbuch", status: "completed", owned: true, headless: true, startedAt: ago(41), updatedAt: ago(27) }], ...more }) as unknown as AgentState;
const spans = [{ agent: "claude", state: "working", from: ago(41), to: ago(27), session: "a", end: "done" }, { agent: "codex", state: "working", from: ago(20), to: ago(10), session: "a", end: "done" }];

function deck(clock24: boolean | undefined, snapshot: object = { codex: rests(), claude: rests() }) {
  forgetActivity(); forgetAll(); localStorage.clear();
  fakeDeck.reset({ snapshot: { ...emptySnapshot, agentActivity: 1, ...snapshot } as unknown as Snapshot });
  fakeDeck.profile.settings.clock24 = clock24;
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "agents.activity" ? { since: ago(120), spans } : method === "agents.session" ? { turns: [], more: false } : undefined);
}
/** Every time that is written, heard or shown on hovering, with what follows it. */
function times(): string[] {
  const said = [...document.querySelectorAll<HTMLElement>("body *")].flatMap((el) => [el.getAttribute("aria-label"), el.title, ...[...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent)]);
  return said.flatMap((text) => text?.match(/\d{1,2}:\d{2}(?:[\s\u202f]?[AP]M)?/g) ?? []);
}
const places: [string, () => ReactNode, (() => Promise<unknown>)?][] = [
  ["the Development page", () => <ModePage mode="development" onOpen={() => undefined} />],
  ["the KI-Center", () => <AgentCenterDialog start={undefined} onClose={() => undefined} onRequest={() => undefined} />, async () => {
    await click(document.querySelector<HTMLElement>(".ki-task")!); await settle();
    await click([...document.querySelectorAll<HTMLElement>(".ki-round")].find((button) => /Einzelheiten|details/i.test(button.getAttribute("aria-label") ?? ""))!); await settle();
    expect(document.querySelector(".ki-facts")).not.toBeNull();
  }],
  ["its limits", () => <AgentCenterDialog start="claude" onClose={() => undefined} onRequest={() => undefined} />, async () => { await click(document.querySelector<HTMLElement>(".ki-limits")!); await settle(); }],
  ["the limits' card", () => <LimitsCard widget={newWidget("limits")} />],
  ["the agents' card of a phone", () => <AgentOverview provider="claude" state={rests()} />],
  ["the limits' sheet of a phone", () => <AgentLimits provider="codex" />],
];

beforeEach(() => setLanguage("de"));
afterEach(() => { cleanup(); forgetTimers(); setLanguage("de"); });

describe.each(places)("%s", (_name, place, open) => {
  const seen = async (clock24: boolean | undefined) => { deck(clock24); await render(place()); await settle(); await act(async () => { await new Promise((done) => setTimeout(done, 30)); }); await open?.(); return times(); };
  it("says AM and PM where the person has chosen 12 hours, in German too", async () => {
    const said = await seen(false);
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((time) => !/ [AP]M$/.test(time))).toEqual([]);
  });
  it("has 24 hours otherwise, in English too", async () => {
    setLanguage("en");
    const said = await seen(undefined);
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((time) => /[AP]M$/.test(time))).toEqual([]);
  });
});

it("the focus timer says until when", async () => {
  for (const [clock24, until] of [[false, "Bis 3:05 PM, "], [undefined, "Bis 15:05, "]] as const) {
    deck(clock24);
    const now = new Date(2026, 11, 31, 14, 40).getTime();
    takeTimers({ now, timers: { [focusTimer]: { duration: 1500, end: now + 25 * minute, remaining: 1500, dndSet: true } } });
    await render(<FocusCard />);
    expect(document.querySelector(".dev-card-name small")!.textContent).toBe(`${until}Meldungen bleiben stumm`);
    cleanup();
  }
});

it("nothing in the program writes a time of day on its own", () => {
  // Allowed: the clock's own texts, and whole hours in the settings (hourLabel), which follow the same choice.
  const allowed = [join("clock", "clockTime.ts"), "numberFormat.ts"], source = join(__dirname, "..");
  const files = (readdirSync(source, { recursive: true }) as string[]).filter((name) => /\.tsx?$/.test(name) && !name.includes(".test.") && !/^(test|locales)[\\/]/.test(name) && !allowed.includes(name));
  expect(files.length).toBeGreaterThan(300);
  expect(files.filter((name) => /toLocaleTimeString|timeStyle/.test(readFileSync(join(source, name), "utf8")))).toEqual([]);
  // (The demo agents are there for the showcase; nothing here depends on them.)
  expect(demoAgents("de").claude.sessions.length).toBeGreaterThan(0);
});
