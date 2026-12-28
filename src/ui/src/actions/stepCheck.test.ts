// The interface and the host give the same answer about a step (StepTableTests.cs reads the same cases).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chainProblem, fileTypes, stepKinds, stepProblem, validKeys, type StepFields } from "./stepCheck";

const root = join(__dirname, "../../../..");
const cases = JSON.parse(readFileSync(join(root, "tests/step-cases.json"), "utf8")) as { valid: StepFields[]; missingAsNull: StepFields[]; invalid: unknown[] };
const launcher = readFileSync(join(root, "src/EmberDeck/Services/LauncherService.cs"), "utf8");
const step = readFileSync(join(root, "src/EmberDeck/Services/Steps/Step.cs"), "utf8");

describe("a step", () => {
  it.each(cases.valid.map((c) => [JSON.stringify(c), c] as const))("complete: %s", (_, c) => expect(stepProblem(c)).toBeNull());
  it.each(cases.missingAsNull.map((c) => [JSON.stringify(c), c] as const))("complete, null is as missing: %s", (_, c) => expect(stepProblem(c)).toBeNull());
  it.each(cases.invalid.map((c) => [JSON.stringify(c), c] as const))("not: %s", (_, c) => expect(stepProblem(c)).not.toBeNull());

  it("tells a kind of a newer version from a broken step", () => {
    expect(stepProblem({ type: "teleport", target: "x" })).toBe("unknown");
    expect(stepProblem({ type: "constructor", target: "x" })).toBe("unknown");
    expect(stepProblem({ type: "volume", target: "output" })).toBe("incomplete");
    expect(stepProblem(null)).toBe("incomplete");
    // A field an editor emptied is not in the file the host reads.
    expect(stepProblem({ type: "media", target: "next", steps: undefined, value: undefined, confirm: undefined })).toBeNull();
  });

  it("knows the keys and file types the host knows", () => {
    const named = /NamedKeys = new[\s\S]*?\{([\s\S]*?)\};/.exec(launcher)![1];
    const names = [...named.matchAll(/\["([A-Z]+)"\]/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((name) => !validKeys(name))).toEqual([]);
    const types = [.../FileTypes = new[\s\S]*?\{([\s\S]*?)\};/.exec(step)![1].matchAll(/"\.([a-z0-9]+)"/g)].map((m) => m[1]);
    expect([...fileTypes].sort()).toEqual(types.sort());
  });
});

describe("several steps", () => {
  const next = { type: "media", target: "next" }, wait = { type: "wait", target: "time", value: 30 }, lock = { type: "power", target: "lock" };
  it("fit together like in the host", () => {
    expect(chainProblem([next, wait, wait, lock])).toBeNull();
    expect(chainProblem([])).toBe("incomplete");
    expect(chainProblem(Array.from({ length: 13 }, () => next))).toBe("incomplete");
    expect(chainProblem([wait, wait, { ...wait, value: 0.5 }])).toBe("tooLong");
    expect(chainProblem([lock, next])).toBe("powerLast");
    expect(chainProblem([next, { type: "teleport", target: "x" }, { type: "app" }])).toBe("unknown");
  });
  it("covers every kind with a case", () => expect([...new Set(cases.valid.map((c) => c.type))].sort()).toEqual([...stepKinds].sort()));
});
