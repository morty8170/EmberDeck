// The chain step "Audioprofil" of a shortcut: the editor adds {"type":"audio","target":<profile id>}, the profile check
// accepts it, and the host (Services/Steps) handles exactly this kind; its execution is tested in ChainAudioStepTests.cs.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addAudioStep, audioSteps, parseChain } from "./chainSteps";
import { defaultProfile, validateProfile } from "./profile";
import { mainWindowSource } from "./test/hostSource";
import type { Shortcut } from "./types";

const profiles = [{ id: "p-headset", name: "Headset" }, { id: "p-quiet", name: "Leise" }];

describe("audio profile step of an action chain", () => {
  it("adds the step at the end of the chain, also to an empty one", () => {
    const first = addAudioStep("", "p-headset");
    expect(first).toEqual({ chain: JSON.stringify([{ type: "audio", target: "p-headset" }], null, 2) });
    const second = addAudioStep('[{"type":"url","target":"https://example.com"}]', "p-quiet");
    expect("chain" in second && JSON.parse(second.chain)).toEqual([{ type: "url", target: "https://example.com" }, { type: "audio", target: "p-quiet" }]);
  });

  it("does not touch a chain that is not valid JSON or already has 12 steps", () => {
    expect(addAudioStep("[{", "p-headset")).toEqual({ error: "Die Aktionskette ist kein gültiges JSON. Bitte zuerst korrigieren." });
    expect(addAudioStep('{"type":"url"}', "p-headset")).toHaveProperty("error");
    const full = JSON.stringify(Array.from({ length: 12 }, () => ({ type: "audio", target: "p-quiet" })));
    expect(addAudioStep(full, "p-headset")).toEqual({ error: "Die Aktionskette hat schon 12 Schritte." });
  });

  it("names the audio steps and marks a deleted profile", () => {
    const chain = JSON.stringify([{ type: "hotkey", target: "CTRL+M" }, { type: "audio", target: "p-quiet" }, { type: "audio", target: "p-gone" }]);
    expect(audioSteps(chain, profiles)).toEqual([{ position: 2, id: "p-quiet", name: "Leise" }, { position: 3, id: "p-gone", name: undefined }]);
    expect(audioSteps("[{", profiles)).toEqual([]);
    expect(parseChain("  ")).toEqual([]);
  });

  it("is accepted by the profile check with a profile id, and refused without one", () => {
    const profile = defaultProfile();
    const shortcut: Shortcut = { id: "s1", label: "Abend", type: "app", target: "", steps: [{ type: "audio", target: "p-quiet" }] };
    profile.shortcuts = [shortcut];
    expect(() => validateProfile(profile)).not.toThrow();
    shortcut.steps = [{ type: "audio", target: "" }];
    expect(() => validateProfile(profile)).toThrow();
    shortcut.steps = [{ type: "audio", target: "x".repeat(65) }];
    expect(() => validateProfile(profile)).toThrow();
  });

  it("is a step kind the host knows, taken from the saved profile like audio.profile", () => {
    const steps = (file: string) => readFileSync(join(__dirname, "../../EmberDeck/Services/Steps", file), "utf8");
    expect(steps("StepTable.cs")).toMatch(/new\("audio", null, /);
    expect(steps("StepActions.cs")).toContain("AudioProfile.Saved(host.Profile(), id)");
    const window = mainWindowSource();
    expect(window).toMatch(/Profile = \(\) => _profile,/);
    expect(window).toMatch(/AudioProfile = ApplyAudioStepAsync,/);
    expect(window).toMatch(/ApplyAudioStepAsync\(JsonNode profile\) => await AudioWorkAsync\(\(\) => _audio\.ApplyProfileResult\(profile\)\)/);
  });
});
