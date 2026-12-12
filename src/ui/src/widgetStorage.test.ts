import { describe, expect, it, vi } from "vitest";
import { defaultProfile } from "./profile";
import { pruneWidgetStorage } from "./widgetStorage";

vi.mock("./bridge", () => ({ call: vi.fn(async () => { throw new Error("no host in tests"); }) }));

function store(keys: string[]) {
  const data = new Map(keys.map((k) => [k, "x"]));
  return { data, get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null, removeItem: (k: string) => { data.delete(k); } };
}

describe("widget state in local storage", () => {
  it("drops the state of deleted widgets the host confirms as unused, old alert marks, and keeps everything else", async () => {
    const profile = defaultProfile();
    const live = profile.layouts.standard[0].widgets[0].id;
    const s = store([
      `emberdeck-timer-${live}`, `emberdeck-note-${live}`, "emberdeck-timer-gone", "emberdeck-list-gone", "emberdeck-news-read-gone",
      "market-crypto-bitcoin-above-2026-12-11", "market-crypto-bitcoin-below-2026-12-12",
      "emberdeck-language", "emberdeck-recent-channels", "emberdeck-splash",
    ]);
    const asked: string[][] = [];
    const removed = await pruneWidgetStorage(profile, s, "2026-12-12", async (ids) => { asked.push(ids); return ids; });
    expect(asked).toEqual([["gone"]]);
    expect(removed.sort()).toEqual(["emberdeck-list-gone", "emberdeck-news-read-gone", "emberdeck-timer-gone", "market-crypto-bitcoin-above-2026-12-11"]);
    expect([...s.data.keys()]).toEqual([`emberdeck-timer-${live}`, `emberdeck-note-${live}`, "market-crypto-bitcoin-below-2026-12-12",
      "emberdeck-language", "emberdeck-recent-channels", "emberdeck-splash"]);
  });

  it("keeps the chosen note and running timer of a widget that only another saved profile has", async () => {
    const profile = defaultProfile();
    const s = store(["emberdeck-note-other-profile", "emberdeck-timer-other-profile", "emberdeck-list-deleted"]);
    // The host knows "other-profile" from a profile slot; only "deleted" appears in no saved state.
    const removed = await pruneWidgetStorage(profile, s, "2026-12-12", async (ids) => ids.filter((id) => id !== "other-profile"));
    expect(removed).toEqual(["emberdeck-list-deleted"]);
    expect([...s.data.keys()]).toEqual(["emberdeck-note-other-profile", "emberdeck-timer-other-profile"]);
  });

  it("keeps widget state when the host cannot answer or answers something else", async () => {
    for (const ask of [async () => { throw new Error("host not connected"); }, async () => ({ ids: ["gone"] }), async () => null]) {
      const s = store(["emberdeck-timer-gone", "market-crypto-bitcoin-above-2026-12-11"]);
      expect(await pruneWidgetStorage(defaultProfile(), s, "2026-12-12", ask)).toEqual(["market-crypto-bitcoin-above-2026-12-11"]);
      expect([...s.data.keys()]).toEqual(["emberdeck-timer-gone"]);
    }
  });

  it("changes nothing when the storage cannot be read", async () => {
    const broken = { get length(): number { throw new Error("blocked"); }, key: () => null, removeItem: () => { throw new Error("no"); } };
    expect(await pruneWidgetStorage(defaultProfile(), broken, "2026-12-12", async (ids) => ids)).toEqual([]);
  });
});
