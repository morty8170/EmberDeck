import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INIT_ATTEMPTS, INIT_TIMEOUT_MS, withRetries } from "./loadState";

describe("start with a slow host", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("gives up after three attempts of 15 s instead of waiting 90 s once", async () => {
    let calls = 0;
    const result = withRetries(() => { calls++; return new Promise<never>(() => undefined); }, INIT_ATTEMPTS, INIT_TIMEOUT_MS, "too slow");
    const failed = expect(result).rejects.toThrow("too slow");
    await vi.advanceTimersByTimeAsync(3 * 15_000);
    await failed;
    expect(calls).toBe(3);
  });

  it("uses a later attempt that answers", async () => {
    let calls = 0;
    const result = withRetries(() => ++calls < 2 ? new Promise<never>(() => undefined) : Promise.resolve("profile"), 3, 15_000, "too slow");
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(result).resolves.toBe("profile");
    expect(calls).toBe(2);
  });

  it("stops retrying when the interface is gone and reports the host's own error", async () => {
    let wanted = true, calls = 0;
    const result = withRetries(() => { calls++; wanted = false; return Promise.reject(new Error("host error")); }, 3, 15_000, "too slow", () => wanted);
    await expect(result).rejects.toThrow("host error");
    expect(calls).toBe(1);
  });
});
