// Sorting the pages at the right: which place a held page takes, which others make room, how it is held back at the ends
// and how fast the list goes on there. The gesture itself: PagesRail.test.tsx.
import { describe, expect, it } from "vitest";
import { edgeSpeed, heldBack, makesRoom, placeAfter } from "./pageSort";

describe("the place of a held page", () => {
  it("is the one its middle is nearest to, never one outside the list", () => {
    expect([-400, -151, -149, -51, -49, 0, 49, 51, 149, 400].map((dy) => placeAfter(2, dy, 100, 4))).toEqual([0, 0, 1, 1, 2, 2, 2, 3, 3, 3]);
    // One page alone, or a list without a layout: where it was.
    expect(placeAfter(0, 500, 0, 1)).toBe(0);
  });

  it("is left free by the pages between the old and the new one, and by no other", () => {
    const room = (from: number, to: number) => [0, 1, 2, 3, 4].map((index) => makesRoom(index, from, to));
    expect(room(1, 3)).toEqual([0, 0, -1, -1, 0]);
    expect(room(3, 1)).toEqual([0, 1, 1, 0, 0]);
    expect(room(2, 2)).toEqual([0, 0, 0, 0, 0]);
  });

  it("is followed exactly between the ends of the list and only a little beyond them", () => {
    expect([-100, -30, 0, 200].map((dy) => heldBack(dy, -100, 200))).toEqual([-100, -30, 0, 200]);
    const past = [210, 260, 900].map((dy) => heldBack(dy, -100, 200));
    expect(past).toEqual([...past].sort((a, b) => a - b));
    expect(past[0]).toBeGreaterThan(200);
    expect(past[2]).toBeLessThan(216);
    expect(heldBack(-900, -100, 200)).toBeGreaterThan(-116);
  });
});

describe("a list under a held page", () => {
  it("goes on at its ends, the faster the nearer, and stands still in between", () => {
    const speed = (y: number) => edgeSpeed(y, 100, 500);
    expect([165, 300, 435].map(speed)).toEqual([0, 0, 0]);
    expect(speed(150)).toBeLessThan(0);
    expect(speed(110)).toBeLessThan(speed(150));
    expect(speed(450)).toBeGreaterThan(0);
    expect(speed(490)).toBeGreaterThan(speed(450));
    // Past the end it is as fast as at the end.
    expect(speed(900)).toBe(speed(500));
    expect(speed(-300)).toBe(speed(100));
  });
});
