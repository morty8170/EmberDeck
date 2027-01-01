// Component tests (happy-dom, no host) of the switches for Claude Code in the settings: what each asks of the host, that
// the approvals ask once more before they go on, what hangs below "Gespräche hier zeigen", and when the limits were read.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { AgentSettings } from "../AgentSettings";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { AgentState } from "../types";
import { limitsReadAt } from "./ClaudeOptions";
import { openClaudeSwitch } from "./open";

const claude = (more: Partial<AgentState> = {}): AgentState => ({ status: "Lokale Hooks eingerichtet", sessions: [], installed: true, connection: { setup: "ready" }, observationEnabled: true, ...more });
const start = (more: Partial<AgentState> = {}) => fakeDeck.reset({ snapshot: { ...emptySnapshot, claude: claude(more) } });
const become = (more: Partial<AgentState>) => act(async () => { fakeDeck.actions.patchSnapshot({ claude: claude(more) }); });
const switchOf = (name: string) => getByRole("switch", name) as HTMLInputElement;
const calls = () => fakeDeck.actions.run.mock.calls.map(([method, args]) => [method, args]);

beforeEach(() => start());
afterEach(cleanup);

describe("Claude im Terminal und im Editor", () => {
  it("shows the conversations with one switch, and says plainly what follows", async () => {
    start({ observationEnabled: false });
    fakeDeck.actions.run.mockResolvedValue({ preservedStatusLine: true });
    await render(<AgentSettings />);
    expect(switchOf("Bei jeder Antwort melden").disabled).toBe(true);
    expect(switchOf("Freigaben hier beantworten").disabled).toBe(true);
    await click(switchOf("Gespräche hier zeigen"));
    expect(calls()).toEqual([["claude.observe", { enabled: true }]]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("Deine eigene Statuszeile bleibt"));
    await become({ observationEnabled: true });
    expect(switchOf("Bei jeder Antwort melden").disabled).toBe(false);
    await click(switchOf("Bei jeder Antwort melden"));
    expect(fakeDeck.profile.settings.claudeTurnNotices).toBe(true);
    await click(switchOf("Gespräche hier zeigen"));
    expect(calls().at(-1)).toEqual(["claude.observe", { enabled: false }]);
  });

  it("is shown, marked and under the keyboard for whoever was sent to it, once", async () => {
    vi.useFakeTimers();
    try {
      start({ observationEnabled: false });
      openClaudeSwitch();
      await render(<AgentSettings />);
      await act(async () => { vi.advanceTimersByTime(100); });
      expect(document.activeElement).toBe(switchOf("Gespräche hier zeigen"));
      expect(document.querySelector(".search-hit")!.textContent).toContain("Gespräche hier zeigen");
      cleanup();
      await render(<AgentSettings />);
      await act(async () => { vi.advanceTimersByTime(3000); });
      expect(document.activeElement).toBe(document.body);
      expect(document.querySelector(".search-hit")).toBeNull();
    } finally { vi.useRealTimers(); }
  });

  it("cannot be switched on without Claude Code, but always off", async () => {
    start({ observationEnabled: false, connection: { setup: "missing" } });
    await render(<AgentSettings />);
    expect(switchOf("Gespräche hier zeigen").disabled).toBe(true);
    expect(document.body.textContent).toContain("Geht, sobald Claude Code auf diesem PC ist.");
    await become({ connection: { setup: "missing" } });
    expect(switchOf("Gespräche hier zeigen").disabled).toBe(false);
  });

  it("asks once more before approvals are answered here; the quiet answer has the focus", async () => {
    fakeDeck.actions.run.mockResolvedValue({});
    await render(<AgentSettings />);
    await click(switchOf("Freigaben hier beantworten"));
    expect(calls()).toEqual([]);
    expect(getByRole("alertdialog", "Freigaben hier beantworten?").textContent).toContain("Wer vor dem Display steht");
    expect(document.activeElement).toBe(getByRole("button", "Abbrechen"));
    await click(getByRole("button", "Abbrechen"));
    expect(queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(switchOf("Freigaben hier beantworten"));
    expect(calls()).toEqual([]);
    await click(switchOf("Freigaben hier beantworten"));
    await click(getByRole("button", "Einschalten"));
    expect(calls()).toEqual([["claude.approvals", { enabled: true }]]);
    // Off works at once.
    await become({ approvalsEnabled: true });
    await click(switchOf("Freigaben hier beantworten"));
    expect(calls().at(-1)).toEqual(["claude.approvals", { enabled: false }]);
    expect(queryByRole("alertdialog")).toBeNull();
  });
});

describe("Limits von Claude", () => {
  const limitsAt = new Date().toISOString();
  it("say when they were read and read them again on request, once at a time", async () => {
    start({ limitsAt });
    let finish = () => {};
    fakeDeck.actions.run.mockImplementation(() => new Promise((done) => { finish = () => done(true); }));
    await render(<AgentSettings />);
    expect(document.querySelector(".claude-limits-status")!.textContent).toMatch(/^Zuletzt gelesen um \d\d:\d\d\.$/);
    const refresh = getByRole("button", "Jetzt aktualisieren");
    await click(refresh);
    await click(refresh);
    expect(calls()).toEqual([["agents.refresh", undefined]]);
    await act(async () => finish());
    expect(refresh.getAttribute("aria-busy")).toBeNull();
  });
  it("name the day when that was not today, and offer no refresh that cannot work", async () => {
    expect(limitsReadAt("2026-12-30T12:00:00Z", false, Date.parse("2026-12-31T12:00:00Z"))).toMatch(/^Zuletzt gelesen am 30\.12\. um \d\d:\d\d\.$/);
    expect(limitsReadAt(undefined, false)).toBeNull();
    start({ connection: { setup: "signedOut" }, auth: { loggedIn: false, authMethod: "none" } });
    await render(<AgentSettings />);
    expect(document.querySelector(".claude-limits-status")!.textContent).toBe("In Claude Code anmelden.");
    expect(allByRole("button").map((b) => b.textContent)).not.toContain("Jetzt aktualisieren");
  });
});
