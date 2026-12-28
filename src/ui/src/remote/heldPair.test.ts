// A pairing kept over one reload of the page (heldPair.ts): taken once, for a moment only, and nothing but what it should be.
import { describe, expect, it } from "vitest";
import vector from "./protocol-vector-v1.json";
import { HELD_MS, holdPair, takeHeldPair } from "./heldPair";

const KEY = "emberdeck.remote.pairing";
function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } };
}
const pair = { secret: vector.secretS, name: "Demo-iPhone", go: true, again: false };

describe("a pairing kept over a reload", () => {
  it("comes back once and is gone from the storage at once", () => {
    const store = memory();
    expect(holdPair(pair, 1_000, store)).toBe(true);
    expect(takeHeldPair(2_000, store)).toEqual(pair);
    expect(store.items.size).toBe(0);
    expect(takeHeldPair(2_000, store)).toBeNull();
  });

  it("takes the short code's bytes, too, and says that the page has loaded anew for it already", () => {
    const store = memory();
    holdPair({ ...pair, secret: vector.manualCodeBytes, again: true }, 0, store);
    expect(takeHeldPair(1, store)).toEqual({ ...pair, secret: vector.manualCodeBytes, again: true });
  });

  it("is over after a moment, also when the clock was set back, and is removed all the same", () => {
    for (const now of [1_000 + HELD_MS + 1, 999]) {
      const store = memory();
      holdPair(pair, 1_000, store);
      expect(takeHeldPair(now, store)).toBeNull();
      expect(store.items.size).toBe(0);
    }
  });

  it("is nothing where the stored value is anything else", () => {
    const good = { ...pair, at: 1_000 };
    for (const value of ["", "null", "[]", "{", JSON.stringify({ ...good, secret: "short" }), JSON.stringify({ ...good, secret: `${vector.secretS}!` }),
      JSON.stringify({ ...good, name: "" }), JSON.stringify({ ...good, name: "x".repeat(41) }), JSON.stringify({ ...good, name: 5 }), JSON.stringify({ ...good, at: "1000" })]) {
      const store = memory({ [KEY]: value });
      expect([value, takeHeldPair(1_001, store)]).toEqual([value, null]);
      expect(store.items.size).toBe(0);
    }
  });

  it("says when it could not be kept, so nobody reloads for nothing", () => {
    const full = { ...memory(), setItem: () => { throw new DOMException("full", "QuotaExceededError"); } };
    expect(holdPair(pair, 0, full)).toBe(false);
    expect(holdPair(pair, 0, undefined)).toBe(false);
    expect(takeHeldPair(0, undefined)).toBeNull();
  });
});
