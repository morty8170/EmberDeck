// What counts as new on a Standby place and for how long, and where its line has room without lying on a clock (freshNews.ts).
import { describe, expect, it } from "vitest";
import { look, roomFor } from "./freshNews";

const now = 1_000_000, ms = 7000;
const fresh = (seen: ReturnType<typeof look>) => [...seen.until];

describe("what is new", () => {
  it("is what comes after the first look, for the time a banner stands", () => {
    const first = look(null, [{ key: "old", at: now - 60_000 }], now, ms);
    expect(fresh(first)).toEqual([]);
    const second = look(first, [{ key: "a" }, { key: "old" }], now + 500, ms);
    expect(fresh(second)).toEqual([["a", now + 500 + ms]]);
    expect(look(second, [{ key: "a" }, { key: "old" }], now + 900, ms)).toBe(second);
  });

  it("is also what came just before Standby began, for the rest of its time", () => {
    expect(fresh(look(null, [{ key: "a", at: now - 2000 }, { key: "b", at: now - ms }, { key: "no time" }], now, ms))).toEqual([["a", now + 5000]]);
    // A clock that runs ahead is no news.
    expect(fresh(look(null, [{ key: "a", at: now + 2000 }], now, ms))).toEqual([]);
  });

  it("does not take an older one for new when the list shows it again", () => {
    const first = look(null, [{ key: "c", order: 3 }, { key: "b", order: 2 }], now, ms);
    expect(fresh(look(first, [{ key: "b", order: 2 }, { key: "a", order: 1 }], now, ms))).toEqual([]);
    expect(fresh(look(first, [{ key: "d", order: 4 }, { key: "quiet", order: 0 }], now, ms))).toEqual([["d", now + ms]]);
    expect(fresh(look(null, [{ key: "quiet", order: 0, at: now }], now, ms))).toEqual([]);
  });

  it("knows one that went and comes back", () => {
    const first = look(null, [{ key: "a" }], now, ms), gone = look(first, [], now, ms);
    expect(fresh(look(gone, [{ key: "a" }], now, ms))).toEqual([]);
  });
});

describe("the room for the line", () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  it("is the whole lower edge while no clock reaches there", () => {
    expect(roomFor(1200, 700, 56, 300, [box(300, 100, 900, 500)])).toEqual({ up: false, left: 0, right: 0, fits: true });
  });

  it("is beside a clock in a lower corner", () => {
    expect(roomFor(1200, 700, 56, 300, [box(0, 520, 350, 700)])).toEqual({ up: false, left: 360, right: 0, fits: true });
    expect(roomFor(1200, 700, 56, 300, [box(850, 520, 1200, 700)])).toEqual({ up: false, left: 0, right: 360, fits: true });
  });

  it("is the wider side of a clock in the middle", () => {
    expect(roomFor(1200, 700, 56, 300, [box(300, 80, 700, 690)])).toEqual({ up: false, left: 710, right: 0, fits: true });
    expect(roomFor(1200, 700, 56, 300, [box(500, 80, 900, 690), box(0, 600, 100, 700)])).toEqual({ up: false, left: 110, right: 710, fits: true });
  });

  it("is the upper edge when a clock fills the lower one", () => {
    expect(roomFor(480, 800, 56, 300, [box(20, 560, 460, 800)])).toEqual({ up: true, left: 0, right: 0, fits: true });
    // Nowhere is enough room: where there is most.
    expect(roomFor(480, 800, 56, 300, [box(200, 0, 480, 800)])).toEqual({ up: false, left: 0, right: 290, fits: false });
  });
});
