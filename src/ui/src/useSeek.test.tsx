// Jumping in a title: several quick taps add up although the player reports its position late, never before the beginning
// or past the end, and only in the title and the player they were meant for, until it is paused or plays on. Two cards at
// once and a player that refuses: widgets/panelMedia.test.tsx. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { cleanup, render } from "./test/dom";
import { fakeDeck } from "./test/fakeDeck";
import type { Media } from "./types";
import { canSeek, forgetPlace, SEEK_HOLD_MS, seekBy, useSeek, withHeld } from "./useSeek";

const NOW = new Date(2026, 11, 31, 9, 0, 0).getTime();
const controls = { play: true, next: true, previous: true, seek: true, shuffle: false, repeat: false };
const film = (over: Partial<Media> = {}): Media => ({ available: true, source: "Demo.Browser", title: "Slow Ember", playing: true, position: 30, positionAt: NOW, duration: 200, controls, ...over });

let seek: ReturnType<typeof useSeek<Media>>;
const sent = () => fakeDeck.actions.run.mock.calls.map(([, args]) => Math.round((args as { position: number }).position * 10) / 10);
function Probe({ media }: { media: Media }) { seek = useSeek(media); return null; }
const tap = (by: number) => act(async () => seek.skip(by));
const pass = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  fakeDeck.reset({});
  fakeDeck.actions.run.mockImplementation(async () => true);
  vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(() => { cleanup(); forgetPlace(); vi.useRealTimers(); });

describe("where a jump leads", () => {
  it("counts from the live position and stays inside the title", () => {
    expect(seekBy(film(), 5, NOW)).toBe(35);
    expect(seekBy(film(), -5, NOW + 10_000)).toBe(35);
    expect(seekBy(film({ playing: false }), 5, NOW + 10_000)).toBe(35);
    expect(seekBy(film({ position: 3 }), -5, NOW)).toBe(0);
    expect(seekBy(film({ position: 198 }), 5, NOW)).toBe(200);
  });

  it("is offered only where the player lets one jump and the title has an end", () => {
    expect([canSeek(film()), canSeek(film({ duration: 0 })), canSeek(film({ duration: undefined })), canSeek(film({ controls: { ...controls, seek: false } })), canSeek({ available: true }), canSeek(undefined)])
      .toEqual([true, false, false, false, false, false]);
  });

  it("counts in the same title of the same player, playing or paused as it was", () => {
    const place = { position: 90, at: NOW, title: "Slow Ember", source: "Demo.Browser", playing: true };
    expect(withHeld(film(), place)).toMatchObject({ position: 90, positionAt: NOW });
    for (const media of [film({ title: "Second Ember" }), film({ source: "Demo.Player" }), film({ playing: false })]) expect(withHeld(media, place)).toBe(media);
    expect(withHeld(undefined, place)).toBeUndefined();
  });
});

describe("several quick taps", () => {
  it("add up while the player has not reported yet, and the timeline shows it at once", async () => {
    await render(<Probe media={film()} />);
    await tap(5); await tap(5); await tap(5);
    expect(sent()).toEqual([35, 40, 45]);
    expect(seek.shown).toMatchObject({ position: 45 });
    await tap(-5);
    expect(sent().at(-1)).toBe(40);
  });

  it("go on from the last one, not from a late report of the first", async () => {
    await render(<Probe media={film()} />);
    await tap(5); await tap(5);
    await pass(400);
    // The report of the first tap arrives after the second.
    await render(<Probe media={film({ position: 35, positionAt: NOW + 300 })} />);
    expect(seek.shown).toMatchObject({ position: 40 });
    await tap(5);
    expect(sent()).toEqual([35, 40, 45.4]);
  });

  it("start from the player's own position again after a moment, and in another title at once", async () => {
    await render(<Probe media={film({ playing: false })} />);
    await tap(5);
    await pass(SEEK_HOLD_MS);
    expect(seek.shown).toMatchObject({ position: 30 });
    await tap(5);
    expect(sent()).toEqual([35, 35]);
    await render(<Probe media={film({ title: "Second Ember", position: 2, playing: false })} />);
    expect(seek.shown).toMatchObject({ position: 2 });
    await tap(5);
    expect(sent().at(-1)).toBe(7);
  });

  it("follow a place chosen on the timeline", async () => {
    await render(<Probe media={film({ playing: false })} />);
    await act(async () => seek.seek(120));
    await tap(5);
    expect(sent()).toEqual([120, 125]);
  });
});
