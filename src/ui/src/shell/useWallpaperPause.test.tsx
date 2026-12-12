// Component tests (happy-dom, no host) for useWallpaperPause: the decoration clock starts once with the current state,
// pauses for Gaming, Standby, a running game, reduced motion and a few minutes without input, resumes, and stops when the
// interface goes away. The clock and DeckContext are fakes.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clock = vi.hoisted(() => ({ started: 0, stopped: 0, paused: [] as boolean[] }));
vi.mock("../decorThrottle", () => ({
  startDecorThrottle: () => {
    clock.started++;
    return { setPaused: (value: boolean) => { clock.paused.push(value); }, stop: () => { clock.stopped++; } };
  },
}));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { DECOR_IDLE_MINUTES } from "../featureHooks";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Mode, Snapshot } from "../types";
import { useWallpaperPause } from "./useWallpaperPause";

let paused = false;
function Probe({ mode = "standard", game = false, reduced = false }: { mode?: Mode; game?: boolean; reduced?: boolean }) {
  paused = useWallpaperPause(mode, game, reduced);
  return null;
}
const active = (idleSeconds: number) => ({ ...emptySnapshot, activity: { foreground: "explorer", idleSeconds, processes: [] } }) as Snapshot;

beforeEach(() => {
  clock.started = 0;
  clock.stopped = 0;
  clock.paused = [];
  fakeDeck.reset({ snapshot: active(0) });
});
afterEach(cleanup);

describe("useWallpaperPause", () => {
  it("starts the clock running on Start and stops it when the interface goes away", async () => {
    await render(<Probe />, { strict: false });
    expect(paused).toBe(false);
    expect(clock.started).toBe(1);
    expect(clock.paused.every((value) => value === false)).toBe(true);
    cleanup();
    expect(clock.stopped).toBe(1);
  });

  it("starts paused when the motion must stand still from the beginning", async () => {
    await render(<Probe mode="gaming" />, { strict: false });
    expect(paused).toBe(true);
    expect(clock.paused[0]).toBe(true);
  });

  it("pauses for Gaming, Standby, a running game and reduced motion, and resumes afterwards", async () => {
    await render(<Probe />, { strict: false });
    for (const props of [{ mode: "gaming" as const }, { mode: "standby" as const }, { game: true }, { reduced: true }]) {
      await render(<Probe {...props} />, { strict: false });
      expect(paused).toBe(true);
      expect(clock.paused.at(-1)).toBe(true);
      await render(<Probe />, { strict: false });
      expect(paused).toBe(false);
      expect(clock.paused.at(-1)).toBe(false);
    }
    expect(clock.started).toBe(1);
  });

  it("pauses by itself after a few minutes without input at the PC", async () => {
    await render(<Probe />, { strict: false });
    await act(async () => { fakeDeck.actions.setSnapshot(active(DECOR_IDLE_MINUTES * 60)); });
    expect(paused).toBe(true);
    expect(clock.paused.at(-1)).toBe(true);
    await act(async () => { fakeDeck.actions.setSnapshot(active(3)); });
    expect(paused).toBe(false);
  });
});
