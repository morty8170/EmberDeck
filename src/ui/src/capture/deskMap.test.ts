// The drawing of the desk in the card's settings (capture-design 9.1): order, neighbours and shape as Windows has them, every screen
// large enough for its name, whatever stands there.
import { describe, expect, it } from "vitest";
import type { Box } from "./capturePlan";
import { deskMap, LEAST, type Placed } from "./deskMap";

const at = (x: number, y: number, width: number, height: number): Placed => ({ x, y, width, height });
const desks: Record<string, Placed[]> = {
  one: [at(0, 0, 1920, 1080)],
  "two beside each other": [at(0, 0, 2560, 1440), at(2560, 0, 1920, 1080)],
  "ultrawide, normal and the panel below": [at(0, 0, 3440, 1440), at(3440, 180, 1920, 1080), at(900, 1440, 1540, 720)],
  "left of the main screen": [at(0, 0, 2560, 1440), at(-1920, 200, 1920, 1080)],
  "one above the other": [at(0, 0, 1920, 1080), at(0, -1080, 1920, 1080)],
  "an upright one beside": [at(0, 0, 2560, 1440), at(2560, -300, 1080, 1920)],
  "three and a small panel": [at(0, 0, 1920, 1080), at(1920, 0, 1920, 1080), at(3840, 0, 1920, 1080), at(2400, 1080, 800, 480)],
  "an L": [at(0, 0, 1920, 1080), at(1920, 0, 1920, 1080), at(0, 1080, 1920, 1080)],
  "a flat one below": [at(0, 0, 2560, 1440), at(320, 1440, 1920, 480)],
};
const centre = (b: Placed | Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

describe("the drawing of the desk", () => {
  for (const [name, desk] of Object.entries(desks)) for (const width of [420, 600]) {
    it(`${name}, ${width} px: every screen in its place and large enough`, () => {
      const boxes = deskMap(desk, width, 260)!;
      expect(boxes).not.toBeNull();
      boxes.forEach((box, i) => {
        expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + .01 && box.y + box.height <= 260.01, JSON.stringify(box)).toBe(true);
        expect(box.width >= LEAST.width && box.height >= LEAST.height).toBe(true);
        expect(box.width / box.height).toBeCloseTo(desk[i].width / desk[i].height, 5);
        boxes.forEach((other, j) => {
          if (i >= j) return;
          expect(box.x + box.width <= other.x || other.x + other.width <= box.x || box.y + box.height <= other.y || other.y + other.height <= box.y).toBe(true);
          // Who stands left or above on the desk does so here.
          if (desk[i].x + desk[i].width <= desk[j].x) expect(centre(box).x).toBeLessThan(centre(other).x);
          if (desk[j].x + desk[j].width <= desk[i].x) expect(centre(other).x).toBeLessThan(centre(box).x);
          if (desk[i].y + desk[i].height <= desk[j].y && centre(desk[i]).x === centre(desk[j]).x) expect(centre(box).y).toBeLessThan(centre(other).y);
        });
      });
      // The largest is still the largest.
      const area = (b: Placed | Box) => b.width * b.height, most = desk.map(area).indexOf(Math.max(...desk.map(area)));
      expect(area(boxes[most])).toBeCloseTo(Math.max(...boxes.map(area)), 5);
    });
  }

  it("gives way to equal tiles where they cannot be drawn", () => {
    expect(deskMap(Array.from({ length: 7 }, (_, i) => at(i * 1920, 0, 1920, 1080)), 600, 260)).toBeNull();
    expect(deskMap([], 600, 260)).toBeNull();
    expect(deskMap([at(0, 0, 0, 0)], 600, 260)).toBeNull();
  });
});
