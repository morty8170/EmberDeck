// Error handling: interface errors are reported to the host (limited), and a failing event listener stays contained.
import { describe, expect, it, vi } from "vitest";
import { createReporter, describeError, type UiErrorReport } from "./errorReport";
import { handleHostMessage, type Listener, type Pending } from "./bridgeCore";

describe("error reports to the host", () => {
  it("sends at most ten a minute and the same message only once a minute", () => {
    let now = 0;
    const sent: UiErrorReport[] = [];
    const report = createReporter((r) => sent.push(r), { now: () => now });
    expect(report("render", new TypeError("a"))).toBe(true);
    expect(report("render", new TypeError("a"))).toBe(false);
    for (let i = 0; i < 20; i++) report("error", new Error(`e${i}`));
    expect(sent).toHaveLength(10);
    now = 61_000;
    expect(report("render", new TypeError("a"))).toBe(true);
  });
  it("sends only a short message, a few stack lines and where it happened", () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'filter')");
    error.stack = ["TypeError: x", ...Array.from({ length: 30 }, (_, i) => `    at f${i} (https://emberdeck.local/assets/index.js:1:${i})`)].join("\n");
    const r = describeError("render", error, "\n    at SensorWidget (https://emberdeck.local/assets/index.js:1:2)\n    at div");
    expect(r.message).toBe("TypeError: Cannot read properties of undefined (reading 'filter')");
    expect(r.stack.split(" | ")).toHaveLength(5);
    expect(r.component).toBe("at SensorWidget (https://emberdeck.local/assets/index.js:1:2)");
    expect(describeError("promise", "x".repeat(1000)).message.length).toBeLessThanOrEqual(300);
  });
  it("never throws when sending fails", () => {
    const report = createReporter(() => { throw new Error("host gone"); });
    expect(() => report("error", new Error("x"))).not.toThrow();
  });
});

describe("messages from the host", () => {
  const setup = () => {
    const listeners = new Map<string, Set<Listener>>();
    const pending = new Map<string, Pending>();
    const errors: string[] = [];
    return { listeners, pending, errors, handle: (m: unknown) => handleHostMessage(m, listeners, pending, (_e, name) => errors.push(name)) };
  };
  it("delivers an event to every listener even when one throws", () => {
    const { listeners, errors, handle } = setup();
    const received: unknown[] = [];
    listeners.set("delta", new Set<Listener>([() => { throw new Error("broken widget"); }, ((d: unknown) => received.push(d)) as Listener]));
    handle({ event: "delta", data: { sensors: [] } });
    expect(received).toEqual([{ sensors: [] }]);
    expect(errors).toEqual(["delta"]);
  });
  it("ignores messages that are not objects and answers pending requests", () => {
    const { pending, handle } = setup();
    expect(() => { handle(null); handle("text"); handle(42); handle({ event: 5 }); }).not.toThrow();
    const resolve = vi.fn(), reject = vi.fn();
    pending.set("1", { resolve, reject, timer: setTimeout(() => undefined, 0) });
    handle({ id: "1", result: true });
    expect(resolve).toHaveBeenCalledWith(true);
    expect(pending.size).toBe(0);
  });
});
