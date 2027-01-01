// Agent limits and context: one freshness rule for the KI-Center and the widgets, and the Codex context use from the
// latest call instead of the thread total.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeLimitsNote, codexContextTokens, forecastDuration, forecastText, gaugeWords, limitForecast, limitsFreshness, limitsStaleAfterMs } from "./agentLimits";

describe("agent limits freshness", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  it("uses a threshold that fits each provider's update interval", () => {
    // Until now the KI-Center called Claude limits from the 15-minute probe stale after 3 minutes.
    expect(limitsStaleAfterMs("claude")).toBeGreaterThan(15 * 60_000);
    expect(limitsFreshness("claude", ago(10), false, now).stale).toBe(false);
    expect(limitsFreshness("claude", ago(25), false, now).stale).toBe(true);
    expect(limitsFreshness("codex", ago(2), false, now).stale).toBe(false);
    expect(limitsFreshness("codex", ago(10), false, now).stale).toBe(true);
    expect([limitsFreshness("codex", ago(10), false, now).at, limitsFreshness("codex", ago(10), true, now).at]).toEqual([expect.stringMatching(/^\d\d:\d\d$/), expect.stringMatching(/^\d{1,2}:\d\d [AP]M$/)]);
  });
  it("treats missing or broken times as missing data", () => {
    expect(limitsFreshness("claude", undefined, false, now)).toEqual({ stale: true });
    expect(limitsFreshness("codex", "not a date", false, now)).toEqual({ stale: true });
  });
  it("is used by the KI-Center, the agents' card and the limits' card, and each place asks the host for agent data", () => {
    const source = (...path: string[]) => readFileSync(join(__dirname, ...path), "utf8");
    expect(source("agents", "Limits.tsx").match(/limitsFreshness\(agent, state\.limitsAt, hour12\)/g)?.length).toBe(2);
    expect(source("development", "AgentCard.tsx")).toContain("limitsFreshness(agent, state.limitsAt, hour12)");
    expect(source("widgets", "LimitsCard.tsx")).toContain("limitsFreshness(key, state.limitsAt, hour12)");
    for (const place of [["agents", "Center.tsx"], ["development", "DevelopmentPage.tsx"], ["widgets", "AgentPanel.tsx"], ["widgets", "LimitsCard.tsx"]]) expect(source(...place), place.join("/")).toContain('useDemand("agents")');
  });
});

// Discord 1581469578171646049: since 0.26.0 the Claude limits refresh by themselves only when that is switched on, and
// nothing said so. Where they are shown, the time and the switched-off refresh are named.
describe("Claude limits with the automatic refresh off", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  it("names the time of the last values and that nothing refreshes them", () => {
    const at = new Date(now - 40 * 60_000).toISOString();
    const time = limitsFreshness("claude", at, true, now).at!;
    expect(claudeLimitsNote(at, false, true, now)).toBe(`Stand ${time} · automatische Aktualisierung aus`);
    expect(claudeLimitsNote(undefined, false, false, now)).toBe("Automatische Aktualisierung aus");
  });
  it("says nothing while the automatic refresh is on", () => {
    expect(claudeLimitsNote(new Date(now).toISOString(), true, false, now)).toBeNull();
    expect(claudeLimitsNote(undefined, true, false, now)).toBeNull();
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

describe("limit pace forecast", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  const iso = (offsetMin: number) => new Date(now + offsetMin * 60_000).toISOString();
  // 5-hour window that resets in `left` minutes.
  const win = (used: number, left: number) => ({ usedPercent: used, windowDurationMins: 300, resetsAt: (now + left * 60_000) / 1000 });
  it("stays quiet at the start of a window instead of extrapolating a few percent", () => {
    expect(limitForecast(win(4, 295), iso(0), now)).toBeNull(); // under 5 % of the window elapsed
    expect(limitForecast(win(4, 280), iso(0), now)?.kind).toBe("ok"); // 20 min in: 4 % -> about 60 % at the reset
  });
  it("says the window lasts, is tight or runs out, with the time until it is full", () => {
    expect(limitForecast(win(30, 150), iso(0), now)).toMatchObject({ kind: "ok", projected: 60, uncertain: false });
    expect(limitForecast(win(50, 150), iso(0), now)?.kind).toBe("tight");
    const full = limitForecast(win(80, 150), iso(0), now)!;
    expect(full.kind).toBe("full");
    // 80 % in 150 min -> 20 % more takes 37.5 min.
    expect(Math.round(full.fullInMs! / 60_000)).toBe(38);
    expect(forecastText(full)).toBe("Voll in ~38 Min.");
    expect(forecastText(limitForecast(win(30, 150), iso(0), now))).toBe("Reicht bis Reset");
  });
  it("uses the moment the values were read, and marks old values as uncertain", () => {
    // Read 60 minutes ago with 2 h 30 min elapsed then: the pace belongs to that moment.
    const old = limitForecast(win(80, 90), iso(-60), now)!;
    expect(old.kind).toBe("full");
    expect(old.uncertain).toBe(true);
    expect(forecastText(old)).toContain("(Prognose unsicher)");
    expect(limitForecast(win(30, 150), undefined, now)?.uncertain).toBe(true);
  });
  it("reports a used-up window and gives no forecast without window data or after the reset", () => {
    expect(forecastText(limitForecast(win(100, 60), iso(0), now))).toBe("Limit erreicht");
    expect(limitForecast(win(40, -1), iso(0), now)).toBeNull();
    expect(limitForecast({ usedPercent: 40, windowDurationMins: null, resetsAt: (now + 60_000) / 1000 }, iso(0), now)).toBeNull();
    expect(limitForecast(undefined, iso(0), now)).toBeNull();
  });
  it("rounds durations to short, readable steps", () => {
    expect(forecastDuration(45 * 60_000)).toBe("~45 Min.");
    expect(forecastDuration(80 * 60_000)).toBe("~1 Std. 20 Min.");
    expect(forecastDuration(118 * 60_000)).toBe("~2 Std.");
    expect(forecastDuration((51 * 60) * 60_000)).toBe("~2 T. 3 Std.");
  });
  it("is shown on the limits' card, in the KI-Center and on the agents' card, always for the moment the limits were read", () => {
    const source = (...path: string[]) => readFileSync(join(__dirname, ...path), "utf8");
    expect(source("widgets", "RateLimit.tsx").match(/limitForecast\(window, at\)/g)?.length).toBe(1);
    expect(source("widgets", "LimitsCard.tsx")).toContain("gaugeWords(row.window, row.label, state.limitsAt, hour12)");
    for (const place of [["development", "AgentCard.tsx"], ["agents", "Limits.tsx"], ["remote", "AgentOverview.tsx"]]) expect(source(...place), place.join("/")).toMatch(/<RateLimit [^>]*at=\{state\.limitsAt\}/);
  });
});

describe("what a window's gauge shows and says", () => {
  const read = () => new Date().toISOString(), resetsAt = (minutes: number) => Date.now() / 1000 + minutes * 60;
  it("names the use, when it starts again and the pace", () => {
    const words = gaugeWords({ usedPercent: 40.4, windowDurationMins: 300, resetsAt: resetsAt(150) }, "5 Std.", read(), false);
    expect(gaugeWords({ usedPercent: 40.4, windowDurationMins: 300, resetsAt: resetsAt(150) }, "5 Std.", read(), true).when).toMatch(/\d:\d\d [AP]M$/);
    expect(words).toMatchObject({ level: "", expired: false, pace: "Reicht bis Reset" });
    expect(Math.round(words.used!)).toBe(40);
    expect(words.when).toMatch(/\d\d:\d\d$/);
    expect(words.name).toBe(`5 Std.: 40\u202f% genutzt, Reset ${words.when} · Reicht bis Reset`);
  });
  it("warns from 70 % and from 90 %", () => {
    const at = (usedPercent: number) => gaugeWords({ usedPercent, windowDurationMins: 300, resetsAt: resetsAt(150) }, "5 Std.", read(), false);
    expect([at(69).level, at(70).level, at(90).level]).toEqual(["", "high", "critical"]);
    expect(at(90)).toMatchObject({ forecast: { kind: "full" } });
    expect(at(100).name).toContain("Limit erreicht");
  });
  it("keeps an old value only until its reset, and no value apart from an unknown one", () => {
    expect(gaugeWords({ usedPercent: 95, windowDurationMins: 300, resetsAt: resetsAt(-1) }, "Woche", read(), false)).toMatchObject({ used: null, level: "empty", when: null, expired: true, name: "Woche: zurückgesetzt" });
    expect(gaugeWords({ usedPercent: NaN, windowDurationMins: 300, resetsAt: resetsAt(60) }, "Woche", read(), false)).toMatchObject({ used: null, expired: false, name: "Woche: keine Daten" });
    expect(gaugeWords(undefined, "Woche", undefined, false)).toMatchObject({ used: null, expired: false, name: "Woche: keine Daten" });
  });
});
