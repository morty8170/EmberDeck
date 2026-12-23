// The media card of the PC over the cards of a small panel up to a full page: everything stands inside its card, a larger
// card never shows less, and cards of the usual sizes keep the cover at the left of the title.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mediaPlan, type MediaPlan, type MediaRoom } from "./mediaPlan";

const players = [false, true];
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = range(150, 1850, 20), heights = range(74, 890, 12);
/** The room in cards of 3 to 6 columns and 2 to 4 rows on a page of 1540 × 720 px. */
const usual = [334, 460, 586, 712].flatMap((width) => [137, 236, 339].map((height) => ({ width, height })));

/** Width of the row of buttons beside the room it has, and the height of everything, as design/panelCards.css sets it. */
function taken(plan: MediaPlan, { width, height, target = 44 }: MediaRoom) {
  const beside = 1 + Number(plan.previous) + (plan.split ? 0 : 2 * Number(plan.modes) + Number(plan.heart) + Number(plan.library));
  const lines = [plan.artist, plan.album].filter(Boolean), gap = height < 110 ? 1 : 3;
  const words = plan.lines * plan.title * 1.16 + lines.reduce((sum, font) => sum + font * 1.3 + gap, 0);
  const row = beside * (plan.button + plan.space) + plan.play, time = plan.timeline === "row" ? target + plan.gap * .3 : 0, queue = plan.queue ? 176 + plan.gap : 0;
  if (plan.look === "bar") return { row, room: Math.min(.44 * width, 680), high: Math.max(words, target + plan.play, plan.art) };
  if (plan.look === "beside") return { row, room: width - plan.art - plan.near - (plan.timeline === "inline" ? 220 : 0), high: Math.max(plan.art, words + time + plan.play + plan.gap * .6 + queue) };
  const below = plan.play + plan.gap * .7 + time + queue + (plan.split ? target + plan.gap * .5 : 0);
  return { row, room: width, high: (plan.look === "stack" ? Math.max(words, plan.art) : plan.art + plan.gap + words) + below };
}
const shown = (plan: MediaPlan) => ({ cover: plan.art > 0, artist: plan.artist > 0, album: plan.album > 0, timeline: !!plan.timeline, previous: plan.previous, modes: plan.modes, heart: plan.heart, library: plan.library, queue: plan.queue });

describe("mediaPlan", () => {
  it("keeps cover, title and artist side by side on cards of the usual sizes", () => {
    for (const spotify of players) for (const room of usual) {
      const plan = mediaPlan(room, spotify), at = `${room.width}x${room.height}${spotify ? " Spotify" : ""}`;
      expect(["beside", "stack"], at).toContain(plan.look);
      expect(plan.art, at).toBeGreaterThanOrEqual(80);
      expect(Math.min(plan.artist, plan.title), at).toBeGreaterThanOrEqual(13);
      expect([plan.previous, plan.heart, plan.library], at).toEqual([true, spotify, spotify]);
    }
    // From four rows, and from five columns by three rows, with the timeline.
    for (const room of usual) expect(!!mediaPlan(room).timeline).toBe(room.height > 300 || room.width > 580);
  });

  it("stands inside its card, with letters and buttons one can read and hit", () => {
    for (const target of [44, 36.7]) for (const spotify of players) for (const width of widths) for (const height of heights) {
      const room = { width, height, target }, plan = mediaPlan(room, spotify), { row, room: space, high } = taken(plan, room), at = `${width}x${height} ${plan.look}`;
      expect(row, at).toBeLessThanOrEqual(space + 1);
      expect(high, at).toBeLessThanOrEqual(height + 1);
      expect(plan.button, at).toBeGreaterThanOrEqual(target);
      expect(Math.min(...[plan.title, plan.artist, plan.album].filter(Boolean)), at).toBeGreaterThanOrEqual(12);
    }
  });

  it("never shows less on a larger card, nor a title in much smaller letters", () => {
    const worse: string[] = [];
    for (const spotify of players) for (const width of widths) for (const height of heights) {
      const plan = mediaPlan({ width, height }, spotify), before = shown(plan);
      for (const room of [{ width: width + 20, height }, { width, height: height + 12 }]) {
        const larger = mediaPlan(room, spotify), after = shown(larger);
        for (const part of Object.keys(before) as (keyof typeof before)[]) if (before[part] && !after[part]) worse.push(`${part} ${width}x${height} > ${room.width}x${room.height}`);
        // Two lines in place of one show more of a long title.
        if (larger.title < (larger.lines > plan.lines ? .7 : .78) * plan.title) worse.push(`title ${width}x${height} > ${room.width}x${room.height}`);
      }
    }
    expect(worse).toEqual([]);
  });

  it("offers heart, library and next titles only with a connected account", () => {
    const large = { width: 1468, height: 880 };
    expect(mediaPlan(large, true)).toMatchObject({ heart: true, library: true, queue: true });
    expect(mediaPlan(large)).toMatchObject({ heart: false, library: false, queue: false });
  });

  it("draws the buttons as high as planned, not the 56 px icon buttons have elsewhere (styles/glass.css)", () => {
    const css = readFileSync(join(__dirname, "../design/panelCards.css"), "utf8");
    expect(css).toMatch(/\.media-panel \.media-buttons \.icon-button \{[^}]*height:max\(44px,calc\(var\(--button\) \* var\(--card-text\)\)\);min-height:0\}/);
  });

  it("has a usual size before the card is measured", () => {
    expect(mediaPlan({ width: 0, height: 0 })).toEqual(mediaPlan({ width: 460, height: 236 }));
  });
});
