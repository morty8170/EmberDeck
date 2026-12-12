import { describe, expect, it } from "vitest";
import { roomToTheRight, type Box } from "./gridPush";

// The page from the report: picture frame, power plan, markets right next to it, friends and media below; the
// three columns on the right are free.
const page: Box[] = [
  { id: "photos", x: 0, y: 0, w: 3, h: 3 },
  { id: "power", x: 3, y: 0, w: 4, h: 3 },
  { id: "markets", x: 7, y: 0, w: 2, h: 3 },
  { id: "friends", x: 0, y: 3, w: 4, h: 3 },
  { id: "media", x: 4, y: 3, w: 5, h: 3 },
];
const power = page[1];

describe("widening a card next to another one", () => {
  it("moves the neighbour to the right when there is room", () => {
    expect(roomToTheRight(page, power, 5, 12)).toEqual([{ id: "markets", x: 8 }]);
    expect(roomToTheRight(page, power, 7, 12)).toEqual([{ id: "markets", x: 10 }]);
  });
  it("refuses at the raster edge or when another card is in the way", () => {
    expect(roomToTheRight(page, power, 8, 12)).toBeNull();
    const blocked = [...page, { id: "clock", x: 9, y: 0, w: 3, h: 2 }];
    expect(roomToTheRight(blocked, power, 5, 12)).toBeNull();
  });
  it("pushes a whole row of neighbours along (cascade) and moves each just as far as needed", () => {
    const row: Box[] = [{ id: "card", x: 0, y: 0, w: 3, h: 3 }, { id: "a", x: 3, y: 0, w: 3, h: 3 }, { id: "b", x: 6, y: 0, w: 3, h: 3 }];
    expect(roomToTheRight(row, row[0], 6, 12)).toEqual([{ id: "b", x: 9 }, { id: "a", x: 6 }]);
    const narrow: Box[] = [{ id: "card", x: 0, y: 0, w: 3, h: 3 }, { id: "a", x: 3, y: 0, w: 1, h: 3 }, { id: "b", x: 4, y: 0, w: 2, h: 3 }];
    expect(roomToTheRight(narrow, narrow[0], 5, 12)).toEqual([{ id: "b", x: 6 }, { id: "a", x: 5 }]);
    // Rightmost first: applied in this order, every card lands on free columns.
    expect(roomToTheRight([...row, { id: "c", x: 9, y: 0, w: 3, h: 3 }], row[0], 6, 12)).toBeNull();
  });
  it("does nothing when nothing is in the way or the card does not grow", () => {
    expect(roomToTheRight(page, page[2], 4, 12)).toBeNull();
    expect(roomToTheRight(page, power, 4, 12)).toBeNull();
  });
});
