// Agent limits and context: one freshness rule for the KI-Center and the widgets, and the Codex context use from the
// latest call instead of the thread total.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codexContextTokens, limitsFreshness, limitsStaleAfterMs } from "./agentLimits";

describe("agent limits freshness", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  it("uses a threshold that fits each provider's update interval", () => {
    // Until now the KI-Center called Claude limits from the 15-minute probe stale after 3 minutes.
    expect(limitsStaleAfterMs("claude")).toBeGreaterThan(15 * 60_000);
    expect(limitsFreshness("claude", ago(10), now).stale).toBe(false);
    expect(limitsFreshness("claude", ago(25), now).stale).toBe(true);
    expect(limitsFreshness("codex", ago(2), now).stale).toBe(false);
    expect(limitsFreshness("codex", ago(10), now).stale).toBe(true);
    expect(limitsFreshness("codex", ago(10), now).at).toBeTruthy();
  });
  it("treats missing or broken times as missing data", () => {
    expect(limitsFreshness("claude", undefined, now)).toEqual({ stale: true });
    expect(limitsFreshness("codex", "not a date", now)).toEqual({ stale: true });
  });
  it("is used by the KI-Center and both limit widgets, and the widgets ask the host for agent data", () => {
    const dialogs = readFileSync(join(__dirname, "AgentDialogs.tsx"), "utf8");
    const widgets = readFileSync(join(__dirname, "widgets.tsx"), "utf8");
    expect(dialogs).toContain("limitsFreshness(provider");
    expect(dialogs).not.toMatch(/180_000\s*\n?\s*:\s*true/);
    expect(widgets.match(/limitsFreshness\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(widgets.match(/useDemand\("agents"\)/g)?.length).toBe(2);
    expect(dialogs).toContain('useDemand("agents")');
  });
});

describe("codex context use", () => {
  it("comes from the latest call without reasoning output, never the thread total", () => {
    const usage = { total: { totalTokens: 900_000 }, last: { totalTokens: 52_000, reasoningOutputTokens: 2_000 }, modelContextWindow: 272_000 };
    expect(codexContextTokens(usage)).toBe(50_000);
    expect(codexContextTokens({ total: { totalTokens: 900_000 }, modelContextWindow: 272_000 })).toBeNull();
    expect(codexContextTokens(undefined)).toBeNull();
  });
});
