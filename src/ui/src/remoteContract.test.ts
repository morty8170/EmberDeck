// Contract between the phone page and the host's device rules: every widget kind the page shows "live" on a phone or
// tablet (remote/remoteSupport.ts) may send only commands the host allows for devices (Services/Remote/RemoteCommands.cs)
// and may read only configuration fields the host sends to devices (Services/Remote/RemoteFieldPolicy.cs, with the
// right data area). Read from the sources, like bridgeContract.test.ts. Both host files come from other parts of the
// feature; where one is not in the tree yet, its check is skipped and says so (it runs once the parts are merged).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commonConfig, remoteKinds } from "./remote/remoteSupport";

const remoteDir = join(__dirname, "../../EmberDeck/Services/Remote");
const commandsFile = join(remoteDir, "RemoteCommands.cs");
const policyFile = join(remoteDir, "RemoteFieldPolicy.cs");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"\\])\/\/.*$/gm, "$1");

/** Command names written in RemoteCommands.cs ("media.control", or a family as "sleep." / "sleep.*"). */
function hostCommandNames(source: string): { names: Set<string>; families: string[] } {
  const literals = [...stripComments(source).matchAll(/"([a-z][A-Za-z]*(?:\.[A-Za-z]+)*\.?\*?)"/g)].map((m) => m[1]);
  return {
    names: new Set(literals.filter((name) => !name.endsWith(".") && !name.endsWith("*"))),
    families: literals.filter((name) => name.endsWith(".") || name.endsWith(".*")).map((name) => name.replace(/\*$/, "")),
  };
}
const allowedBy = (host: ReturnType<typeof hostCommandNames>, command: string) =>
  host.names.has(command) || host.families.some((prefix) => command.startsWith(prefix));

/** WidgetConfigKeys of RemoteFieldPolicy.cs: field → data area in camelCase (null for RemoteScopes.None). */
function policyConfigKeys(source: string): Map<string, string | null> {
  const start = source.indexOf("WidgetConfigKeys = new Dictionary");
  const end = source.indexOf("}.ToFrozenDictionary", start);
  const block = start < 0 || end < 0 ? "" : source.slice(start, end);
  const scope = (name: string) => (name === "None" ? null : name[0].toLowerCase() + name.slice(1));
  return new Map([...block.matchAll(/\["([A-Za-z]+)"\]\s*=\s*RemoteScopes\.([A-Za-z]+)/g)].map((m) => [m[1], scope(m[2])]));
}

const live = remoteKinds(true).flatMap(([name, entry]) => (entry.support === "live" ? [{ name, ...entry }] : []));

describe("phone page and the host's device rules", () => {
  it("has live widget kinds to compare", () => {
    expect(live.length).toBeGreaterThan(10);
  });

  it.skipIf(!existsSync(commandsFile))("every live widget kind uses only commands of RemoteCommands.cs (skipped while that file is not in the tree)", () => {
    const host = hostCommandNames(readFileSync(commandsFile, "utf8"));
    expect(host.names.size).toBeGreaterThan(5);
    const refused = live.flatMap(({ name, commands }) => commands.filter((command) => !allowedBy(host, command)).map((command) => `${name}: ${command}`));
    expect(refused).toEqual([]);
  });

  it.skipIf(!existsSync(policyFile))("every live widget kind reads only fields RemoteFieldPolicy.cs sends, in its data area (skipped while that file is not in the tree)", () => {
    const keys = policyConfigKeys(readFileSync(policyFile, "utf8"));
    expect(keys.size).toBeGreaterThan(20);
    const missing = live.flatMap(({ name, config }) => [...commonConfig, ...config].filter((key) => !keys.has(key)).map((key) => `${name}: ${key}`));
    expect(missing).toEqual([]);
    // A field that needs a data area belongs to a widget of that area (notes need "notes", pictures "photos" …).
    const otherArea = live.flatMap(({ name, scopes, config }) => config.filter((key) => { const needed = keys.get(key); return needed && !(scopes as readonly string[]).includes(needed); }).map((key) => `${name}: ${key}`));
    expect(otherArea).toEqual([]);
  });

  it("reads both host files the way they are written (the parsers themselves)", () => {
    const commands = hostCommandNames(`// "shortcut.run" is never remote\n["media.control"] = Tier.Control, "sleep.", "audio.set", "spotify.*", "Nur am PC möglich."`);
    expect([...commands.names].sort()).toEqual(["audio.set", "media.control"]);
    expect(allowedBy(commands, "sleep.start")).toBe(true);
    expect(allowedBy(commands, "spotify.act")).toBe(true);
    expect(allowedBy(commands, "shortcut.run")).toBe(false);
    const policy = policyConfigKeys('SnapshotKeys = new Dictionary<string, RemoteScopes>\n{\n ["time"] = RemoteScopes.None,\n}.ToFrozenDictionary();\nWidgetConfigKeys = new Dictionary<string, RemoteScopes>\n{\n ["title"] = RemoteScopes.None,\n ["haEntities"] = RemoteScopes.HomeAssistant,\n}.ToFrozenDictionary(StringComparer.Ordinal);');
    expect([...policy]).toEqual([["title", null], ["haEntities", "homeAssistant"]]);
  });
});
