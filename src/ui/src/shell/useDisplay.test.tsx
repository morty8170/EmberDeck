// Component tests (happy-dom, no host) for the display hooks: text size from the window, the Standby minute clock,
// brightness per view, OLED protection once per standby phase and the glass measurement. Bridge, DeckContext and the
// glass measurement are fakes. Monitors are invented.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const host = vi.hoisted(() => ({ native: true, calls: [] as [string, unknown][], fail: false, oledAllowed: true, measured: 0 }));
vi.mock("../bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => host.native,
  call: async (method: string, args?: unknown) => { host.calls.push([method, args]); if (host.fail) throw new Error("DDC/CI"); return true; },
}));
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../oled", async (original) => ({ ...(await original<object>()), standbyOledAllowed: (mode: string) => mode === "standby" && host.oledAllowed }));
vi.mock("../glass", async (original) => ({ ...(await original<object>()), measureGlassQuality: async () => { host.measured++; } }));

import { autoTextScale, defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import type { Mode, Monitor, Profile, Snapshot } from "../types";
import { useGlassQuality, useStandbyClock, useStandbyOled, useTextScale, useViewBrightness } from "./useDisplay";

const monitor = (id: string, deviceName: string): Monitor => ({ id, deviceName, primary: false, x: 0, y: 0, width: 1280, height: 720 });
const twoMonitors = { ...emptySnapshot, monitors: [monitor("deck", "DISPLAY1"), monitor("main", "DISPLAY2")], dashboardDeviceName: "DISPLAY1", titleBar: false } as Snapshot;
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  host.native = true;
  host.calls = [];
  host.fail = false;
  host.oledAllowed = true;
  host.measured = 0;
  fakeDeck.reset({ snapshot: twoMonitors });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useTextScale", () => {
  let seen = 0;
  function Probe() { seen = useTextScale(); return null; }
  const resize = (width: number, height: number) => act(async () => {
    Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
    window.dispatchEvent(new Event("resize"));
  });

  it("follows the window's size", async () => {
    await resize(1024, 600);
    await render(<Probe />);
    expect(seen).toBe(1);
    await resize(1280, 760);
    expect(seen).toBe(autoTextScale(1280, 760));
    expect(seen).toBeGreaterThan(1);
  });
});

describe("useStandbyClock", () => {
  let tick: Date | null = null;
  function Probe({ mode, evening }: { mode: Mode; evening: boolean }) { tick = useStandbyClock(mode, evening); return null; }

  it("ticks every minute only in Standby or with the evening profile", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 12, 21, 0, 0), toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    await render(<Probe mode="standard" evening={false} />);
    const first = tick!.getTime();
    await later(120_000);
    expect(tick!.getTime()).toBe(first);
    await render(<Probe mode="standard" evening />);
    expect(tick!.getTime()).toBe(new Date(2026, 11, 12, 21, 2, 0).getTime());
    await later(60_000);
    expect(tick!.getMinutes()).toBe(3);
    // A change of view sets the clock anew at once.
    await later(30_000);
    await render(<Probe mode="standby" evening />);
    expect(tick!.getSeconds()).toBe(30);
  });
});

describe("useViewBrightness", () => {
  function Probe({ mode, value, ready = true }: { mode: Mode; value?: number; ready?: boolean }) { useViewBrightness(ready, mode, value); return null; }
  const brightness = () => host.calls.filter(([method]) => method.startsWith("display."));

  it("tells the host each view's brightness once per view and value", async () => {
    await render(<Probe mode="standard" value={70} ready={false} />);
    expect(brightness()).toEqual([]);
    await render(<Probe mode="standard" value={70} />);
    expect(brightness()).toEqual([["display.viewBrightness", { id: "deck", value: 70 }]]);
    await render(<Probe mode="standard" value={70} />);
    expect(brightness()).toHaveLength(1);
    await render(<Probe mode="media" value={30} />);
    expect(brightness().at(-1)).toEqual(["display.viewBrightness", { id: "deck", value: 30 }]);
  });

  it("asks for the brightness from before when a view without its own one follows (Standby 40 %, then Start)", async () => {
    // Discord report: Standby lowered the panel to 40 % and Start ("Wie vorher") left it there. Leaving such a view
    // must reach the host, which gives the earlier brightness back.
    await render(<Probe mode="standard" />);
    await render(<Probe mode="standby" value={40} />);
    await render(<Probe mode="standard" />);
    await render(<Probe mode="standard" />);
    expect(brightness()).toEqual([
      ["display.viewBrightness", { id: "deck", value: null }],
      ["display.viewBrightness", { id: "deck", value: 40 }],
      ["display.viewBrightness", { id: "deck", value: null }],
    ]);
  });

  it("says so when the display does not take brightness over DDC/CI, not when nothing was to be given back", async () => {
    host.fail = true;
    await render(<Probe mode="media" />);
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    await render(<Probe mode="standard" value={70} />);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Das Display nimmt keine Helligkeit per DDC/CI an.");
  });

  it("never sets the main monitor's brightness with the usage devices, and gives back the panel's on the switch", async () => {
    // Finding C2-2: with the device centre as the window there is no panel; a view's brightness would hit the main monitor.
    function Usage({ mode, value, onPanel }: { mode: Mode; value?: number; onPanel: boolean }) { useViewBrightness(true, mode, value, onPanel); return null; }
    await render(<Usage mode="standby" value={40} onPanel={false} />);
    await render(<Usage mode="media" value={30} onPanel={false} />);
    expect(brightness()).toEqual([]);
    cleanup();
    host.calls = [];
    await render(<Usage mode="standby" value={40} onPanel />);
    await render(<Usage mode="standby" value={40} onPanel={false} />);
    await render(<Usage mode="media" value={30} onPanel={false} />);
    expect(brightness()).toEqual([
      ["display.viewBrightness", { id: "deck", value: 40 }],
      ["display.viewBrightness", { id: "deck", value: null }],
    ]);
  });

  it("does nothing without the Windows host or without a known dashboard monitor", async () => {
    host.native = false;
    await render(<Probe mode="standard" value={70} />);
    host.native = true;
    fakeDeck.reset({ snapshot: { ...twoMonitors, dashboardDeviceName: "DISPLAY9" } });
    await render(<Probe mode="gaming" value={50} />);
    expect(brightness()).toEqual([]);
  });
});

describe("useStandbyOled", () => {
  function Probe({ mode, profile }: { mode: Mode; profile: Profile }) { useStandbyOled(mode, profile); return null; }
  const oled = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "oled.toggle");

  it("blacks out the other monitor once per standby phase", async () => {
    const profile = defaultProfile();
    await render(<Probe mode="standard" profile={profile} />);
    expect(oled()).toEqual([]);
    await render(<Probe mode="standby" profile={profile} />);
    expect(oled()).toEqual([["oled.toggle", { id: "main", key: 79, exitOnInput: true }]]);
    // Further host updates in the same phase do not start it again.
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: false }); });
    expect(oled()).toHaveLength(1);
    await render(<Probe mode="standard" profile={profile} />);
    await render(<Probe mode="standby" profile={profile} />);
    expect(oled()).toHaveLength(2);
  });

  it("never blacks out a monitor with the usage devices (no panel shows Standby)", async () => {
    // Finding C2-2.
    function Usage({ mode }: { mode: Mode }) { useStandbyOled(mode, defaultProfile(), false); return null; }
    await render(<Usage mode="standby" />);
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: false }); });
    expect(oled()).toEqual([]);
  });

  it("waits until it is allowed, then starts on the next host update", async () => {
    host.oledAllowed = false;
    await render(<Probe mode="standby" profile={defaultProfile()} />);
    expect(oled()).toEqual([]);
    host.oledAllowed = true;
    await act(async () => { fakeDeck.actions.patchSnapshot({ time: "2026-12-12T03:00:00Z" } as Partial<Snapshot>); });
    expect(oled()).toHaveLength(1);
  });

  it("never blacks out a monitor from a window (title bar): that is another copy's panel", async () => {
    // Two copies at once: the one in a window on the main monitor must not cover the panel the other one shows.
    fakeDeck.reset({ snapshot: { ...twoMonitors, titleBar: true } as Snapshot });
    await render(<Probe mode="standby" profile={defaultProfile()} />);
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: false }); });
    expect(oled()).toEqual([]);
    // Full screen on the panel again (borderless): the next host update starts it.
    await act(async () => { fakeDeck.actions.patchSnapshot({ titleBar: false } as Partial<Snapshot>); });
    expect(oled()).toHaveLength(1);
  });
});

describe("useGlassQuality", () => {
  function Probe({ ready, opaque }: { ready: boolean; opaque: boolean }) { useGlassQuality(ready, opaque); return null; }

  it("measures once, six seconds after the start, and not with opaque cards", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await render(<Probe ready={false} opaque={false} />);
    await later(10_000);
    expect(host.measured).toBe(0);
    await render(<Probe ready opaque={false} />);
    await later(5_000);
    expect(host.measured).toBe(0);
    await later(1_000);
    expect(host.measured).toBe(1);
    cleanup();
    await render(<Probe ready opaque />);
    await later(10_000);
    expect(host.measured).toBe(1);
  });
});
