// Component tests (happy-dom, no host) for useAutoMode: the automatic change between views follows host updates after
// the delay, checks again every half minute while a view has its own time window, keeps a view picked by hand until the
// activity changes, and rests while the layout editor is open. DeckContext is a fake. Activities are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const demand = vi.hoisted(() => ({ calls: [] as [string, boolean | undefined][] }));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../featureHooks", async (original) => ({ ...(await original<object>()), useDemand: (topic: string, active?: boolean) => { demand.calls.push([topic, active]); } }));

import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Mode, Profile, Snapshot } from "../types";
import { useAutoMode } from "./useAutoMode";

const quiet = { ...emptySnapshot, activity: { foreground: "explorer", idleSeconds: 0, processes: [] } } as Snapshot;
const music = { ...quiet, media: { available: true, playing: true } } as Snapshot;
function settings(change: (s: Profile["settings"]) => void = () => undefined) {
  const s = defaultProfile().settings;
  s.autoMode = true;
  s.modeDelay = 10;
  change(s);
  return s;
}
let auto: ReturnType<typeof useAutoMode>;
function Probe({ s, editing = false }: { s: Profile["settings"]; editing?: boolean }) { auto = useAutoMode(s, editing); return null; }
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const host = (snapshot: Snapshot) => act(async () => { fakeDeck.actions.setSnapshot(snapshot); });
const pick = (mode: Mode) => act(async () => auto.selectMode(mode));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 12, 21, 59, 40), toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  demand.calls = [];
  fakeDeck.reset({ snapshot: quiet });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useAutoMode", () => {
  it("starts on Start and changes to the detected view on host updates after the delay", async () => {
    await render(<Probe s={settings()} />);
    expect(auto.mode).toBe("standard");
    await host(music);
    expect(auto.mode).toBe("standard");
    await later(9_000);
    await host({ ...music });
    expect(auto.mode).toBe("standard");
    await later(1_000);
    await host({ ...music });
    expect(auto.mode).toBe("media");
  });

  it("checks again every half minute while a view has its own time window, without host updates", async () => {
    const s = settings((x) => { x.modeRules = { triggers: { media: { time: { from: 22, to: 23 } } } }; });
    await render(<Probe s={s} />);
    expect(auto.mode).toBe("standard");
    await later(30_000); // 22:00:10: Media applies from now on
    expect(auto.mode).toBe("standard");
    await later(30_000); // 22:00:40: the delay has passed
    expect(auto.mode).toBe("media");
  });

  it("does not check by the clock while no view has a time window", async () => {
    // Music plays from the start: Media is the candidate, but without a host update or a time window nothing checks again.
    fakeDeck.reset({ snapshot: music });
    const s = settings((x) => { x.modeRules = { triggers: { media: { apps: ["vlc"] } } }; });
    await render(<Probe s={s} />);
    await later(120_000);
    expect(auto.mode).toBe("standard");
    await host({ ...music });
    expect(auto.mode).toBe("media");
  });

  it("keeps a view picked by hand until the detected activity changes", async () => {
    fakeDeck.reset({ snapshot: music });
    await render(<Probe s={settings()} />);
    await pick("gaming");
    expect(auto.mode).toBe("gaming");
    await later(60_000);
    await host({ ...music });
    expect(auto.mode).toBe("gaming");
    // The music stops: the automatic change takes over again, after the delay.
    await host(quiet);
    expect(auto.mode).toBe("gaming");
    await later(10_000);
    await host({ ...quiet });
    expect(auto.mode).toBe("standard");
  });

  it("comes back to the view of before, picked by hand or by itself (the what's-new tour shows Start meanwhile)", async () => {
    // Music plays, so Media came by itself.
    fakeDeck.reset({ snapshot: music });
    await render(<Probe s={settings()} />);
    await later(10_000);
    await host({ ...music });
    expect(auto.mode).toBe("media");
    let back = auto.keepView();
    await pick("standard");
    await act(async () => back());
    expect(auto.mode).toBe("media");
    // Still by itself: it goes when the music has stopped.
    await host(quiet);
    await later(10_000);
    await host({ ...quiet });
    expect(auto.mode).toBe("standard");
    // Picked by hand, it stays until the activity changes, as before.
    await pick("gaming");
    back = auto.keepView();
    await pick("standard");
    await act(async () => back());
    await host({ ...quiet });
    await later(10_000);
    await host({ ...quiet });
    expect(auto.mode).toBe("gaming");
  });
  it("rests while the layout editor is open and without the automatic change", async () => {
    await render(<Probe s={settings()} editing />);
    await host(music);
    await later(20_000);
    await host({ ...music });
    expect(auto.mode).toBe("standard");
    await render(<Probe s={settings((x) => { x.autoMode = false; })} />);
    await later(20_000);
    await host({ ...music });
    expect(auto.mode).toBe("standard");
    await pick("standby");
    expect(auto.mode).toBe("standby");
  });

  it("keeps selectMode one function across profile changes and uses the latest settings", async () => {
    fakeDeck.reset({ snapshot: music });
    await render(<Probe s={settings()} />);
    const first = auto.selectMode;
    // Media switched off as an automatic view: the activity detected when picking by hand is Start, not Media.
    await render(<Probe s={settings((x) => { x.modeRules = { disabled: ["media"] }; })} />);
    expect(auto.selectMode).toBe(first);
    await pick("gaming");
    // The activity has not changed against Start, so the hand-picked view stays, also after the delay.
    await host({ ...music });
    await later(10_000);
    await host({ ...music });
    expect(auto.mode).toBe("gaming");
  });

  it("keeps Discord's voice state checked only while the Discord rule can apply", async () => {
    await render(<Probe s={settings()} />);
    expect(demand.calls.at(-1)).toEqual(["discord", true]);
    await render(<Probe s={settings((x) => { x.autoMode = false; })} />);
    expect(demand.calls.at(-1)).toEqual(["discord", false]);
  });
});
