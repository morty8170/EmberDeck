// The media card of the PC over the cards of a small panel up to a full page: everything stands inside its card, a larger
// card never shows less, and cards of the usual sizes keep the cover at the left of the title.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mediaPlan, type MediaPlan, type MediaRoom } from "./mediaPlan";

/** Spotify plays with a connected account; the person switched the buttons for 5 seconds on and the player lets one jump. */
const players = [false, true].flatMap((spotify) => [false, true].map((skip) => ({ spotify, skip })));
const called = ({ spotify, skip }: (typeof players)[number]) => `${spotify ? " Spotify" : ""}${skip ? " 5 s" : ""}`;
const range = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const widths = range(150, 1850, 20), heights = range(74, 890, 12);
/** The room in cards of 3 to 6 columns and 2 to 4 rows on a page of 1540 × 720 px. */
const usual = [334, 460, 586, 712].flatMap((width) => [137, 236, 339].map((height) => ({ width, height })));

/** Width of the row of buttons beside the room it has, and the height of everything, as design/panelCards.css sets it. */
function taken(plan: MediaPlan, { width, height, target = 44 }: MediaRoom) {
  const extras = 2 * Number(plan.modes) + Number(plan.heart) + Number(plan.library) + Number(plan.more);
  const beside = 1 + Number(plan.previous) + 2 * Number(plan.skip) + (plan.split ? 0 : extras), second = plan.split ? extras * target + (extras - 1) * plan.space : 0;
  const lines = [plan.artist, plan.album].filter(Boolean), gap = height < 110 ? 1 : 3;
  const words = plan.lines * plan.title * 1.16 + lines.reduce((sum, font) => sum + font * 1.3 + gap, 0);
  const row = Math.max(second, beside * (plan.button + plan.space) + plan.play), time = plan.timeline === "row" ? target + plan.gap * .3 : 0, queue = plan.queue ? 176 + plan.gap : 0;
  if (plan.look === "bar") return { row, room: Math.min(.44 * width, 680), high: Math.max(words, target + plan.play, plan.art) };
  if (plan.look === "beside") return { row, room: width - plan.art - plan.near - (plan.timeline === "inline" ? 220 : 0), high: Math.max(plan.art, words + time + plan.play + plan.gap * .6 + queue) };
  const below = plan.play + plan.gap * .7 + time + queue + (plan.split ? target + plan.gap * .5 : 0);
  return { row, room: width, high: (plan.look === "stack" ? Math.max(words, plan.art) : plan.art + plan.gap + words) + below };
}
const shown = (plan: MediaPlan) => ({ cover: plan.art > 0, artist: plan.artist > 0, album: plan.album > 0, timeline: !!plan.timeline, previous: plan.previous, skip: plan.skip, modes: plan.modes, more: plan.more, heart: plan.heart, library: plan.library, queue: plan.queue });

describe("mediaPlan", () => {
  it("keeps cover, title and artist side by side on cards of the usual sizes", () => {
    for (const spotify of [false, true]) for (const room of usual) {
      const plan = mediaPlan(room, { spotify }), at = `${room.width}x${room.height}${spotify ? " Spotify" : ""}`;
      expect(["beside", "stack"], at).toContain(plan.look);
      expect(plan.art, at).toBeGreaterThanOrEqual(80);
      expect(Math.min(plan.artist, plan.title), at).toBeGreaterThanOrEqual(13);
      expect([plan.previous, plan.heart, plan.library], at).toEqual([true, spotify, spotify]);
    }
    // From four rows, and from five columns by three rows, with the timeline.
    for (const room of usual) expect(!!mediaPlan(room).timeline).toBe(room.height > 300 || room.width > 580);
  });

  it("stands inside its card, with letters and buttons one can read and hit", () => {
    for (const target of [44, 36.7]) for (const player of players) for (const width of widths) for (const height of heights) {
      const room = { width, height, target }, plan = mediaPlan(room, player), { row, room: space, high } = taken(plan, room), at = `${width}x${height} ${plan.look}${called(player)}`;
      expect(row, at).toBeLessThanOrEqual(space + 1);
      expect(high, at).toBeLessThanOrEqual(height + 1);
      expect(plan.button, at).toBeGreaterThanOrEqual(target);
      if (plan.timeline === "inline") expect(["beside", "bar"], at).toContain(plan.look);
      expect(Math.min(...[plan.title, plan.artist, plan.album].filter(Boolean)), at).toBeGreaterThanOrEqual(12);
    }
  });

  it("never shows less on a larger card, nor a title in much smaller letters", () => {
    const worse: string[] = [];
    for (const player of players) for (const width of widths) for (const height of heights) {
      const plan = mediaPlan({ width, height }, player), before = shown(plan);
      for (const room of [{ width: width + 20, height }, { width, height: height + 12 }]) {
        const larger = mediaPlan(room, player), after = shown(larger);
        // ("⋯" may give its place to the timeline and buttons that do more, or to a larger cover; the cover is the way to its window then.)
        const others = (now: typeof before) => Number(now.timeline) + Number(now.skip) + Number(now.modes) + Number(now.heart) + Number(now.library);
        for (const part of Object.keys(before) as (keyof typeof before)[]) if (before[part] && !after[part] && !(part === "more" && (others(after) > others(before) || larger.art > plan.art))) worse.push(`${part} ${width}x${height} > ${room.width}x${room.height}${called(player)}`);
        // Two lines in place of one show more of a long title.
        if (larger.title < (larger.lines > plan.lines ? .7 : .78) * plan.title) worse.push(`title ${width}x${height} > ${room.width}x${room.height}`);
      }
    }
    expect(worse).toEqual([]);
  });

  it("has the straight time line on every card with the room, also beside a large cover", () => {
    for (const width of widths) for (const height of heights) {
      const { timeline } = mediaPlan({ width, height }), at = `${width}x${height}`;
      if ((width >= 200 && height >= 300) || (width >= 560 && height >= 210)) expect(timeline, at).toBe("row");
      else expect([null, "inline"], at).toContain(timeline);
    }
  });

  it("keeps play in the middle of its row: the place opposite \"⋯\" stays free where the row has room for it", () => {
    for (const spotify of [false, true]) for (let width = 200; width <= 1400; width += 12) for (let height = 60; height <= 900; height += 12) {
      const plan = mediaPlan({ width, height }, { spotify }), at = `${width}x${height} ${spotify}`;
      if (!plan.free) continue;
      expect(plan.more && !plan.split, at).toBe(true);
      const buttons = 1 + Number(plan.previous) + 2 * Number(plan.skip) + 2 * Number(plan.modes) + Number(plan.heart) + Number(plan.library) + 1;
      expect((buttons + 1) * (plan.button + plan.space) + plan.play, at).toBeLessThanOrEqual(plan.look === "beside" ? width - plan.art - plan.near + 1 : width);
    }
    expect(mediaPlan({ width: 372, height: 260 })).toMatchObject({ look: "stack", more: true, free: true });
    expect(mediaPlan({ width: 314, height: 184 }).free).toBe(false);
  });
  it("is round cover, title and artist above back, play and next on the card of the Discord page (346 x 212 px)", () => {
    // (As agreed, and as the page gives it on a panel of 1280 x 800.)
    for (const size of [{ width: 314, height: 184 }, { width: 312, height: 177 }]) {
      const plan = mediaPlan(size);
      expect(plan).toMatchObject({ look: "stack", timeline: null, previous: true, skip: false, modes: false, heart: false, library: false, more: false, split: false });
      expect(plan.art).toBeGreaterThanOrEqual(110);
      expect(Math.min(plan.title, 1.3 * plan.artist)).toBeGreaterThanOrEqual(16);
    }
    // With Spotify's account its heart and library stand at both ends of the same row (MediaPanel.tsx).
    expect(mediaPlan({ width: 314, height: 184 }, { spotify: true })).toMatchObject({ look: "stack", heart: true, library: true, more: false });
  });

  it("offers heart, library and next titles only with a connected account", () => {
    const large = { width: 1468, height: 880 };
    expect(mediaPlan(large, { spotify: true })).toMatchObject({ heart: true, library: true, queue: true });
    expect(mediaPlan(large)).toMatchObject({ heart: false, library: false, queue: false });
  });

  it("has the buttons for 5 seconds only where the person wants them, on every usual card, never in place of the way back", () => {
    for (const { spotify } of players) for (const room of usual) {
      const at = `${room.width}x${room.height}${spotify ? " Spotify" : ""}`, plan = mediaPlan(room, { spotify, skip: true });
      expect([mediaPlan(room, { spotify }).skip, plan.skip, plan.previous], at).toEqual([false, true, true]);
      expect(plan.art, at).toBeGreaterThanOrEqual(72);
    }
    for (const width of widths) for (const height of heights) { const { skip, previous } = mediaPlan({ width, height }, { skip: true }); expect(!skip || previous, `${width}x${height}`).toBe(true); }
  });

  it("adds the way to the window with players and apps where it takes no other button's place and leaves the cover its size", () => {
    for (const spotify of [false, true]) for (const width of widths) for (const height of heights) {
      const at = `${width}x${height}${spotify ? " Spotify" : ""}`, { more, previous, art, look, timeline } = mediaPlan({ width, height }, { spotify });
      if (more) expect(previous, at).toBe(true);
      if (more && look === "beside") expect(art, at).toBeGreaterThanOrEqual(Math.min(height, .29 * (timeline === "inline" ? width - 230 : width)) - 1);
    }
    // (The cover opens it, too, on every card that has one: MediaPanel.tsx. Low cards have only that.)
    for (const room of usual) expect(mediaPlan(room).more, `${room.width}x${room.height}`).toBe(room.height >= 210);
    expect(mediaPlan({ width: 150, height: 90 }).more).toBe(false);
  });

  it("draws the buttons as high as planned, not the 56 px icon buttons have elsewhere (styles/glass.css)", () => {
    const css = readFileSync(join(__dirname, "../design/panelCards.css"), "utf8");
    expect(css).toMatch(/\.media-panel \.media-buttons \.icon-button \{[^}]*height:max\(44px,calc\(var\(--button\) \* var\(--card-text\)\)\);min-height:0\}/);
  });

  it("has a usual size before the card is measured", () => {
    expect(mediaPlan({ width: 0, height: 0 })).toEqual(mediaPlan({ width: 460, height: 236 }));
  });
});
