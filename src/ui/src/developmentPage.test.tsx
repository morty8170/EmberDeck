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
import { cleanup, render } from "./test/dom";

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
