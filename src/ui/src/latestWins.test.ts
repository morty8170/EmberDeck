import { afterEach, describe, expect, it, vi } from "vitest";
import { throttleLatest } from "./latestWins";

describe("throttleLatest", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("sends at most one value per interval and always the last one", () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    const push = throttleLatest((v: number) => sent.push(v), 200);
    push(10); push(20); push(30);
    vi.advanceTimersByTime(0);
    expect(sent).toEqual([30]);
    push(40); push(50);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([30]);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([30, 50]);
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([30, 50]);
  });

  it("drops a waiting value when cancelled", () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    const push = throttleLatest((v: number) => sent.push(v), 200);
    push(1);
    push.cancel();
    vi.advanceTimersByTime(500);
    expect(sent).toEqual([]);
  });
});
