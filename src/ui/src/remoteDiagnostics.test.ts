// Contract of the automatic diagnosis between the interface and the host: every fixed list of remote/diagnostics.ts is
// the host's (Services/Remote/RemoteDiagnosis.cs, RemoteRefusal.cs), in the same order, and the phone's start codes
// (remote/bootCodes.ts) are exactly the codes the host accepts in a phone report. Read from the sources, like
// remoteContract.test.ts, so a code added or renamed on one side fails here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BOOT_CODES } from "./remote/bootCodes";
import {
  PHONE_REPORT_MAX_AGE_S, REMOTE_CHECK_CODES, REMOTE_CHECK_IDS, REMOTE_CHECK_PARAMS, REMOTE_CHECK_STATES, REMOTE_PHONE_STAGES,
  REMOTE_REFUSAL_CODES, REMOTE_ROUTE_CLASSES, phoneReportFrame,
} from "./remote/diagnostics";

const remoteDir = join(__dirname, "../../EmberDeck/Services/Remote");
const diagnosis = readFileSync(join(remoteDir, "RemoteDiagnosis.cs"), "utf8");
const refusal = readFileSync(join(remoteDir, "RemoteRefusal.cs"), "utf8");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"\\])\/\/.*$/gm, "$1");

/** The `All` list of `public static class <name>` in a C# source, its entries resolved: a string literal as it is, a
 * constant name to the value of that class's `const string`. An unknown name stays as "?name" (and fails the test). */
function hostList(source: string, name: string): string[] {
  const start = source.indexOf(`public static class ${name}`);
  if (start < 0) return [`no class ${name}`];
  const block = stripComments(source.slice(start, source.indexOf("\n}", start)));
  const constants = new Map([...block.matchAll(/const string (\w+) = "([^"]*)";/g)].map((m) => [m[1], m[2]]));
  const list = /\bAll\s*=\s*\[([\s\S]*?)\];/.exec(block)?.[1] ?? "";
  return list.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => entry.startsWith('"') ? JSON.parse(entry) as string : constants.get(entry) ?? `?${entry}`);
}

describe("diagnosis contract between interface and host", () => {
  it.each([
    ["RemoteCheckIds", diagnosis, REMOTE_CHECK_IDS],
    ["RemoteCheckStates", diagnosis, REMOTE_CHECK_STATES],
    ["RemoteCheckCodes", diagnosis, REMOTE_CHECK_CODES],
    ["RemoteCheckParams", diagnosis, REMOTE_CHECK_PARAMS],
    ["RemotePhoneStages", diagnosis, REMOTE_PHONE_STAGES],
    ["RemoteRefusalCodes", refusal, REMOTE_REFUSAL_CODES],
    ["RemoteRouteClasses", refusal, REMOTE_ROUTE_CLASSES],
  ] as const)("%s names the same entries in the same order", (name, source, list) => {
    const host = hostList(source, name);
    expect(host.length).toBeGreaterThan(2);
    expect(host).toEqual([...list]);
    expect(new Set(host).size).toBe(host.length);
  });

  it("a phone reports exactly the start codes of bootCodes.ts", () => {
    expect(hostList(diagnosis, "RemotePhoneCodes")).toEqual(Object.values(BOOT_CODES));
  });

  it("the host keeps reports as long as the phone may send them late", () => {
    expect(diagnosis).toMatch(/MaxAge = TimeSpan\.FromDays\(7\)/);
    expect(PHONE_REPORT_MAX_AGE_S).toBe(7 * 24 * 3600);
  });

  it("every check has its own id, every code is a short kebab word", () => {
    for (const code of [...REMOTE_CHECK_IDS, ...REMOTE_CHECK_CODES]) expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it("reads a C# list the way it is written (the parser itself)", () => {
    const sample = 'public static class X\n{\n    // public const string Gone = "gone";\n    public const string A = "a";\n    public const string B = "b-c";\n    public static readonly IReadOnlyList<string> All = [A, B, "d"];\n}\n';
    expect(hostList(sample, "X")).toEqual(["a", "b-c", "d"]);
    expect(hostList('public static class Y\n{\n    public static readonly IReadOnlyList<string> All = [Missing];\n}\n', "Y")).toEqual(["?Missing"]);
  });
});

describe("the phone's report frame", () => {
  it("carries the stage, the code and whole seconds within the limit", () => {
    expect(phoneReportFrame("init", BOOT_CODES.initTimeout)).toEqual({ t: "diag", stage: "init", code: "E-INIT-TIMEOUT" });
    expect(phoneReportFrame("load", BOOT_CODES.loadFailed, 12.7)).toEqual({ t: "diag", stage: "load", code: "E-LOAD-FAILED", ago: 12 });
    expect(phoneReportFrame("boot", BOOT_CODES.bootError, 1e12).ago).toBe(PHONE_REPORT_MAX_AGE_S);
    expect(phoneReportFrame("boot", null, -5)).toEqual({ t: "diag", stage: "boot", code: null });
    expect(phoneReportFrame("boot", null, Number.NaN)).toEqual({ t: "diag", stage: "boot", code: null });
  });
  it("never sends a code with ready", () => {
    expect(phoneReportFrame("ready", BOOT_CODES.initTimeout)).toEqual({ t: "diag", stage: "ready", code: null });
  });
});
