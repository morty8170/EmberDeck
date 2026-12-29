// Interface and host say the same about captures. The keys of a card: both sides read tests/EmberDeck.Tests/Fixtures/capture-keys.json
// (the host in CaptureNeedsTests.cs). The words and fields of the state: compared with the host's records in CaptureTypes.cs, as text.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fineUnit } from "../gridUnit";
import { defaultProfile, loadRepairedProfile, newWidget } from "../profile";
import { captureKeyLimit, defaultCaptureKeys, shownCaptureKeys, validCaptureKeys } from "./captureGrammar";

const root = join(__dirname, "../../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

describe("the keys of a capture card", () => {
  const { cases } = JSON.parse(read("tests/EmberDeck.Tests/Fixtures/capture-keys.json")) as { cases: { why: string; broken?: true; config: { captureKeys?: unknown }; read: string[] }[] };

  it("are read as the host reads them, from any profile", () => {
    expect(cases.length).toBeGreaterThan(15);
    expect(cases.map(({ why, config }) => [why, validCaptureKeys(config.captureKeys)])).toEqual(cases.map(({ why, broken }) => [why, !broken]));
    const whole = cases.filter(({ broken }) => !broken);
    const seen = whole.map(({ why, config }) => {
      const profile = defaultProfile();
      profile.layouts.standard[0].widgets = [{ ...newWidget("capture", 0, 0, fineUnit), id: "c", config: config as never }];
      profile.layouts.standard[0].fine = true;
      return [why, shownCaptureKeys(loadRepairedProfile(JSON.parse(JSON.stringify(profile))).profile.layouts.standard[0].widgets[0].config.captureKeys)];
    });
    expect(seen).toEqual(whole.map(({ why, read }) => [why, read]));
  });

  it("have the host's limit and defaults", () => {
    const needs = read("src/EmberDeck/Services/Capture/CaptureNeeds.cs");
    expect(needs).toContain(`MostKeys = ${captureKeyLimit},`);
    expect(needs).toContain(`UsualKeys = [${defaultCaptureKeys.map((key) => `"${key}"`).join(", ")}];`);
  });
});

describe("the state and the answers", () => {
  const host = read("src/EmberDeck/Services/Capture/CaptureTypes.cs"), here = read("src/ui/src/capture/captureTypes.ts");
  const camel = (name: string) => name[0].toLowerCase() + name.slice(1);
  /** The fields of a host record, in camelCase. */
  const fields = (record: string) => {
    const from = host.indexOf(`internal sealed record ${record}(`), text = host.slice(from, host.indexOf(");", from));
    expect(from, record).toBeGreaterThan(0);
    return [...text.slice(text.indexOf("(") + 1).replace(/\[property:[^\]]*\]/g, "").matchAll(/[\w.<>, ]*?[\w>?]+\s+(\w+)(?:\s*=[^,)]*)?(?=,\s|$)/g)].map((m) => camel(m[1]));
  };
  /** The words of a host enum. */
  const words = (name: string) => new RegExp(`enum ${name} \\{([^}]*)\\}`).exec(host)![1].split(",").map((word) => camel(word.trim()));
  /** The words of a type here: `export type Name = "a" | "b"` or a field's own list. */
  const listed = (text: string) => [...text.matchAll(/"(\w+)"/g)].map((m) => m[1]);
  const type = (name: string) => listed(new RegExp(`export type ${name} = ([^;]*);`).exec(here)![1]);

  it("use the host's words", () => {
    for (const [name, mine] of [["CaptureMode", "CaptureMode"], ["CaptureQuality", "CaptureQuality"], ["CaptureAbility", "CaptureAbility"], ["CaptureError", "CaptureError"], ["ReplayReason", "ReplayReason"]]) expect(type(mine).sort(), name).toEqual(words(name).sort());
    expect(listed(read("src/ui/src/screens/screenNames.ts").match(/export type ScreenPlace = ([^;]*);/)![1]).sort()).toEqual(words("CapturePlace").sort());
    expect(listed(/state: ("off"[^;]*);/.exec(here)![1]).sort()).toEqual(words("ReplayState").sort());
    expect(listed(/busy: \{ kind: ([^;]*);/.exec(here)![1]).sort()).toEqual(words("CaptureKind").sort());
  });

  it("have the host's fields", () => {
    const own = (name: string) => { const body = new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n?\\}\\n`).exec(here)![1]; return [...body.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{[^{}]*\}/g, "{}").replace(/\{[^{}]*\}/g, "{}").matchAll(/(\w+)\??:/g)].map((m) => m[1]).sort(); };
    for (const [record, name] of [["CaptureState", "CaptureState"], ["CaptureItem", "CaptureItem"], ["CaptureScreen", "CaptureScreen"]]) expect(own(name), record).toEqual(fields(record).sort());
    const part = (name: string) => [...new RegExp(`\\n  ${name}: \\{([^}]*)\\}`).exec(here)![1].matchAll(/(\w+)\??:/g)].map((m) => m[1]).sort();
    for (const [record, name] of [["CaptureReplay", "replay"], ["CaptureBusy", "busy"], ["CaptureResult", "result"], ["CaptureWaiting", "waiting"]]) expect(part(name), record).toEqual(fields(record).sort());
  });
});
