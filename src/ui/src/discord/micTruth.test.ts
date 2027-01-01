// No large microphone key says somebody is heard who is not, or the other way round, and one tap lifts exactly what mutes them
// (micTruth.ts). Invented devices and people.
import { describe, expect, it } from "vitest";
import type { AudioDevice, DiscordState, DiscordVoiceMember, Snapshot } from "../types";
import { micTruth, micView, windowsMic, windowsMics, type WindowsMic } from "./micTruth";

type State = Pick<Snapshot, "audio" | "discord">;
const mic = (id: string, more: Partial<AudioDevice> = {}): AudioDevice => ({ id, name: `Mikrofon ${id}`, flow: "Capture", volume: .8, mute: false, active: false, ...more });
const inWindows: Record<WindowsMic, AudioDevice[] | undefined> = {
  open: [mic("a", { active: true })], muted: [mic("a", { active: true, mute: true })], partly: [mic("a", { active: true }), mic("b", { communications: true, mute: true })], none: [], unknown: undefined,
};
interface Case { mute?: boolean; deaf?: boolean; server?: DiscordVoiceMember["voice_state"]; windows?: WindowsMic; call?: boolean; ready?: boolean; talkKey?: boolean }
function state({ mute = false, deaf = false, server = {}, windows = "open", call = true, ready = true, talkKey }: Case = {}): State {
  const devices = inWindows[windows], user = { id: "1", username: "demo" };
  return { ...(devices ? { audio: { devices, sessions: [] } } : {}),
    discord: { ready, user, voice: call ? { id: "c", name: "Testkanal", voice_states: [{ user, voice_state: server }] } : undefined, audio: { mute, deaf, input: { volume: 100, device_id: "default" }, ...(talkKey ? { mode: { type: "PUSH_TO_TALK" } } : {}) } } as DiscordState };
}
const every = [false, true].flatMap((mute) => [false, true].flatMap((deaf) => [{}, { mute: true }, { suppress: true }].flatMap((server) => (Object.keys(inWindows) as WindowsMic[]).map((windows) => ({ mute, deaf, server, windows })))));

describe("whether the person is heard", () => {
  it("is so only when Windows, Discord, its sound and the server all let them", () => {
    for (const one of every) {
      const { heard, by } = micTruth(state(one)), discord = one.mute || one.deaf || Object.keys(one.server).length > 0, off = one.windows === "muted";
      expect([by, one]).toEqual([off && discord ? "both" : off ? "windows" : discord ? "discord" : null, one]);
      expect([heard, one]).toEqual([!by && one.windows !== "none", one]);
    }
  });

  it("names the place that mutes, and a tap lifts exactly that", () => {
    expect(micTruth(state())).toEqual({ heard: true, by: null, windows: "open", discord: null, lift: {} });
    expect(micTruth(state({ windows: "muted" }))).toMatchObject({ heard: false, by: "windows", lift: { windows: false } });
    expect(micTruth(state({ mute: true }))).toMatchObject({ heard: false, by: "discord", discord: "mute", lift: { mute: true } });
    // Discord mutes who hears nothing.
    expect(micTruth(state({ deaf: true }))).toMatchObject({ by: "discord", discord: "sound", lift: { sound: true } });
    expect(micTruth(state({ mute: true, deaf: true, windows: "muted" }))).toMatchObject({ by: "both", lift: { mute: true, sound: true, windows: false } });
    // Only the server undoes this: switching anything else on would help nobody.
    expect(micTruth(state({ server: { mute: true }, mute: true, windows: "muted" }))).toMatchObject({ heard: false, discord: "server", lift: {} });
  });

  it("asks Discord only in a call, or for Discord's own key: other programs do not", () => {
    expect(micTruth(state({ mute: true, call: false }))).toMatchObject({ heard: true, by: null });
    expect(micTruth(state({ mute: true, call: false }), { everywhere: true }).by).toBe("discord");
    // What Discord said before it closed counts for nothing.
    expect(micTruth(state({ mute: true, ready: false }), { everywhere: true })).toMatchObject({ heard: true, by: null, discord: null });
    expect(micTruth({})).toMatchObject({ heard: true, by: null, windows: "unknown" });
  });
});

describe("Discord's key", () => {
  it("is muted exactly when the person is not heard", () => {
    for (const one of every) expect([micView(state(one)).muted, one]).toEqual([!micTruth(state(one)).heard, one]);
  });

  it("says why, and what a tap does", () => {
    expect(micView(state())).toEqual({ muted: false, title: "Mikro an", short: "Mikro an", note: "Tippen schaltet stumm", turn: { mute: true } });
    expect(micView(state({ call: false })).note).toBe("gilt auch vor dem Beitreten");
    expect(micView(state({ mute: true }))).toMatchObject({ title: "Stumm", note: "Tippen: wieder sprechen" });
    expect(micView(state({ windows: "muted" }))).toMatchObject({ title: "Stumm", note: "in Windows stumm · Tippen: einschalten", turn: { windows: false } });
    expect(micView(state({ mute: true, windows: "muted" })).note).toBe("in Discord und Windows · Tippen: wieder sprechen");
    expect(micView(state({ deaf: true })).note).toBe("weil der Ton aus ist · Tippen: beides an");
    expect(micView(state({ server: { suppress: true } }))).toMatchObject({ title: "Stumm", note: "vom Server stummgeschaltet", turn: {} });
    expect(micView(state({ windows: "none" }))).toMatchObject({ muted: true, title: "Kein Mikrofon", turn: {} });
  });

  it("claims no more than it knows", () => {
    expect(micView(state({ windows: "unknown" })).title).toBe("In Discord an");
    expect(micView(state({ windows: "partly" }))).toMatchObject({ muted: false, note: "Ein Mikrofon ist in Windows stumm" });
    expect(micView(state({ talkKey: true })).note).toBe("Push-to-Talk: zum Sprechen Taste halten");
  });

  it("is the microphone of Windows without Discord", () => {
    const without = (windows: WindowsMic) => micView(state({ ready: false, mute: true, windows }));
    expect(without("open")).toEqual({ muted: false, title: "Mikrofon an", short: "Mikro an", note: "in Windows, für alle Programme", turn: { windows: true } });
    expect(without("muted")).toMatchObject({ muted: true, title: "Mikrofon stumm", turn: { windows: false } });
    expect(without("none").turn).toEqual({});
    expect(without("unknown")).toMatchObject({ muted: false, title: "Mikrofon", turn: {} });
  });
});

describe("the microphones of Windows", () => {
  const discord = (id: string) => ({ mute: false, deaf: false, input: { volume: 100, device_id: id, available_devices: [{ id: "default", name: "Default" }, { id: "x", name: "Mikrofon c" }] } }) as DiscordState["audio"];

  it("are the usual one and the one for calls; muted only when both are", () => {
    for (const [says, devices] of Object.entries(inWindows)) expect(windowsMic(devices)).toBe(says);
    expect(windowsMic([mic("a", { active: true, mute: true }), mic("b", { communications: true, mute: true })])).toBe("muted");
  });

  it("are the one chosen in Discord where that is known", () => {
    const devices = [mic("a", { active: true }), mic("c", { mute: true })];
    expect(windowsMic(devices, discord("x"))).toBe("muted");
    expect(windowsMic(devices, discord("default"))).toBe("open");
    // Chosen, but Windows does not have it any more: the usual one.
    expect(windowsMic([mic("a", { active: true })], discord("x"))).toBe("open");
    // To let the person speak only that one is opened, never the usual one besides; to be silent everywhere both are muted.
    expect(windowsMics(devices, discord("x"), false).map((one) => one.id)).toEqual(["c"]);
    expect(windowsMics(devices, discord("x"), true).map((one) => one.id)).toEqual(["a", "c"]);
    for (const mute of [false, true]) expect(windowsMics(devices, discord("default"), mute).map((one) => one.id)).toEqual(["a"]);
  });

  it("are on a phone the one the PC names by its handle: the webcam's is the usual one, Discord uses the headset", () => {
    const on = (webcam: boolean, headset: boolean, id?: string): State => ({ audio: { devices: [mic("h-webcam", { active: true, communications: true, mute: webcam }), mic("h-headset", { mute: headset })], sessions: [] },
      discord: { ...state().discord!, audio: { mute: false, deaf: false, input: { volume: 80, device_id: id } } } });
    expect(micView(on(true, false, "h-headset"))).toMatchObject({ muted: false, title: "Mikro an" });
    expect(micView(on(false, true, "h-headset"))).toMatchObject({ muted: true, title: "Stumm", note: "in Windows stumm · Tippen: einschalten" });
    expect(micView(on(true, false, "default")).muted).toBe(true);
  });

  it("are not guessed where the PC does not know which one Discord uses: only what is so for every one of them is said", () => {
    const on = (...mutes: boolean[]): State => ({ audio: { devices: mutes.map((mute, i) => mic(`h${i}`, { active: !i, mute })), sessions: [] },
      discord: { ...state().discord!, audio: { mute: false, deaf: false, input: { volume: 80 } } } });
    for (const mixed of [on(true, false), on(false, true)]) expect(micView(mixed)).toMatchObject({ muted: false, title: "In Discord an", turn: { mute: true } });
    expect(micView(on(false, false)).title).toBe("Mikro an");
    expect(micView(on(true, true))).toMatchObject({ muted: true, turn: { windows: false } });
    expect(micView(on()).title).toBe("Kein Mikrofon");
  });
});
