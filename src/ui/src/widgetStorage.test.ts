import { describe, expect, it } from "vitest";
import { defaultProfile } from "./profile";
import { pruneWidgetStorage } from "./widgetStorage";

function store(keys: string[]) {
  const data = new Map(keys.map((k) => [k, "x"]));
  return { data, get length() { return data.size; }, key: (i: number) => [...data.keys()][i] ?? null, removeItem: (k: string) => { data.delete(k); } };
}

describe("widget state in local storage", () => {
  it("drops the state of deleted widgets and old alert marks, and keeps everything else", () => {
    const profile = defaultProfile();
    const live = profile.layouts.standard[0].widgets[0].id;
    const s = store([
      `emberdeck-timer-${live}`, `emberdeck-note-${live}`, "emberdeck-timer-gone", "emberdeck-list-gone", "emberdeck-news-read-gone",
      "market-crypto-bitcoin-above-2026-12-11", "market-crypto-bitcoin-below-2026-12-12",
      "emberdeck-language", "emberdeck-recent-channels", "emberdeck-splash",
    ]);
    const removed = pruneWidgetStorage(profile, s, "2026-12-12");
    expect(removed.sort()).toEqual(["emberdeck-list-gone", "emberdeck-news-read-gone", "emberdeck-timer-gone", "market-crypto-bitcoin-above-2026-12-11"]);
    expect([...s.data.keys()]).toEqual([`emberdeck-timer-${live}`, `emberdeck-note-${live}`, "market-crypto-bitcoin-below-2026-12-12",
      "emberdeck-language", "emberdeck-recent-channels", "emberdeck-splash"]);
  });
  it("changes nothing when the storage cannot be read", () => {
    const broken = { get length(): number { throw new Error("blocked"); }, key: () => null, removeItem: () => { throw new Error("no"); } };
    expect(pruneWidgetStorage(defaultProfile(), broken)).toEqual([]);
  });
});
