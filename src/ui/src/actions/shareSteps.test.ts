// Export "for sharing": of a shortcut's steps only what says nothing about this PC or its person stays.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { defaultProfile } from "../profile";
import { shareableProfile } from "../profileShare";
import type { Shortcut } from "../types";
import { stepKinds, type StepFields } from "./stepCheck";

const cases = JSON.parse(readFileSync(join(__dirname, "../../../../tests/step-cases.json"), "utf8")) as { valid: StepFields[] };
/** Exports a step, as a shortcut of its own and inside a chain (both must give the same). */
function shared(step: object) {
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "one", label: "Demo", ...step }, { id: "chain", label: "Demo", type: "app", target: "", steps: [step] }] as unknown as Shortcut[];
  const [one, chain] = shareableProfile(profile).shortcuts as unknown as [StepFields, { steps: StepFields[] }];
  const { type, target, value, arguments: args, workingDirectory } = one;
  expect(chain.steps[0]).toEqual(JSON.parse(JSON.stringify({ type, target, value, arguments: args, workingDirectory })));
  return chain.steps[0];
}

it("leaves out which programs a card follows: they are those of one PC", () => {
  const profile = defaultProfile();
  profile.layouts.standard[0].widgets[0].config.programs = [{ exe: "geheim", name: "Geheim", shortcuts: ["a"] }];
    profile.layouts.standard[0].widgets[0].config.programsOff = true;
  const card = shareableProfile(profile);
  expect(card.layouts.standard[0].widgets[0].config).not.toHaveProperty("programs");
    expect(card.layouts.standard[0].widgets[0].config).not.toHaveProperty("programsOff");
  expect(JSON.stringify(card)).not.toContain("geheim");
});
it("keeps what is the same on every PC", () => {
  for (const step of [
    { type: "hotkey", target: "CTRL+SHIFT+M" }, { type: "media", target: "next" }, { type: "volume", target: "output", value: 40 }, { type: "mic", target: "default", value: "off" },
    { type: "hdr", target: "all", value: "on" }, { type: "brightness", target: "all", value: 40 }, { type: "oled", target: "auto", value: "toggle" }, { type: "timer", target: "auto", value: 10 },
    { type: "powerplan", target: "next" }, { type: "powerplan", target: "381b4222-f694-41f0-9685-ff5bb260df2e" }, { type: "power", target: "lock" }, { type: "view", target: "gaming" },
    { type: "theme", target: "preset:cats" }, { type: "settings", target: "sound" }, { type: "tool", target: "taskmgr" }, { type: "discord", target: "mute" }, { type: "wait", target: "time", value: 2 },
    { type: "capture", target: "screenshot" }, { type: "package", target: "Example.Notes_8wekyb3d8bbwe!App" }, { type: "audio", target: "p1" },
  ]) expect(shared(step)).toEqual(step);
});

it("empties paths, addresses, texts, homes, devices and people", () => {
  for (const step of [
    { type: "app", target: "C:\\Kim\\tool.exe", arguments: "--user kim", workingDirectory: "C:\\Kim" }, { type: "script", target: "C:\\Kim\\a.ps1" }, { type: "file", target: "C:\\Kim\\plan.pdf" },
    { type: "folder", target: "C:\\Kim" }, { type: "url", target: "https://example.com/kim" }, { type: "text", target: "Kim Example, Example Street 1" }, { type: "ha", target: "light.kim", value: "on" },
    { type: "claude", target: "C:\\Kim\\demo", arguments: "Write to kim" }, { type: "codex", target: "C:\\Kim\\demo", arguments: "Write to kim" }, { type: "spotify", target: "spotify:playlist:kim" },
    { type: "audiodevice", target: "{kim}", value: "Kim's headset" }, { type: "hdr", target: "\\\\?\\DISPLAY#KIM", value: "on" }, { type: "brightness", target: "\\\\?\\DISPLAY#KIM", value: 4 }, { type: "oled", target: "\\\\?\\DISPLAY#KIM", value: "on" },
    { type: "game", target: "manual:kim" }, { type: "powerplan", target: "11111111-2222-3333-4444-555555555555" }, { type: "theme", target: "own-kim" }, { type: "timer", target: "w-kim", value: 5 },
    { type: "discord", target: "join", value: "123456789012345678" }, { type: "focus", target: "kim-tool" },
    // A kind of a newer version: what its target holds is not known here.
    { type: "teleport", target: "kim", value: "kim", place: "kim" }, { type: "teleport", target: "all", value: "Kim's lamp" }, { type: "teleport", target: "auto", value: "Kim's lamp" },
    // Words another kind has, and a known kind that holds something it cannot hold.
    { type: "game", target: "all", value: "kim" }, { type: "brightness", target: "auto", value: "kim" }, { type: "hdr", target: "all", value: "kim" }, { type: "media", target: "next", value: "kim" }, { type: "hotkey", target: "kim" },
  ]) {
    const kept = shared(step);
    expect(JSON.stringify(kept).toLowerCase(), step.type).not.toContain("kim");
    expect(kept.type).toBe(step.type);
    if (step.type !== "discord") expect(kept.target, step.type).toBe("");
  }
  expect(JSON.stringify(shared({ type: "discord", target: "join", value: "123456789012345678" }))).not.toContain("1234567890");
});

it("has a decision for every kind", () => {
  // Every case either stays exactly as it is or loses its target: nothing in between but the Discord channel's number and the chosen
  // screen of a screenshot.
  for (const step of cases.valid.filter((c) => !c.confirm)) {
    const kept = shared(step);
    if ((step.type === "discord" && step.target === "join") || (step.type === "capture" && step.value)) continue;
    if (kept.target !== "") expect(kept).toEqual(step);
  }
  expect(new Set(cases.valid.map((c) => c.type)).size).toBe(stepKinds.length);
});

/** Exports a tile or a step that was changed by hand or damaged: the app writes none of these. */
const exported = (tile: object) => {
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "one", label: "Demo", ...tile }] as unknown as Shortcut[];
  return shareableProfile(profile).shortcuts[0] as unknown as Record<string, unknown> & { steps: Record<string, unknown>[] };
};

it("keeps of a step only what a step has", () => {
  // A tile's name, group and symbol are free words the person shares knowingly; a step has none.
  const step = { type: "teleport", target: "x", label: "Kim", group: "Kim", icon: "Kim", id: "Kim", steps: [{ type: "app", target: "C:\\Kim\\a.exe" }] };
  expect(exported({ type: "app", target: "", steps: [step] }).steps[0]).toEqual({ type: "teleport", target: "" });
  const nested = { type: "media", target: "next", steps: [{ type: "text", target: "Kim" }] };
  expect(exported({ type: "app", target: "", steps: [nested] }).steps[0]).toEqual({ type: "media", target: "next" });
});

it("keeps a mark only when it is one", () => {
  for (const confirm of ["Kim", { kim: 1 }, ["Kim"], 1, null]) {
    expect(exported({ type: "media", target: "next", confirm }), JSON.stringify(confirm)).toEqual({ id: "one", label: "Demo", type: "media", target: "next" });
    expect(exported({ type: "app", target: "", steps: [{ type: "media", target: "next", confirm }] }).steps[0]).toEqual({ type: "media", target: "next" });
  }
  for (const confirm of [true, false]) {
    expect(exported({ type: "media", target: "next", confirm }).confirm).toBe(confirm);
    expect(exported({ type: "app", target: "", steps: [{ type: "media", target: "next", confirm }] }).steps[0].confirm).toBe(confirm);
  }
});

it("leaves out where an entry came from, but still asks in an older version", () => {
  // Whoever reads the file marks everything in it anew; `confirm` alone is what a version before 0.36 understands.
  for (const imported of [true, "always"]) {
    expect(exported({ type: "media", target: "next", confirm: true, imported })).toEqual({ id: "one", label: "Demo", type: "media", target: "next", confirm: true });
    expect(exported({ type: "app", target: "", confirm: true, imported, steps: [{ type: "media", target: "next", imported }] })).toMatchObject({ confirm: true, steps: [{ type: "media", target: "next" }] });
    expect(JSON.stringify(exported({ type: "app", target: "", confirm: true, imported, steps: [{ type: "media", target: "next", imported }] }))).not.toContain("imported");
  }
});

it("keeps of a Windows tile only which one it is", () => {
  for (const target of ["audio", "display", "discord"]) expect(exported({ type: "system", target, value: "Kim" })).toEqual({ id: "one", label: "Demo", type: "system", target });
  expect(exported({ type: "system", target: "Kim" }).target).toBe("");
  // It is a tile only, never a step.
  expect(exported({ type: "app", target: "", steps: [{ type: "system", target: "audio", value: "Kim" }] }).steps[0]).toEqual({ type: "system", target: "" });
});

it("a screen chosen for a screenshot is one of this PC: elsewhere it is the main one", () => {
  const profile = defaultProfile();
  profile.shortcuts = [{ id: "s", label: "Bild", type: "capture", target: "screenshot", value: "screen:0123456789abcdef" }] as typeof profile.shortcuts;
  expect(shareableProfile(profile).shortcuts[0]).toMatchObject({ target: "screenshot", value: "screen:main" });
});
