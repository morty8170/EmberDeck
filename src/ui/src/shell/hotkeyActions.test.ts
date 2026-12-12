// What a global hotkey does (shell/hotkeyActions.ts): views, microphone, OLED protection, media, Discord, PC actions,
// sleep timer and power plans. The host calls are spies. Devices and monitors are invented.
import { describe, expect, it, vi, type Mock } from "vitest";
import { defaultProfile, newWidget } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import type { AudioDevice, Mode, Monitor, Profile, Snapshot } from "../types";
import { runHotkeyAction, type HotkeyContext } from "./hotkeyActions";

type Run = (method: string, args?: unknown) => Promise<unknown>;
const mic = (id: string, mute: boolean, extra: Partial<AudioDevice> = {}): AudioDevice =>
  ({ id, name: `Mikrofon ${id}`, flow: "Capture", active: false, volume: 0.8, mute, ...extra }) as AudioDevice;
const monitor = (id: string, deviceName: string): Monitor => ({ id, deviceName, primary: false, x: 0, y: 0, width: 1920, height: 1080 });

/** The context of a press and its spies. */
function make({ snapshot = { ...emptySnapshot } as Snapshot, mode = "standard", run = vi.fn<Run>(async () => true) }: { snapshot?: Snapshot; mode?: Mode; run?: Mock<Run> } = {}) {
  const profile = defaultProfile();
  const toast = vi.fn();
  const update = vi.fn((change: (p: Profile) => void) => change(profile));
  const selectMode = vi.fn();
  const ctx: HotkeyContext = { snapshot, profile, mode, run: run as unknown as HotkeyContext["run"], toast, update, selectMode };
  return { ctx, profile, run, toast, selectMode };
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("runHotkeyAction", () => {
  it("switches to the named view and to the next one, wrapping at the end", () => {
    const { ctx, selectMode } = make();
    runHotkeyAction("viewGaming", ctx);
    expect(selectMode).toHaveBeenLastCalledWith("gaming");
    runHotkeyAction("nextView", ctx);
    expect(selectMode).toHaveBeenLastCalledWith("gaming");
    runHotkeyAction("nextView", { ...ctx, mode: "standby" });
    expect(selectMode).toHaveBeenLastCalledWith("standard");
  });

  it("mutes the default and the call microphone together and unmutes them when all are muted", () => {
    const devices = [mic("a", false, { active: true }), mic("b", true, { communications: true })];
    const open = make({ snapshot: { ...emptySnapshot, audio: { devices, sessions: [] } } as Snapshot });
    runHotkeyAction("micMute", open.ctx);
    expect(open.run.mock.calls).toEqual([["audio.set", { deviceId: "a", mute: true }]]);
    const muted = make({ snapshot: { ...emptySnapshot, audio: { devices: devices.map((d) => ({ ...d, mute: true })), sessions: [] } } as Snapshot });
    runHotkeyAction("micMute", muted.ctx);
    expect(muted.run.mock.calls).toEqual([["audio.set", { deviceId: "a", mute: false }], ["audio.set", { deviceId: "b", mute: false }]]);
  });

  it("says so when there is no microphone", () => {
    const { ctx, run, toast } = make();
    runHotkeyAction("micMute", ctx);
    expect(run).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("Kein Mikrofon gefunden.");
  });

  it("toggles Nicht stören in the profile", () => {
    const { ctx, profile } = make();
    profile.settings.dnd = false;
    runHotkeyAction("dnd", ctx);
    expect(profile.settings.dnd).toBe(true);
    runHotkeyAction("dnd", ctx);
    expect(profile.settings.dnd).toBe(false);
  });

  it("starts OLED protection on the only other monitor with the tile's settings, and says when there is none", () => {
    const none = make({ snapshot: { ...emptySnapshot, monitors: [monitor("1", "DISPLAY1")], dashboardDeviceName: "DISPLAY1" } as Snapshot });
    runHotkeyAction("oled", none.ctx);
    expect(none.run).not.toHaveBeenCalled();
    expect(none.toast).toHaveBeenCalledWith("OLED-Schutz: kein Zielmonitor.");

    const two = make({ snapshot: { ...emptySnapshot, monitors: [monitor("1", "DISPLAY1"), monitor("2", "DISPLAY2")], dashboardDeviceName: "DISPLAY1" } as Snapshot });
    runHotkeyAction("oled", two.ctx);
    expect(two.run).toHaveBeenLastCalledWith("oled.toggle", { id: "2", key: 79, exitOnInput: false });
    two.profile.layouts.standard[0].widgets.push({ ...newWidget("oled"), config: { hotkey: 27, exitOnInput: true } });
    runHotkeyAction("oled", two.ctx);
    expect(two.run).toHaveBeenLastCalledWith("oled.toggle", { id: "2", key: 27, exitOnInput: true });
  });

  it("ends active OLED protection even without a target", () => {
    const { ctx, run } = make({ snapshot: { ...emptySnapshot, oledActive: true } as Snapshot });
    runHotkeyAction("oled", ctx);
    expect(run).toHaveBeenCalledWith("oled.toggle", { id: undefined, key: 79, exitOnInput: false });
  });

  it("sends media, Discord, window and PC actions to the host", () => {
    const { ctx, run } = make();
    for (const action of ["mediaToggle", "mediaNext", "mediaPrevious", "discordMute", "discordDeafen", "toggleWindow", "lock", "displayOff"]) runHotkeyAction(action, ctx);
    expect(run.mock.calls).toEqual([
      ["media.control", { action: "toggle" }], ["media.control", { action: "next" }], ["media.control", { action: "previous" }],
      ["discord.action", { action: "mute" }], ["discord.action", { action: "deafen" }], ["window.toggle", undefined],
      ["power.action", { action: "lock" }], ["power.action", { action: "displayoff" }],
    ]);
  });

  it("starts the sleep timer for 30 minutes, or ends a running one", async () => {
    const start = make();
    runHotkeyAction("sleepTimer", start.ctx);
    expect(start.run).toHaveBeenCalledWith("sleep.start", { mode: "time", minutes: 30, fade: 60 });
    await flush();
    expect(start.toast).toHaveBeenCalledWith("Die Musik stoppt in 30 Minuten.");
    const running = make({ snapshot: { ...emptySnapshot, sleepTimer: { active: true } } as Snapshot });
    runHotkeyAction("sleepTimer", running.ctx);
    expect(running.run).toHaveBeenCalledWith("sleep.cancel", undefined);
    expect(running.toast).toHaveBeenCalledWith("Sleep-Timer beendet.");
  });

  it("says nothing when the host could not start the sleep timer", async () => {
    const { ctx, toast } = make({ run: vi.fn<Run>(async () => undefined) });
    runHotkeyAction("sleepTimer", ctx);
    await flush();
    expect(toast).not.toHaveBeenCalled();
  });

  it("switches to the next power plan, wrapping at the end", async () => {
    const plans = { active: "b", plans: [{ id: "a", name: "Ausbalanciert" }, { id: "b", name: "Höchstleistung" }] };
    const { ctx, run, toast } = make({ run: vi.fn<Run>(async (method) => (method === "power.plans" ? plans : true)) });
    runHotkeyAction("powerPlanNext", ctx);
    await flush();
    expect(run).toHaveBeenCalledWith("power.setPlan", { id: "a" });
    await flush();
    expect(toast).toHaveBeenCalledWith("Energiesparplan: Ausbalanciert");
  });

  it("says so when Windows reports no power plans", async () => {
    const { ctx, toast } = make({ run: vi.fn<Run>(async () => ({ active: null, plans: [] })) });
    runHotkeyAction("powerPlanNext", ctx);
    await flush();
    expect(toast).toHaveBeenCalledWith("Keine Energiepläne");
  });

  it("ignores unknown actions", () => {
    const { ctx, run, toast, selectMode } = make();
    runHotkeyAction("somethingElse", ctx);
    expect(run).not.toHaveBeenCalled();
    expect(selectMode).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
