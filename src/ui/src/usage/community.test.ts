// What the community statistic shows (community.ts): real numbers only, a calm line for none, the fallback for anything
// missing or implausible, and the count-up that ends exactly on the number. Numbers are invented test values.
import { describe, expect, it } from "vitest";
import type { CommunityNumbers } from "../types";
import { communityView, countUpValue } from "./community";

const ok = (live: number, day: number, week: number, month: number): CommunityNumbers => ({ ok: true, at: "2026-12-18T10:00:00Z", live, day, week, month });

describe("communityView", () => {
  it("waits with a skeleton, and shows the fallback for every failure", () => {
    expect(communityView(null)).toEqual({ kind: "loading" });
    expect(communityView(undefined)).toEqual({ kind: "loading" });
    for (const reason of ["offline", "unavailable", "invalid", "stale"] as const) expect(communityView({ ok: false, reason })).toEqual({ kind: "fallback" });
    expect(communityView(ok(1, 2, 3, -1))).toEqual({ kind: "fallback" });
    expect(communityView(ok(1.5, 2, 3, 4))).toEqual({ kind: "fallback" });
  });

  it("shows 30 days and who is online right now, small and large alike, without a minimum", () => {
    expect(communityView(ok(147, 230, 640, 1284))).toEqual({ kind: "numbers", month: 1284, second: { kind: "live", value: 147 } });
    expect(communityView(ok(1, 2, 4, 7))).toEqual({ kind: "numbers", month: 7, second: { kind: "live", value: 1 } });
    expect(communityView(ok(1284, 3301, 9120, 18432))).toEqual({ kind: "numbers", month: 18432, second: { kind: "live", value: 1284 } });
    expect(communityView(ok(0, 0, 0, 1))).toEqual({ kind: "numbers", month: 1, second: null });
  });

  it("shows the 7-day number instead of a 0 online, and its own line when nobody is counted", () => {
    expect(communityView(ok(0, 0, 3, 5))).toEqual({ kind: "numbers", month: 5, second: { kind: "week", value: 3 } });
    expect(communityView(ok(0, 0, 0, 0))).toEqual({ kind: "zero" });
  });
});

describe("countUpValue", () => {
  it("starts at 0, eases out and ends exactly on the number", () => {
    expect(countUpValue(1284, 0, 900)).toBe(0);
    expect(countUpValue(1284, 450, 900)).toBeGreaterThan(642);
    expect(countUpValue(1284, 900, 900)).toBe(1284);
    expect(countUpValue(1284, 5000, 900)).toBe(1284);
    // Without time (reduced motion) the number itself.
    expect(countUpValue(1284, 0, 0)).toBe(1284);
  });
});
