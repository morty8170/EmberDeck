import { describe, expect, it } from "vitest";
import {
  assignMode, audioProfileForMode, audioProfileHasParts, audioProfileMessage, audioProfilePayload, captureAudioProfile, keepAudioProfiles,
  validAudioProfile, validAudioProfiles, type AudioProfile,
} from "./audioProfiles";
import { validAction } from "./custom";
import { defaultProfile, repairProfile } from "./profile";
import type { AudioDevice, AudioSession } from "./types";

const device = (id: string, flow: "Render" | "Capture", extra: Partial<AudioDevice> = {}): AudioDevice =>
  ({ id, name: `${id} (Example)`, flow, volume: 0.5, mute: false, active: false, ...extra });
const session = (id: string, name: string, extra: Partial<AudioSession> = {}): AudioSession =>
  ({ id, deviceId: "speakers", name, pid: 100, volume: 1, mute: false, ...extra });
const audio = {
  devices: [device("speakers", "Render", { active: true, volume: 0.426 }), device("headset", "Render"), device("desk-mic", "Capture", { active: true, mute: true })],
  sessions: [session("a", "Discord", { volume: 0.4 }), session("b", "discord", { volume: 0.6 }), session("c", "RGBFusion"), session("d", "Systemklänge", { pid: 0 })],
};

describe("audio profiles", () => {
  it("captures the chosen parts of the current state", () => {
    const p = captureAudioProfile(audio, "  Desk  ", { output: true, input: true, volumes: true, apps: true }, "p1");
    expect(p.name).toBe("Desk");
    expect(p.output).toEqual({ id: "speakers", name: "speakers (Example)" });
    expect(p.input).toEqual({ id: "desk-mic", name: "desk-mic (Example)" });
    expect(p.devices).toEqual([
      { id: "speakers", name: "speakers (Example)", flow: "Render", volume: 0.43, mute: false },
      { id: "desk-mic", name: "desk-mic (Example)", flow: "Capture", volume: 0.5, mute: true },
    ]);
    // One entry per app (Discord has two sessions), no RGB tools, no system sounds.
    expect(p.apps).toEqual([{ name: "Discord", volume: 0.6, mute: false }]);
    expect(validAudioProfile(p)).toBe(true);
  });

  it("never saves EmberDeck's own sounds, but the web view of another program", () => {
    const view = (id: string, owner: string, volume: number) => session(id, "msedgewebview2", { owner, volume, playing: true });
    const apps = (...sessions: AudioSession[]) => captureAudioProfile({ devices: [], sessions }, "Now", { output: false, input: false, volumes: false, apps: true }, "p").apps;
    expect(apps(view("alarm", "EmberDeck", 1))).toBeUndefined();
    expect(apps(view("alarm", "emberdeck", 1), view("call", "ms-teams", 0.3))).toEqual([{ name: "msedgewebview2", volume: 0.3, mute: false }]);
  });

  it("leaves out parts that were not chosen and sends neither id nor view to the host", () => {
    const p = captureAudioProfile(audio, "Only output", { output: true, input: false, volumes: false, apps: false }, "p2");
    expect(p).toEqual({ id: "p2", name: "Only output", output: { id: "speakers", name: "speakers (Example)" } });
    expect(audioProfilePayload({ ...p, mode: "gaming" })).toEqual({ name: "Only output", output: { id: "speakers", name: "speakers (Example)" } });
    expect(audioProfileHasParts(captureAudioProfile(undefined, "Empty", { output: true, input: true, volumes: true, apps: true }, "p3"))).toBe(false);
  });

  it("rejects what the host would reject", () => {
    const ok: AudioProfile = { id: "p", name: "Headset", output: { id: "x", name: "Headset" } };
    expect(validAudioProfile(ok)).toBe(true);
    expect(validAudioProfile({ ...ok, name: "" })).toBe(false);
    expect(validAudioProfile({ ...ok, devices: [{ id: "x", name: "y", flow: "Render", volume: 1.2 }] })).toBe(false);
    expect(validAudioProfile({ ...ok, devices: [{ id: "x", name: "y", flow: "Loopback" }] })).toBe(false);
    expect(validAudioProfile({ ...ok, apps: [{ name: "a", mute: "yes" }] })).toBe(false);
    expect(validAudioProfile({ ...ok, mode: "party" })).toBe(false);
    expect(validAudioProfiles([ok, { ...ok }])).toBe(false);
    expect(validAudioProfiles([{ ...ok, mode: "gaming" }, { ...ok, id: "q", mode: "gaming" }])).toBe(false);
  });

  it("repairs a stored list: invalid and repeated entries go, a view stays with the first profile", () => {
    const kept = keepAudioProfiles([
      { id: "a", name: "A", mode: "gaming" }, { id: "a", name: "A again" }, { id: "b", name: "B", mode: "gaming" }, { id: "c", name: "" }, null,
    ]);
    expect(kept).toEqual([{ id: "a", name: "A", mode: "gaming" }, { id: "b", name: "B" }]);
  });

  it("gives a view to one profile only and finds it again", () => {
    const list: AudioProfile[] = [{ id: "a", name: "A", mode: "gaming" }, { id: "b", name: "B" }];
    const next = assignMode(list, "b", "gaming");
    expect(next).toEqual([{ id: "a", name: "A" }, { id: "b", name: "B", mode: "gaming" }]);
    expect(audioProfileForMode(next, "gaming")?.id).toBe("b");
    expect(audioProfileForMode(assignMode(next, "b", undefined), "gaming")).toBeUndefined();
  });

  it("names skipped devices, silent apps and refused steps", () => {
    expect(audioProfileMessage("Headset", { applied: 2, missing: ["USB DAC"], idle: ["obs64"], failed: ["Headset"] }).map((m) => m.text)).toEqual([
      "Audioprofil „{name}“ angewendet.", "Nicht gefunden: {list}.", "Ohne Ton übersprungen: {list}.", "Windows hat abgelehnt: {list}.",
    ]);
    expect(audioProfileMessage("Desk", { applied: 3, missing: [], idle: [], failed: [] })).toHaveLength(1);
    // A device that is both the output and has a volume of its own is named once.
    expect(audioProfileMessage("Desk", { applied: 0, missing: ["Ausgabegerät", "Mikrofon", "Ausgabegerät", "Mikrofon"], idle: [], failed: [] })[1].vars.list).toBe("Ausgabegerät, Mikrofon");
  });

  it("is a button and long-press action, and survives the profile check", () => {
    expect(validAction({ kind: "audio", profile: "p1" })).toBe(true);
    expect(validAction({ kind: "audio", profile: "" })).toBe(false);
    const base = defaultProfile();
    const stored = { ...base, settings: { ...base.settings, audioProfiles: [{ id: "p1", name: "Desk", output: { id: "x", name: "Speakers" } }, { id: "bad" }] } };
    const { profile } = repairProfile(JSON.parse(JSON.stringify(stored)));
    expect(profile.settings.audioProfiles).toEqual([{ id: "p1", name: "Desk", output: { id: "x", name: "Speakers" } }]);
    const clean = { ...base, settings: { ...base.settings, audioProfiles: [{ id: "p1", name: "Desk", mode: "gaming" }] } };
    expect(repairProfile(JSON.parse(JSON.stringify(clean))).repairs).toEqual([]);
  });
});
