// Component tests (happy-dom, no host): Discord 1581469578171646049, "Claude limits no longer refresh by themselves since
// 0.26.0 (opt-in, no hint)". The refresh stays off by default (each probe costs tokens of the Claude plan); profiles from
// before get a one-time card, and the limit widget and the KI-Center say "automatische Aktualisierung aus" with the way
// to switch it on. Fixtures are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { claudeProbeStatus } from "./agentLimits";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, queryByRole, render } from "./test/dom";
import { emptySnapshot } from "./snapshotStore";
import { defaultProfile, newWidget } from "./profile";
import { ClaudeLimitsCard, useClaudeLimitsNotice } from "./shell/ClaudeLimitsNotice";
import { LimitsWidget } from "./widgets/Agents";
import { AgentCenterDialog } from "./agents/lazyCenter";
import { openSettingsEvent } from "./IntegrationGuide";
import { useProfile } from "./DeckContext";
import type { Profile, Snapshot } from "./types";

const limitsAt = new Date(Date.now() - 45 * 60_000).toISOString();
const limits = { rateLimits: { primary: { usedPercent: 21, windowDurationMins: 300, resetsAt: Math.floor(Date.now() / 1000) + 3600 } } };
const snapshot = (claude: Partial<Snapshot["claude"]> = {}): Snapshot => ({ ...emptySnapshot,
  claude: { status: "CLI angemeldet", sessions: [], installed: true, auth: { loggedIn: true, authMethod: "claude.ai" }, limitsAt, ...claude } });
const profileWith = (change: (p: Profile) => void) => { const p = defaultProfile(); change(p); return p; };
const marked = () => profileWith((p) => { p.settings.onboarding = { setup: "done", claudeLimitsNotice: true }; });

function Notice({ free = true }: { free?: boolean }) {
  const notice = useClaudeLimitsNotice(useProfile().settings, free);
  return notice.notice ? <ClaudeLimitsCard onKeep={notice.keep} onEnable={notice.enable} /> : null;
}
const card = () => queryByRole("region", "Claude-Limits");
const center = <AgentCenterDialog start="claude" onClose={vi.fn()} onRequest={vi.fn()} />;
/** The KI-Center has the limits behind the line below every page of Claude. */
const openLimits = () => click(document.querySelector(".ki-limits")!);

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);

describe("one-time card after the update", () => {
  it("comes for a marked profile once Claude Code is signed in, and switches the refresh on", async () => {
    fakeDeck.reset({ profile: marked(), snapshot: snapshot() });
    await render(<Notice />);
    expect(card()?.textContent).toContain("Claude-Limits aktualisieren sich nicht mehr von selbst");
    await click(getByRole("button", "Automatisch aktualisieren"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBe(true);
    expect(fakeDeck.profile.settings.onboarding?.claudeLimitsNotice).toBeUndefined();
    expect(card()).toBeNull();
  });

  it("goes for good with „Aus lassen“ and leaves the refresh off", async () => {
    fakeDeck.reset({ profile: marked(), snapshot: snapshot() });
    await render(<Notice />);
    await click(getByRole("button", "Aus lassen"));
    expect(fakeDeck.profile.settings.claudeLimitsAuto).toBeUndefined();
    expect(fakeDeck.profile.settings.onboarding?.claudeLimitsNotice).toBeUndefined();
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("Einstellungen → KI-Agenten"));
    expect(card()).toBeNull();
  });

  it("waits while Claude Code is not signed in or another card is shown, and never comes unmarked", async () => {
    fakeDeck.reset({ profile: marked(), snapshot: snapshot({ auth: { loggedIn: false, authMethod: "none" } }) });
    await render(<Notice />);
    expect(card()).toBeNull();
    cleanup();
    fakeDeck.reset({ profile: marked(), snapshot: snapshot() });
    await render(<Notice free={false} />);
    expect(card()).toBeNull();
    cleanup();
    fakeDeck.reset({ snapshot: snapshot() });
    await render(<Notice />);
    expect(card()).toBeNull();
  });

  it("is dropped when the refresh was switched on elsewhere first", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.onboarding = { setup: "done", claudeLimitsNotice: true }; p.settings.claudeLimitsAuto = true; }), snapshot: snapshot() });
    await render(<Notice />);
    expect(card()).toBeNull();
    expect(fakeDeck.profile.settings.onboarding?.claudeLimitsNotice).toBeUndefined();
  });
});

describe("where the limits are shown", () => {
  it("disables paid requests in test copies and names the reason in the AI Center", async () => {
    fakeDeck.reset({ snapshot: snapshot({ limitsBlocked: "testCopy" }), profile: marked() });
    await render(<><Notice />{center}</>);
    expect(card()).toBeNull();
    await openLimits();
    expect(document.querySelector(".claude-limits-status")?.textContent).toContain("Testkopie");
    expect((getByRole("switch", "Limits von selbst aktualisieren") as HTMLInputElement).disabled).toBe(true);
  });

  it("explains a completed probe without usage data even after automatic refresh was enabled", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.claudeLimitsAuto = true; }), snapshot: snapshot({ limitsProbeEmpty: true }) });
    await render(center);
    await openLimits();
    expect(document.querySelector(".claude-limits-status")?.textContent).toContain("keine Limitdaten");
    expect(claudeProbeStatus({ status: "", sessions: [], limitsProbeError: "timeout" })).toBe("Claude hat nicht rechtzeitig geantwortet.");
    expect(claudeProbeStatus({ status: "", sessions: [], limitsProbeError: "failed" })).toBe("Die Limits ließen sich nicht abfragen.");
    expect(claudeProbeStatus({ status: "", sessions: [], limitsProbeEmpty: false, limitsProbeError: null })).toBeNull();
  });

  const limitsWidget = newWidget("limits", 0, 0);
  it("the limit widget says the refresh is off and leads to the switch in the settings", async () => {
    fakeDeck.reset({ snapshot: snapshot({ limits }) });
    const asked: unknown[] = [];
    const listener = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listener);
    try {
      await render(<LimitsWidget widget={limitsWidget} />);
      const note = document.querySelector<HTMLButtonElement>(".limits-auto-note")!;
      expect(note.querySelector(".limits-note-long")!.textContent).toMatch(/^Stand \d\d:\d\d · automatische Aktualisierung aus$/);
      expect(note.getAttribute("aria-label")).toMatch(/automatische Aktualisierung aus\. In den Einstellungen einschalten$/);
      await click(note);
      expect(asked).toEqual(["agents"]);
    } finally {
      window.removeEventListener(openSettingsEvent, listener);
    }
  });

  it("the limit widget says nothing while the refresh is on or without Claude Code", async () => {
    fakeDeck.reset({ profile: profileWith((p) => { p.settings.claudeLimitsAuto = true; }), snapshot: snapshot() });
    await render(<LimitsWidget widget={limitsWidget} />);
    expect(document.querySelector(".limits-auto-note")).toBeNull();
    cleanup();
    fakeDeck.reset({ snapshot: snapshot({ installed: false }) });
    await render(<LimitsWidget widget={limitsWidget} />);
    expect(document.querySelector(".limits-auto-note")).toBeNull();
  });

  it("the KI-Center shows when the limits were read, above the switch for refreshing them, on or off", async () => {
    fakeDeck.reset({ snapshot: snapshot() });
    await render(center);
    await openLimits();
    const status = document.querySelector(".claude-limits-status")!;
    expect(status.textContent).toMatch(/^Zuletzt gelesen (am \d\d\.\d\d\. )?um \d\d:\d\d\.$/);
    expect(status.parentElement!.nextElementSibling?.querySelector('[role="switch"]')?.getAttribute("aria-label")).toBe("Limits von selbst aktualisieren");
    await click(getByRole("switch", "Limits von selbst aktualisieren"));
    expect(document.querySelector(".claude-limits-status")!.textContent).toContain("Zuletzt gelesen");
  });
});
