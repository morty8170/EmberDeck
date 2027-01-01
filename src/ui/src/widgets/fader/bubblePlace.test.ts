// The bubble with the number: above the finger with some air, beside it at the top of the screen, never cut and never under
// the finger (bubblePlace.ts).
import { describe, expect, it } from "vitest";
import { bubblePlace, fingerBox, type Side } from "./bubblePlace";

const view = { left: 0, top: 0, right: 1280, bottom: 720 }, size = { width: 98, height: 58 };
const at = (x: number, y: number, before?: Side, room = view) => bubblePlace({ free: fingerBox(x, y), size, view: room, before });

describe("the bubble", () => {
  it("stands 40 px above the finger, in its middle", () => {
    const { x, y, side, tail } = at(600, 400);
    expect([side, tail]).toEqual(["above", 0]);
    expect(x + size.width / 2).toBe(600);
    expect(400 - (y + size.height)).toBe(40);
  });

  it("moves inwards at the left and right edge, and its tail still points at the finger", () => {
    const left = at(20, 400), right = at(1265, 400);
    expect([left.x, right.x + size.width]).toEqual([8, 1272]);
    // As far as its round corner lets the tail go.
    expect(left.tail).toBe(-29);
    expect(right.tail).toBe(29);
    const near = at(1240, 400);
    expect(near.x + size.width / 2 + near.tail).toBe(1240);
  });

  it("stands beside the finger where there is no room above it, on the other side at the right edge", () => {
    const top = at(600, 60);
    expect([top.side, top.x, top.y + size.height / 2]).toEqual(["right", 643, 60]);
    const corner = at(1250, 60);
    expect([corner.side, corner.x + size.width]).toEqual(["left", 1250 - 43]);
    // At the very top it stays whole, and its tail goes with the finger.
    const edge = at(600, 20);
    expect([edge.y, edge.tail]).toEqual([8, -9]);
  });

  it("does not jump to and fro when the finger rests where the room above it ends", () => {
    expect(at(600, 106).side).toBe("above");
    expect(at(600, 105).side).toBe("right");
    expect(at(600, 107, "right").side).toBe("right");
    expect(at(600, 125, "right").side).toBe("above");
  });

  it("is whole on the screen and off the finger wherever that is, on every kind of screen", () => {
    for (const [width, height, top] of [[800, 480, 0], [1920, 480, 0], [1920, 1080, 0], [390, 844, 59], [844, 390, 0], [320, 568, 20]]) {
      const room = { left: 0, top, right: width, bottom: height };
      for (let x = 0; x <= width; x += 13) for (let y = top; y <= height; y += 11) for (const before of [undefined, "above", "right", "left"] as const) {
        const place = at(x, y, before, room), where = `${x}, ${y} on ${width} × ${height}: ${JSON.stringify(place)}`;
        expect(place.x >= 8 && place.y >= top + 8 && place.x + size.width <= width - 8 && place.y + size.height <= height - 8, where).toBe(true);
        // Its nearest edge stays clear of the point the finger reports.
        expect(place.side === "above" ? place.y + size.height <= y - 40 : place.side === "right" ? place.x >= x + 40 : place.x + size.width <= x - 40, where).toBe(true);
      }
    }
  });

  it("without a finger points at the fader from above, or from the side at the top of the screen", () => {
    const card = { left: 200, top: 300, right: 287, bottom: 438 }, place = bubblePlace({ free: card, size, view });
    expect([place.side, place.x + size.width / 2, place.y + size.height]).toEqual(["above", 243.5, 290]);
    expect(bubblePlace({ free: { ...card, top: 40, bottom: 178 }, size, view })).toMatchObject({ side: "right", x: 297 });
    // A lying one: above its level.
    const lying = bubblePlace({ free: { left: 100, top: 300, right: 500, bottom: 360 }, x: 420, size, view });
    expect(lying.x + size.width / 2).toBe(420);
  });
});