// The record (Disc.tsx): a tap on the cover, a pull on the ring and the keys, each only as far as the player and the right allow;
// a cancelled pull changes nothing, the way that is gone runs in small steps without a render, and the music only while it is wanted.
// Invented data.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), call: vi.fn(async () => true), nativeAvailable: () => true, subscribe: () => () => undefined }));
import { call } from "../bridge";
import { cssRules } from "../test/cssRules";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Media } from "../types";
import { Disc, type DiscProps } from "./Disc";
import { visualizerStyles } from "../bars";

const track: Media = { available: true, source: "Demo.Player", title: "Slow Ember", playing: false, position: 50, positionAt: 0, duration: 200, controls: { play: true, next: true, previous: true, seek: true, shuffle: false, repeat: false } };
const seek = vi.fn(), tap = vi.fn();
const show = (over: Partial<DiscProps> = {}) => render(<Disc media={track} cover="cover.jpg" playing={false} tap="Abspielen" onTap={tap} onSeek={seek} {...over} />);
const ring = () => getByRole("slider", "Position im Titel"), at = () => ring().getAttribute("aria-valuenow");
/** A finger at a place of the clock face: 0.25 is on the right, 0.5 at the bottom. */
const touch = (type: string, turn: number, more: PointerEventInit = {}) => act(async () => {
  const angle = turn * 2 * Math.PI;
  document.querySelector(".disc-reach")!.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: 200 + 180 * Math.sin(angle), clientY: 200 - 180 * Math.cos(angle), ...more }));
});
beforeEach(() => { fakeDeck.reset(); seek.mockClear(); tap.mockClear(); vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => null }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the record", () => {
  it("plays and pauses with a tap on the cover, which never seeks", async () => {
    await show();
    await click(getByRole("button", "Abspielen"));
    expect([tap.mock.calls.length, seek.mock.calls]).toEqual([1, []]);
  });

  it("follows the finger around the ring and jumps once, when it is let go", async () => {
    await show();
    expect(at()).toBe("50");
    await touch("pointerdown", .5);
    expect([at(), document.querySelector(".disc-time")?.textContent, seek.mock.calls.length]).toEqual(["100", "1:40", 0]);
    await touch("pointermove", .75);
    expect(at()).toBe("150");
    await touch("pointerup", .75);
    expect(seek.mock.calls.map(([to]) => Math.round(to as number))).toEqual([150]);
    expect(document.querySelector(".disc-time")).toBeNull();
  });

  it("stops at both ends instead of turning over into the other one", async () => {
    await show();
    await touch("pointerdown", .9);
    await touch("pointermove", .99);
    await touch("pointermove", .1);
    expect(at()).toBe("200");
    await touch("pointerup", .1);
    // (The very end would only skip to the next title.)
    expect(seek).toHaveBeenCalledWith(199);
  });

  it("changes nothing when the pull is cancelled, with another mouse button, or without the right", async () => {
    await show();
    await touch("pointerdown", .5);
    await touch("pointercancel", .5);
    await touch("pointerdown", .5, { button: 2 });
    await touch("pointerup", .5, { button: 2 });
    expect([at(), seek.mock.calls]).toEqual(["50", []]);
    const begin = vi.fn(() => false);
    await show({ begin });
    await touch("pointerdown", .5);
    await touch("pointerup", .5);
    await key(ring(), "ArrowRight");
    expect([begin.mock.calls.length, at(), seek.mock.calls]).toEqual([2, "50", []]);
  });

  it("stays with the first finger: a second one neither takes the ring nor lets it go", async () => {
    await show();
    await touch("pointerdown", .5);
    await touch("pointerdown", .9, { pointerId: 2 });
    await touch("pointermove", .9, { pointerId: 2 });
    await touch("pointerup", .9, { pointerId: 2 });
    expect([at(), seek.mock.calls]).toEqual(["100", []]);
    await touch("pointerup", .5);
    expect(seek.mock.calls).toEqual([[100]]);
    // And the next pull is free again, for any finger.
    await touch("pointerdown", .25, { pointerId: 2 });
    await touch("pointerup", .25, { pointerId: 2 });
    expect(seek).toHaveBeenLastCalledWith(50);
  });

  it("lets go when the device is turned under the finger: the last place counts, and nothing follows it on the turned page", async () => {
    const width = vi.spyOn(window, "innerWidth", "get").mockReturnValue(390);
    await show();
    await touch("pointerdown", .5);
    width.mockReturnValue(844);
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect([seek.mock.calls, document.querySelector(".disc-time")]).toEqual([[[100]], null]);
    // The finger is still down, now at another place of the ring; its end is no second jump.
    await touch("pointermove", .9);
    await touch("pointerup", .9);
    expect(seek.mock.calls).toEqual([[100]]);
    // The finger's move may come before the page tells its new size.
    seek.mockClear();
    await touch("pointerdown", .25);
    width.mockReturnValue(390);
    await touch("pointermove", .9);
    expect(seek.mock.calls).toEqual([[50]]);
    // A keyboard on the screen takes height alone: that is no turn.
    seek.mockClear();
    await touch("pointerdown", .25);
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect([seek.mock.calls, at()]).toEqual([[], "50"]);
    await touch("pointerup", .25);
  });

  it("ends a pull without a jump when the ring goes under the finger (an advert, a title that briefly has no length), and takes the next one", async () => {
    for (const gone of [{ onSeek: undefined }, { media: { ...track, duration: 0 } }, { media: undefined }]) {
      seek.mockClear();
      await show();
      await touch("pointerdown", .5);
      expect(at()).toBe("100");
      await show(gone);
      expect(document.querySelector(".disc-time")).toBeNull();
      await show();
      // It stands where the title is, not where the finger was; and the finger, still down, moves nothing any more.
      expect(at()).toBe("50");
      await touch("pointermove", .9);
      await touch("pointerup", .9);
      expect([at(), seek.mock.calls]).toEqual(["50", []]);
      await touch("pointerdown", .75, { pointerId: 7 });
      await touch("pointerup", .75, { pointerId: 7 });
      expect(seek.mock.calls.map(([to]) => Math.round(to as number))).toEqual([150]);
    }
  });

  it("never gives another title or player the jump that was meant for the one before", async () => {
    for (const other of [{ title: "Paper Lanterns" }, { source: "Demo.Browser" }]) {
      await show();
      await touch("pointerdown", .5);
      await show({ media: { ...track, ...other, position: 10 } });
      expect([at(), document.querySelector(".disc-time")]).toEqual(["10", null]);
      await touch("pointermove", .75);
      await touch("pointerup", .75);
      expect(seek.mock.calls).toEqual([]);
    }
    // The same title, told anew (its cover came, it was paused): the pull goes on.
    await show();
    await touch("pointerdown", .5);
    await show({ media: { ...track, playing: true, cover: "other.jpg" } });
    await touch("pointerup", .5);
    expect(seek.mock.calls).toEqual([[100]]);
  });

  it("goes 5 and 30 seconds with the keys, to the start and the end", async () => {
    await show();
    for (const name of ["ArrowRight", "ArrowLeft", "PageUp", "PageDown", "Home", "End"]) await key(ring(), name);
    expect(seek.mock.calls.map(([to]) => to)).toEqual([55, 45, 80, 20, 0, 199]);
  });

  it("only shows the way for a player that lets nobody jump, and has no ring without a length", async () => {
    await show({ onSeek: undefined });
    expect([ring().tabIndex, ring().getAttribute("aria-disabled"), document.querySelector(".disc-reach")]).toEqual([-1, "true", null]);
    await show({ media: { ...track, duration: 0 } });
    expect(queryByRole("slider", "Position im Titel")).toBeNull();
  });

  it("says why a tap does nothing", async () => {
    await show({ reason: "Der Player kann das nicht." });
    const cover = getByRole("button", "Abspielen");
    expect([cover.getAttribute("aria-disabled"), cover.getAttribute("aria-description")]).toEqual(["true", "Der Player kann das nicht."]);
  });

  it("keeps the finger on the ring: the browser takes it for scrolling unless the picture itself says no (a shape in it is ignored)", () => {
    const rules = cssRules(readFileSync(join(__dirname, "disc.css"), "utf8")).filter((rule) => rule.declarations.some(({ prop, value }) => prop === "touch-action" && value === "none"));
    expect(rules.map((rule) => rule.selector)).toEqual([".disc-hold"]);
  });

  it("lets no visualizer glide beside a game, with „Bewegung reduzieren“ too", () => {
    const kept = cssRules(readFileSync(join(__dirname, "../styles/nowplaying.css"), "utf8"))
      .filter((rule) => rule.selector.includes(".reduce-motion") && rule.declarations.some(({ prop, value }) => prop === "transition" && /\dms/.test(value))).map((rule) => rule.selector);
    expect(kept.length).toBe(1);
    for (const selector of kept) expect(selector).toContain(".reduce-motion:not(.game-running)");
  });

  it("moves the way that is gone and its dot many times a second, and draws itself anew only once", async () => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      let renders = 0;
      await render(<Profiler id="disc" onRender={() => { renders++; }}><Disc media={{ ...track, playing: true, position: 50, positionAt: 1_000_000 }} playing tap="Pause" onSeek={seek} /></Profiler>);
      const gone = document.querySelector(".disc-gone")!, knob = document.querySelector(".disc-knob")!, seen = new Set([gone.getAttribute("stroke-dasharray")]), turns = [knob.getAttribute("transform")], before = renders;
      expect([gone.getAttribute("stroke-dasharray"), turns[0]]).toEqual(["0.25000 2", "rotate(90.000)"]);
      for (let i = 0; i < 20; i++) { await act(async () => { await vi.advanceTimersByTimeAsync(50); }); seen.add(gone.getAttribute("stroke-dasharray")); turns.push(knob.getAttribute("transform")); }
      // One second: about ten steps of half a pixel on a record of 320 px, one render for the time that is read out.
      expect(seen.size).toBeGreaterThan(8);
      expect(renders - before).toBeLessThanOrEqual(1);
      expect(Number(gone.getAttribute("stroke-dasharray")!.split(" ")[0])).toBeCloseTo(51 / 200, 3);
      await act(async () => { await vi.advanceTimersByTimeAsync(20); });
      expect(at()).toBe("51");
    } finally { vi.useRealTimers(); }
  });

  it("asks for the music only while it is wanted, and draws each look in one path (the wave with its body, the blocks with the unlit ones)", async () => {
    const asked = () => vi.mocked(call).mock.calls.filter(([method]) => method === "audio.spectrum").map(([, args]) => (args as { enabled: boolean }).enabled);
    vi.mocked(call).mockClear();
    await show({ live: false });
    expect(asked().filter(Boolean)).toEqual([]);
    await show({ live: true });
    expect(asked().at(-1)).toBe(true);
    await show({ live: false });
    expect(asked().at(-1)).toBe(false);
    for (const look of visualizerStyles) {
      await show({ look });
      expect([document.querySelector(".ring-music")?.getAttribute("data-look"), document.querySelectorAll(".ring-music path").length, !!document.querySelector(".ring-edge")?.getAttribute("d")], look).toEqual([look, look === "wave" || look === "blocks" ? 2 : 1, true]);
    }
  });
});
