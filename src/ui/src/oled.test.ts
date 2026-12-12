import { describe, expect, it } from "vitest";
import { defaultProfile } from "./profile";
import { hasOledControl, oledNoticeVisible, oledTarget, standbyOledAllowed } from "./oled";
import type { Snapshot, Widget } from "./types";

const widget = (kind: Widget["kind"], config: Widget["config"] = {}): Widget => ({ id: kind, kind, x: 0, y: 0, w: 3, h: 2, config });
const notice = (over: Partial<Parameters<typeof oledNoticeVisible>[0]> = {}) =>
  oledNoticeVisible({ active: true, editing: false, overlayOpen: false, mode: "standard", widgets: [], gamingQuick: true, ...over });

describe("OLED notice on the deck", () => {
  it("is only the fallback when nothing on the page can end OLED protection", () => {
    expect(notice()).toBe(true);
    expect(notice({ widgets: [widget("oled")] })).toBe(false);
    expect(notice({ widgets: [widget("controls")] })).toBe(false); // default tiles include OLED
    expect(notice({ widgets: [widget("controls", { controlTiles: ["volume", "mic"] })] })).toBe(true);
    expect(notice({ active: false })).toBe(false);
  });
  it("never covers dialogs, settings or editing", () => {
    expect(notice({ overlayOpen: true })).toBe(false);
    expect(notice({ editing: true })).toBe(false);
  });
  it("knows which fixed views show their own OLED tile", () => {
    expect(notice({ mode: "standby" })).toBe(false);
    expect(notice({ mode: "gaming" })).toBe(false);
    expect(notice({ mode: "gaming", gamingQuick: false })).toBe(true);
    expect(notice({ mode: "media" })).toBe(true);
  });
  it("recognises OLED controls", () => {
    expect(hasOledControl([widget("clock")])).toBe(false);
    expect(hasOledControl([widget("controls", { controlTiles: ["oled"] })])).toBe(true);
  });
});

const quiet = {
  sensors: [], oledActive: false, haStatus: "", codex: { status: "", sessions: [] }, claude: { status: "", sessions: [] },
  dashboardDeviceName: "\\\\.\\DISPLAY2",
  monitors: [{ id: "a", deviceName: "\\\\.\\DISPLAY1" }, { id: "b", deviceName: "\\\\.\\DISPLAY2" }],
  activity: { foreground: "explorer", idleSeconds: 900, processes: [], attention: "normal" },
  audio: { devices: [], sessions: [] },
} as unknown as Snapshot;

describe("Standby turns on OLED protection (optional)", () => {
  const settings = { ...defaultProfile().settings, autoMode: true, standbyAfter: 600, modeRules: { standbyOled: true } };
  it("starts only when switched on, in standby and after the idle time", () => {
    expect(standbyOledAllowed("standby", quiet, settings)).toBe(true);
    expect(standbyOledAllowed("standby", quiet, { ...settings, modeRules: {} })).toBe(false); // off by default
    expect(standbyOledAllowed("standard", quiet, settings)).toBe(false);
    expect(standbyOledAllowed("standby", { ...quiet, activity: { ...quiet.activity!, idleSeconds: 30 } }, settings)).toBe(false); // picked by hand
    expect(standbyOledAllowed("standby", { ...quiet, oledActive: true }, settings)).toBe(false);
    expect(standbyOledAllowed("standby", quiet, { ...settings, autoMode: false })).toBe(false);
  });
  it("does not black out the screen when Standby came from its own time window or program while someone works", () => {
    const working = { ...quiet, activity: { ...quiet.activity!, idleSeconds: 5 } } as Snapshot;
    const allDay = { ...settings, modeRules: { standbyOled: true, triggers: { standby: { time: { from: 0, to: 23 }, apps: ["explorer"] } } } };
    expect(standbyOledAllowed("standby", working, allDay)).toBe(false);
    expect(standbyOledAllowed("standby", quiet, allDay)).toBe(true); // after the idle time it still may
  });
  it("waits while something plays or runs full screen", () => {
    expect(standbyOledAllowed("standby", { ...quiet, media: { available: true, playing: true } }, settings)).toBe(false);
    expect(standbyOledAllowed("standby", { ...quiet, audio: { devices: [], sessions: [{ id: "1", deviceId: "d", name: "Browser", pid: 1, volume: 1, mute: false, playing: true }] } }, settings)).toBe(false);
    for (const attention of ["busy", "fullscreen", "presentation"] as const)
      expect(standbyOledAllowed("standby", { ...quiet, activity: { ...quiet.activity!, attention } }, settings)).toBe(false);
    expect(standbyOledAllowed("standby", { ...quiet, game: { id: "steam:1", title: "Game", source: "steam", process: "game" } }, settings)).toBe(false);
    expect(standbyOledAllowed("standby", { ...quiet, discord: { ready: true, voice: { id: "1", name: "Lounge" } } }, settings)).toBe(false);
  });
  it("targets the only other monitor without an OLED tile", () => {
    const profile = defaultProfile();
    for (const pages of Object.values(profile.layouts)) for (const page of pages) page.widgets = page.widgets.filter((w) => w.kind !== "oled");
    expect(oledTarget(profile, quiet).target?.id).toBe("a");
  });
});
