// The state of Codex and Claude Code in "Hilfe & Info" (happy-dom, no host). After the start check EmberDeck pauses an idle
// Codex app server ("Bereit (pausiert)"); the KI-Center shows that as ready, while Hilfe & Info only counted "Verbunden"
// and said "Nicht verbunden". Both now follow one rule (agentStatus.ts). Fixtures are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, render } from "../test/dom";
import { emptySnapshot } from "../snapshotStore";
import type { AgentConnection } from "../types";
import { codexConnected } from "../agentStatus";
import { defaultProfile } from "../profile";
import { HelpPanel } from "./HelpPanel";
import { capabilitiesFrom } from "./presets";

const codexRow = () => [...document.querySelectorAll(".help-checks > div")].find((row) => row.querySelector("strong")?.textContent === "Codex")!;
const withConnection = (codex: AgentConnection, claude: AgentConnection) => fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status: "", sessions: [], connection: codex }, claude: { status: "", sessions: [], connection: claude } } });
const withCodex = (status: string) => fakeDeck.reset({ snapshot: { ...emptySnapshot, codex: { status, sessions: [] } } });

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("Codex status", () => {
  it("counts a paused Codex as connected, like a running one, and nothing else", () => {
    expect(codexConnected("Verbunden")).toBe(true);
    expect(codexConnected("Bereit (pausiert)")).toBe(true);
    expect(codexConnected("Nicht verbunden")).toBe(false);
    expect(codexConnected(undefined)).toBe(false);
    const snapshot = { ...emptySnapshot, codex: { status: "Bereit (pausiert)", sessions: [] } };
    expect(capabilitiesFrom(snapshot, defaultProfile().settings).has("codex")).toBe(true);
  });

  it("shows a paused Codex as ready in Hilfe & Info instead of not connected", async () => {
    withCodex("Bereit (pausiert)");
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />);
    const row = codexRow();
    expect(row.querySelector("svg")?.getAttribute("aria-label")).toBe("in Ordnung");
    expect(row.textContent).toContain("Bereit (pausiert)");
    expect(row.textContent).not.toContain("Nicht verbunden");
    // No "Einrichten" button for a working Codex.
    expect(row.querySelector("button")).toBeNull();
  });

  it("names what is missing for each agent and leads to the one place that solves it", async () => {
    withConnection({ setup: "signedOut" }, { setup: "failed", problem: "Claude wurde ohne Ergebnis beendet." });
    const onOpenTab = vi.fn(), row = (name: string) => [...document.querySelectorAll(".help-checks > div")].find((el) => el.querySelector("strong")?.textContent === name)!;
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={onOpenTab} />);
    expect(row("Codex").querySelector("span")?.textContent).toBe("Nicht angemeldet. Optional, für Aufgaben im KI-Center.");
    expect(row("Claude Code").querySelector("span")?.textContent).toBe("Claude wurde ohne Ergebnis beendet.");
    expect(row("Claude Code").querySelector("svg")?.getAttribute("aria-label")).toBe("Problem");
    for (const name of ["Codex", "Claude Code"]) await click(row(name).querySelector("button")!);
    expect(onOpenTab.mock.calls).toEqual([["agents"], ["agents"]]);
    cleanup();
    withConnection({ setup: "ready" }, { setup: "ready" });
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />);
    for (const name of ["Codex", "Claude Code"]) expect([row(name).querySelector("span")?.textContent, row(name).querySelector("button")]).toEqual(["Bereit.", null]);
  });

  it("still says so when Codex is not there and nobody knows why (an older host)", async () => {
    withCodex("Nicht verbunden");
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />);
    expect(codexRow().querySelector("svg")?.getAttribute("aria-label")).toBe("nicht eingerichtet");
    expect(codexRow().textContent).toContain("Nicht verbunden. Optional, für Aufgaben im KI-Center.");
  });
});
