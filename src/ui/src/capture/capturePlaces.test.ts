// The place of the last picture for every size it can have: the picture is never small beside its words, words are never cut and
// never on the picture, and what comes later moves nothing.
import { describe, expect, it } from "vitest";
import { nameWidth } from "../evenRow";
import type { Box } from "./capturePlan";
import { pageFace, viewFace } from "./capturePlaces";

const em = (text: string) => nameWidth(text, 1) * .955;
const titles = ["Screenshot"], lines = ["14:03 · 12,4 MB", "14:03"];
const face = (width: number, height: number, scale = 1) => viewFace(width, height, scale, em, titles, lines);

describe("the place of the last picture", () => {
  it("has the words beside a low picture and below a high one", () => {
    expect([face(241, 52), face(494, 63), face(618, 96), face(494, 176)].map(({ beside, title, line }) => [beside, title, line])).toEqual([[true, 0, 0], [true, 0, 0], [true, 0, 0], [true, 0, 0]]);
    expect([face(128, 144), face(241, 196), face(280, 144), face(124, 116)].map(({ beside, title, line }) => [beside, title, line])).toEqual([[false, 0, 0], [false, 0, 0], [false, 0, 0], [false, 0, 0]]);
  });

  it("is only the picture where no word fits whole", () => {
    expect(face(80, 60)).toMatchObject({ title: null, line: null, gap: 0, text: 0 });
    expect(face(150, 52, 1.4).title).toBeNull();
  });

  it("never loses the name again on a wider tile, not for the last digit of a number either", () => {
    const wrong: string[] = [];
    // Several fonts: with one the numbers may happen to come out even.
    for (const wide of [4.77, 5.123, 5.3017, 6.01]) for (const beside of [false, true]) for (let height = 60; height <= 260; height += 13.7) {
      let had = false;
      for (let width = beside ? height * 2.5 : 60; width < (beside ? 640 : height * 2.5); width += .37) {
        const { title } = viewFace(width, height, 1.4, (text) => wide * text.length / 10, titles, lines);
        if (had && title === null) wrong.push(`${width}x${height} ${wide}`);
        had ||= title !== null;
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("holds at every size: picture and words inside, not on each other, letters of 12 px and more", () => {
    const wrong: string[] = [];
    let seen = 0;
    for (let width = 60; width <= 900; width += 7) for (let height = 44; height <= 400; height += 5) for (const scale of [.8, 1, 1.4]) {
      const f = face(width, height, scale), where = `${width}x${height} ${scale}`, w = width - 2 * f.pad, h = height - 2 * f.pad;
      const high = (f.title === null ? 0 : f.font * 1.25) + (f.line === null ? 0 : f.small * 1.25);
      seen++;
      if (f.beside ? f.slot.width + f.gap + f.text > w + .01 || high > h + .01 : f.slot.height + f.gap + high > h + .01 || f.text > w + 1) wrong.push(`${where}: does not fit ${JSON.stringify(f)}`);
      if (f.slot.height < Math.min(h, 44) - .01 || f.slot.width < 32) wrong.push(`${where}: the picture is too small ${JSON.stringify(f.slot)}`);
      if (f.font < 12 || f.small < 12 || f.font > 17 * 1.4) wrong.push(`${where}: letters of ${f.font}, ${f.small}`);
      if (f.title !== null && em(titles[f.title]) * f.font > f.text + .01) wrong.push(`${where}: the name is cut`);
      if (f.line !== null && em(lines[f.line]) * f.small > f.text + .01) wrong.push(`${where}: the line is cut`);
    }
    expect(seen).toBeGreaterThan(20_000);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});

describe("the page with the last picture", () => {
  const inside = (box: Box, width: number, height: number) => box.x >= 0 && box.y >= 0 && box.width > 0 && box.height > 0 && box.x + box.width <= width + .01 && box.y + box.height <= height + .01;
  const apart = (a: Box, b: Box) => a.x + a.width <= b.x + .01 || b.x + b.width <= a.x + .01 || a.y + a.height <= b.y + .01 || b.y + b.height <= a.y + .01;

  it("has earlier pictures from 420 px on, three beside a very wide one", () => {
    expect([pageFace(512, 300, 1), pageFace(512, 612, 1), pageFace(1055, 612, 1), pageFace(1432, 372, 1)].map(({ wide, count }) => [wide, count])).toEqual([[false, 0], [false, 3], [false, 6], [true, 3]]);
  });

  it("holds at every size: nothing outside, nothing on each other, the picture is the largest part", () => {
    const wrong: string[] = [];
    for (let width = 420; width <= 1500; width += 13) for (let height = 280; height <= 780; height += 11) for (const scale of [.8, 1, 1.4]) {
      const f = pageFace(width, height, scale), boxes = [f.slot, f.info, f.actions, ...(f.strip ? [f.strip] : [])], where = `${width}x${height} ${scale}`;
      if (!boxes.every((box) => inside(box, width, height))) wrong.push(`${where}: outside`);
      if (boxes.some((a, i) => boxes.some((b, j) => i < j && !apart(a, b)))) wrong.push(`${where}: on each other`);
      if (f.actions.height < 44 || f.slot.height < 120 || f.slot.width < 160) wrong.push(`${where}: too small ${JSON.stringify(f)}`);
      if (f.strip && f.strip.width / f.count < 90) wrong.push(`${where}: earlier pictures too narrow`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});
