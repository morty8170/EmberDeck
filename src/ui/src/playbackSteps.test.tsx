// A timeline that runs without a render (playbackTime.tsx usePlaybackSteps): small steps, corrections taken on gently, a jump at once,
// and nothing at all while it is paused, hidden or under a finger. Invented times.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stepWait, usePlaybackSteps } from "./playbackTime";
import { cleanup, render } from "./test/dom";

const NOW = 5_000_000;
let drawn: { at: number; place: number }[] = [];
type Place = { playing?: boolean; position?: number; positionAt?: number; duration?: number; title?: string; source?: string };
function Line({ media, held = false, length = 1800 }: { media: Place | undefined; held?: boolean; length?: number }) {
  usePlaybackSteps(media, () => length, (place) => { drawn.push({ at: Date.now() - NOW, place }); }, held);
  return null;
}
const title: Place = { title: "Slow Ember", source: "Demo.Player", playing: true, position: 50, positionAt: NOW, duration: 200 };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const last = () => drawn.at(-1)!.place;

beforeEach(() => { drawn = []; vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.className = ""; });

describe("the steps of a timeline", () => {
  it("are half a pixel long, at most 20 a second unless that were a whole one, and few beside a game", () => {
    // A ring of 1800 px and a title of 200 s: 9 px a second.
    expect(stepWait(9)).toBeCloseTo(55.6, 0);
    expect(stepWait(2)).toBe(250);
    expect(stepWait(0)).toBe(1000);
    // 15 px a second: 50 ms are three quarters of a pixel. A short clip, 60 px a second: a pixel a step.
    expect(stepWait(15)).toBe(50);
    expect(stepWait(60)).toBeCloseTo(16.7, 0);
    for (const speed of [1, 9, 15, 60]) expect(stepWait(speed, true)).toBeGreaterThanOrEqual(250);
  });

  it("follow the title closely and evenly", async () => {
    await render(<Line media={title} />, { strict: false });
    await pass(2000);
    expect(drawn.length).toBeGreaterThan(30);
    for (let i = 1; i < drawn.length; i++) {
      const by = drawn[i]!.place - drawn[i - 1]!.place;
      expect(by).toBeGreaterThanOrEqual(0);
      // Never a whole pixel at once.
      expect(by * 9).toBeLessThan(1);
      expect(drawn[i]!.place).toBeCloseTo(50 + drawn[i]!.at / 1000, 5);
    }
  });

  it("take on a small correction of the player gently, and never run backwards for it", async () => {
    await render(<Line media={title} />, { strict: false });
    await pass(3000);
    // The player says 0.6 s less than what is shown (a report that was late).
    const before = last();
    await render(<Line media={{ ...title, position: 52.4, positionAt: NOW + 3000 }} />, { strict: false });
    // (At most one step further than the last one drawn.)
    expect(last() - before).toBeGreaterThanOrEqual(0);
    expect(last() - before).toBeLessThan(.06);
    const from = drawn.length;
    await pass(6000);
    for (let i = from; i < drawn.length; i++) expect(drawn[i]!.place).toBeGreaterThanOrEqual(drawn[i - 1]!.place);
    expect(last()).toBeCloseTo(58.4, 1);
  });

  it("show a jump, another title and another player at once", async () => {
    await render(<Line media={title} />, { strict: false });
    await pass(1000);
    await render(<Line media={{ ...title, position: 120, positionAt: NOW + 1000 }} />, { strict: false });
    expect(last()).toBeCloseTo(120, 3);
    await render(<Line media={{ ...title, title: "Paper Lanterns", position: 119.5, positionAt: NOW + 1000 }} />, { strict: false });
    expect(last()).toBeCloseTo(119.5, 3);
    await render(<Line media={{ ...title, title: "Paper Lanterns", source: "Demo.Radio", position: 119, positionAt: NOW + 1000 }} />, { strict: false });
    expect(last()).toBeCloseTo(119, 3);
  });

  it("stop while it is paused, at the end, without a length and under a finger", async () => {
    for (const [media, held] of [[{ ...title, playing: false }, false], [{ ...title, position: 200 }, false], [{ ...title, duration: 0 }, false], [undefined, false], [title, true]] as const) {
      await render(<Line media={media} held={held} />, { strict: false });
      const count = drawn.length;
      await pass(3000);
      expect(drawn.length, JSON.stringify(media)).toBe(count);
      cleanup();
    }
  });

  it("stop while the page is hidden and stand right when it shows again", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    await render(<Line media={title} />, { strict: false });
    await pass(1000);
    hidden.mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    const count = drawn.length;
    await pass(20_000);
    expect(drawn.length).toBe(count);
    hidden.mockReturnValue(false);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(last()).toBeCloseTo(71, 2);
    await pass(500);
    expect(drawn.length).toBeGreaterThan(count + 5);
  });

  it("run with „Bewegung reduzieren“, and with four steps a second while a game runs", async () => {
    await render(<div className="app reduce-motion"><Line media={title} /></div>, { strict: false });
    await pass(1000);
    expect(drawn.length).toBeGreaterThan(15);
    cleanup();
    drawn = [];
    await render(<div className="app reduce-motion game-running"><Line media={title} /></div>, { strict: false });
    await pass(2000);
    expect(drawn.length).toBeGreaterThan(5);
    expect(drawn.length).toBeLessThan(11);
  });
});
