// Component test (happy-dom): the fixed Development view asks the host for agent data while it is shown, marks old
// limits with their time like the KI-Center and the widgets, and names open approvals in correct English. The deck is
// the fake from test/fakeDeck; the bridge is replaced, nothing reaches WebView2. Sessions and requests are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PendingRequest, Snapshot } from "./types";

const host = vi.hoisted(() => ({ calls: [] as [string, unknown][], requests: [] as PendingRequest[] }));
vi.mock("./bridge", async (original) => ({
  ...(await original<typeof import("./bridge")>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  call: vi.fn(async (method: string, args: unknown) => { host.calls.push([method, args]); return undefined; }),
}));
vi.mock("./DeckContext", async (original) => ({
  ...(await original<object>()),
  ...(await import("./test/fakeDeck")).fakeDeckHooks,
  useInbox: () => ({ requests: host.requests, notifications: [] }),
}));

import { fakeDeck } from "./test/fakeDeck";
import { emptySnapshot } from "./snapshotStore";
import { ModePage } from "./ModePages";
import { setLanguage } from "./i18n";
import { cleanup, click, render } from "./test/dom";
import { openSettingsEvent } from "./IntegrationGuide";

const request = (key: string): PendingRequest => ({ key, agent: "Codex", connectionId: "c1", sessionId: "s1", project: "demo", method: "item/commandExecution/requestApproval", payload: {}, choices: ["accept", "decline"], createdAt: new Date().toISOString(), stale: false });
const limits = { rateLimits: { primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: Math.floor(Date.now() / 1000) + 3600 }, secondary: { usedPercent: 12, windowDurationMins: 10080, resetsAt: Math.floor(Date.now() / 1000) + 86_400 } } };
function snapshotWith(codexLimitsAgoMs: number): Snapshot {
  return {
    ...emptySnapshot,
    codex: { status: "Verbunden", sessions: [], limits, limitsAt: new Date(Date.now() - codexLimitsAgoMs).toISOString() },
    claude: { status: "Verbunden", sessions: [], limits, limitsAt: new Date().toISOString() },
  } as Snapshot;
}
const card = (name: string) => document.querySelector<HTMLElement>(`.agent-card[aria-label="${name}"]`)!;

beforeEach(() => { host.calls = []; host.requests = []; });
afterEach(() => { cleanup(); setLanguage("de"); });

describe("development view", () => {
  it("asks the host for agent data while it is shown", async () => {
    fakeDeck.reset({ snapshot: snapshotWith(0) });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(host.calls).toContainEqual(["demand.set", { topic: "agents", enabled: true }]);
  });

  it.each(["primary", "secondary"])("shows the single Pro week from %s without inventing a five-hour budget", async (slot) => {
    const snapshot = snapshotWith(0);
    snapshot.codex.limits = { rateLimits: { planType: "pro", [slot]: limits.rateLimits.secondary } };
    fakeDeck.reset({ snapshot });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    const codex = card("Codex");
    expect(codex.textContent).toContain("Codex · Pro");
    expect(codex.querySelectorAll(".limit-gauge")).toHaveLength(1);
    expect(codex.querySelector(".limit-label")?.textContent).toBe("Woche");
    expect(codex.textContent).not.toContain("5 Std.");
  });

  it("keeps a real short window when the server also sends it for a Pro account", async () => {
    const snapshot = snapshotWith(0);
    snapshot.codex.account = { type: "chatgpt", planType: "pro" };
    fakeDeck.reset({ snapshot });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(card("Codex").querySelectorAll(".limit-gauge")).toHaveLength(2);
    expect(card("Codex").textContent).toContain("5 Std.");
    expect(card("Codex").querySelectorAll(".limit-gauge.forecast-ok")).toHaveLength(2);
  });

  it("offers the opt-in from Development and explains a blocked test copy without promising a refresh", async () => {
    const snapshot = snapshotWith(0);
    snapshot.claude = { status: "CLI angemeldet", sessions: [], installed: true, auth: { loggedIn: true, authMethod: "claude.ai" } };
    fakeDeck.reset({ snapshot });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    const opened: string[] = [];
    const listener = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listener);
    try { await click(card("Claude Code").querySelector(".agent-limit-info button")!); }
    finally { window.removeEventListener(openSettingsEvent, listener); }
    expect(opened).toEqual(["agents"]);
    cleanup();
    snapshot.claude.limitsBlocked = "testCopy";
    fakeDeck.reset({ snapshot });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(card("Claude Code").querySelector(".agent-limit-info")?.textContent).toContain("Testkopie");
    expect(card("Claude Code").querySelector(".agent-limit-info button")).toBeNull();
  });

  it("dims old limits and shows their time, current ones stay as they are", async () => {
    fakeDeck.reset({ snapshot: snapshotWith(20 * 60_000) });
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    const codex = card("Codex").querySelector(".agent-card-limits")!;
    expect(codex.classList.contains("stale")).toBe(true);
    expect(codex.querySelector(".limits-age")?.textContent).toMatch(/^Stand \d{2}:\d{2}$/);
    const claude = card("Claude Code").querySelector(".agent-card-limits")!;
    expect(claude.classList.contains("stale")).toBe(false);
    expect(claude.querySelector(".limits-age")).toBeNull();
  });

  it("names one and several open approvals with their own texts", async () => {
    setLanguage("en");
    fakeDeck.reset({ snapshot: snapshotWith(0) });
    host.requests = [request("a")];
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(card("Codex").querySelector(".primary-button")?.textContent).toBe("1 approval open");
    cleanup();
    host.requests = [request("a"), request("b")];
    await render(<ModePage mode="development" onOpen={() => undefined} />);
    expect(card("Codex").querySelector(".primary-button")?.textContent).toBe("2 approvals open");
  });
});
