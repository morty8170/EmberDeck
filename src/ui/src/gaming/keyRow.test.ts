// Which key stands where on the Gaming page, that nobody without Discord reads about it, and that the microphone's key is always true.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { micTruth } from "../discord/micTruth";
import type { AudioDevice, DiscordState, Snapshot } from "../types";
import { discordNotSetUp, discordPlace, keyNote, keyRow, lookingForDiscord, micSays, type Noted } from "./keyRow";

describe("Discord on the page", () => {
  it("is there for somebody who uses it, and silent for who never set it up", () => {
    expect(discordPlace({ ready: true, voice: { id: "1" } })).toBe("call");
    expect(discordPlace({ ready: true })).toBe("free");
    expect(discordPlace({ ready: false, message: "Die lokale Discord-Verbindung ist momentan nicht erreichbar." })).toBe("off");
    expect(discordPlace({ ready: false, message: "Discord bremst gerade neue Verbindungen. In einer Minute geht es wieder." })).toBe("off");
    for (const nothing of [undefined, { ready: false }, { ready: false, message: discordNotSetUp }, { ready: false, message: lookingForDiscord }]) expect(discordPlace(nothing)).toBe("silent");
  });
  it("is told apart by the host's own words", () => {
    const host = readFileSync(join(__dirname, "../../../EmberDeck/Services/DiscordConnection.cs"), "utf8");
    expect(host).toContain(`NotSetUp => Credential("discord-id") != null ? null : "${discordNotSetUp}"`);
    expect(host).toContain(`message = "${lookingForDiscord}"`);
  });
});

describe("the keys", () => {
  const run = (discord: Parameters<typeof keyRow>[0]["discord"], channels = 3) => keyRow({ game: true, discord, channels }).join(" "), idle = (discord: Parameters<typeof keyRow>[0]["discord"], channels = 3, joins = 2) => keyRow({ game: false, discord, channels, joins }).join(" ");
  it("while a game runs", () => {
    expect([run("call"), run("free"), run("free", 0), run("off"), run("silent")]).toEqual(["mic clip sound leave", "mic clip shot join0", "mic clip shot channels", "mic clip shot discord", "mic clip shot"]);
  });
  it("without a game", () => {
    expect([idle("call"), idle("free"), idle("free", 1), idle("free", 0), idle("free", 3, 1), idle("off"), idle("silent")]).toEqual(["mic sound leave", "mic join0 join1", "mic join0", "mic channels", "mic join0", "mic discord", "mic"]);
  });
  it("the microphone is always first, and leaving never stands beside it", () => {
    for (const game of [true, false]) for (const discord of ["call", "free", "off", "silent"] as const) {
      const keys = keyRow({ game, discord, channels: 2 });
      expect(keys[0]).toBe("mic");
      expect(keys.indexOf("leave")).not.toBe(1);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});

describe("the line below the keys", () => {
  const mic: Noted = { id: "mic", line: ["für alle Programme"] }, clip: Noted = { id: "clip", line: ["Hebt 30 s auf"] }, shot: Noted = { id: "shot", line: [] }, of = (...keys: Noted[]) => keyNote(keys)?.id;
  it("says whether one is heard, until a tap has an answer", () => {
    expect([of(mic, clip, shot), of(mic, { ...clip, news: true, line: ["Gespeichert"] }), of({ ...mic, pressed: true }, { ...clip, news: true })]).toEqual(["mic", "clip", "clip"]);
  });
  it("names a key that does not work, but never in place of a muted microphone", () => {
    expect([of(mic, { ...clip, tone: "wrong" }), of({ ...mic, pressed: true }, { ...clip, tone: "wrong" })]).toEqual(["clip", "mic"]);
  });
  it("says nothing where no key has anything to say that its name does not", () => {
    expect([of(clip, shot), of(shot), of()]).toEqual([undefined, undefined, undefined]);
  });
});

describe("the microphone's key", () => {
  const mic = (mute: boolean, more: Partial<AudioDevice> = {}): AudioDevice => ({ id: "mic", name: "Mic", flow: "Capture", volume: .8, mute, active: true, ...more });
  const call = (own: { mute?: boolean; deaf?: boolean; server?: boolean } = {}, inCall = true): DiscordState => ({ ready: true, user: { id: "1", username: "demo" }, audio: { mute: !!own.mute, deaf: !!own.deaf },
    ...(inCall ? { voice: { id: "9", voice_states: [{ user: { id: "1", username: "demo" }, voice_state: { mute: !!own.server } }] } } : {}) });
  const says = (devices: AudioDevice[] | undefined, discord?: DiscordState) => micSays(micTruth({ audio: devices && { devices, sessions: [] }, discord } as Pick<Snapshot, "audio" | "discord">));

  it("says that one is heard only where that is so, and a tap mutes for all programs", () => {
    expect(says([mic(false)], call())).toEqual({ muted: false, name: "Mikro an", line: "für alle Programme", turn: { windows: true } });
    expect(says([mic(false)])).toMatchObject({ muted: false, name: "Mikro an" });
  });
  it.each([
    ["Windows", [mic(true)], call(), "für alle Programme", { windows: false }], ["Discord alone", [mic(false)], call({ mute: true }), "nur in Discord", { mute: true }],
    ["both", [mic(true)], call({ mute: true }), "in Discord und Windows", { mute: true, windows: false }], ["Discord's sound that is off", [mic(false)], call({ deaf: true }), "weil der Ton aus ist", { sound: true }],
    ["the server", [mic(false)], call({ server: true }), "vom Server", {}],
  ] as const)("says that one is muted by %s, and a tap undoes exactly that", (_, devices, discord, line, turn) => {
    expect(says([...devices], discord)).toEqual({ muted: true, name: "Mikro stumm", line, turn });
  });
  it("does not ask Discord outside a call: the game's own voice chat hears the person", () => {
    expect(says([mic(false)], call({ mute: true }, false))).toMatchObject({ muted: false, name: "Mikro an" });
  });
  it("claims nothing it does not know", () => {
    expect(says([])).toMatchObject({ missing: true, name: "Kein Mikrofon", turn: {} });
    // A phone without the data area "Medien".
    expect(says(undefined, call())).toMatchObject({ unknown: true, name: "Mikrofon", line: "Nicht freigegeben" });
    expect(says(undefined, call({ mute: true }))).toMatchObject({ muted: true, line: "nur in Discord" });
    expect(says([mic(true), mic(false, { id: "calls", active: false, communications: true })])).toMatchObject({ muted: false, line: "Eines ist stumm" });
  });
});
