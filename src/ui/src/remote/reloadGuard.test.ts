// E23: after an EmberDeck update the phone reloads itself to get the matching page, but never in a loop (a PC that keeps
// reporting another version): at most two reloads within 60 seconds, counted in the session storage.
import { describe, expect, it } from "vitest";
import { mayReload, RELOAD_KEY } from "./reloadGuard";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, data };
}

describe("reload after an update", () => {
  it("outdated reload is limited to 2 per minute", () => {
    const storage = memoryStorage();
    const t0 = 1_000_000;
    expect(mayReload(storage, t0)).toBe(true);
    expect(mayReload(storage, t0 + 5_000)).toBe(true);
    expect(mayReload(storage, t0 + 10_000)).toBe(false);
    expect(mayReload(storage, t0 + 59_000)).toBe(false);
    // The first reload is more than a minute ago: one more is allowed.
    expect(mayReload(storage, t0 + 60_001)).toBe(true);
    expect(mayReload(storage, t0 + 61_000)).toBe(false);
  });

  it("does not reload when it cannot count (no session storage or a broken entry is reset)", () => {
    expect(mayReload(undefined, 0)).toBe(false);
    expect(mayReload({ getItem: () => { throw new Error("blocked"); }, setItem: () => undefined }, 0)).toBe(false);
    const storage = memoryStorage();
    storage.data.set(RELOAD_KEY, "not json");
    expect(mayReload(storage, 0)).toBe(true);
  });
});
