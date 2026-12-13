// Contract between the phone page and the host's device rules: every widget kind the page shows "live" on a phone or
// tablet (remote/remoteSupport.ts) may send only commands the host allows for devices (Services/Remote/RemoteCommands.cs)
// and may read only configuration fields the host sends to devices (Services/Remote/RemoteFieldPolicy.cs, with the
// right data area); the device centre's preview answers exactly the host's "View" reads (preview/previewHost.ts). Read
// from the sources, like bridgeContract.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { previewReads, readScopes } from "./preview/previewHost";
import { commonConfig, remoteKinds, remoteLaunch } from "./remote/remoteSupport";

const remoteDir = join(__dirname, "../../EmberDeck/Services/Remote");
const commandsFile = join(remoteDir, "RemoteCommands.cs");
const policyFile = join(remoteDir, "RemoteFieldPolicy.cs");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"\\])\/\/.*$/gm, "$1");

type Tier = "View" | "Control" | "Launch";
/** The allowlist of RemoteCommands.cs: only its entries `["name"] = View|Control|Launch(RemoteScopes.X | …, …)`, with
 * their tier and data areas (camelCase, without None) – never a name the file passes to the host for itself
 * (`Host("shortcut.run")`) or any other string in it. */
function hostEntries(source: string): Map<string, { tier: Tier; scopes: string[] }> {
  const entries = new Map<string, { tier: Tier; scopes: string[] }>();
  for (const m of stripComments(source).matchAll(/\["([a-z][A-Za-z]*(?:\.[A-Za-z]+)*)"\]\s*=\s*(View|Control|Launch)\(\s*((?:RemoteScopes\.[A-Za-z]+\s*\|?\s*)+),/g)) {
    const scopes = [...m[3].matchAll(/RemoteScopes\.([A-Za-z]+)/g)].map((s) => s[1]).filter((s) => s !== "None").map((s) => s[0].toLowerCase() + s.slice(1));
    entries.set(m[1], { tier: m[2] as Tier, scopes });
  }
  return entries;
}

/** WidgetConfigKeys of RemoteFieldPolicy.cs: field → data area in camelCase (null for RemoteScopes.None). */
function policyConfigKeys(source: string): Map<string, string | null> {
  const start = source.indexOf("WidgetConfigKeys = new Dictionary");
  const end = source.indexOf("}.ToFrozenDictionary", start);
  const block = start < 0 || end < 0 ? "" : source.slice(start, end);
  const scope = (name: string) => (name === "None" ? null : name[0].toLowerCase() + name.slice(1));
  return new Map([...block.matchAll(/\["([A-Za-z]+)"\]\s*=\s*RemoteScopes\.([A-Za-z]+)/g)].map((m) => [m[1], scope(m[2])]));
}

const live = remoteKinds(true).flatMap(([name, entry]) => (entry.support === "live" ? [{ name, ...entry }] : []));
const host = hostEntries(readFileSync(commandsFile, "utf8"));
const launchNames = new Set(Object.keys(remoteLaunch).map((kind) => `${kind}:launch`));

describe("phone page and the host's device rules", () => {
  it("has live widget kinds and host entries to compare", () => {
    expect(live.length).toBeGreaterThan(10);
    expect(host.size).toBeGreaterThan(20);
  });

  it("every live widget kind uses only commands of RemoteCommands.cs, Launch ones only over the Launch entries", () => {
    const refused = live.flatMap(({ name, commands }) => commands.filter((command) => {
      const entry = host.get(command);
      return !entry || (entry.tier === "Launch" && !launchNames.has(name));
    }).map((command) => `${name}: ${command}`));
    expect(refused).toEqual([]);
  });

  it("every live widget kind reads only fields RemoteFieldPolicy.cs sends, in its data area", () => {
    const keys = policyConfigKeys(readFileSync(policyFile, "utf8"));
    expect(keys.size).toBeGreaterThan(20);
    const missing = live.flatMap(({ name, config }) => [...commonConfig, ...config].filter((key) => !keys.has(key)).map((key) => `${name}: ${key}`));
    expect(missing).toEqual([]);
    // A field that needs a data area belongs to a widget of that area (notes need "notes", pictures "photos" …).
    const otherArea = live.flatMap(({ name, scopes, config }) => config.filter((key) => { const needed = keys.get(key); return needed && !(scopes as readonly string[]).includes(needed); }).map((key) => `${name}: ${key}`));
    expect(otherArea).toEqual([]);
  });

  it("the preview answers exactly the host's View reads, with the same data areas where it checks them", () => {
    // Finding C1-2: a read missing in the preview made a widget fail there that works on the device. "init" is the
    // preview's own answer; news pictures never go through the frame (named exception).
    const view = [...host].filter(([, entry]) => entry.tier === "View").map(([name]) => name).sort();
    expect([...previewReads, "init", "feeds.images"].sort()).toEqual(view);
    for (const [method, scopes] of Object.entries(readScopes)) expect([...scopes!].sort(), method).toEqual([...host.get(method)!.scopes].sort());
    // Every read that needs more than one data area is checked in the preview as well (the calendars: Home Assistant and calendar).
    const multi = [...previewReads].filter((method) => host.get(method)!.scopes.length > 1);
    expect(multi.every((method) => readScopes[method] !== undefined)).toBe(true);
    expect(readScopes["ha.events"]).toEqual(["homeAssistant", "calendar"]);
  });

  it("reads both host files the way they are written (the parsers themselves)", () => {
    // Finding E-3: only the allowlist's entries count, never a name the table hands to the host itself.
    const commands = hostEntries(`// ["shortcut.run"] = Launch(RemoteScopes.None, …) is never remote
      ["media.control"] = Control(RemoteScopes.Media, async (t, c) => await t.Host("media.control", MediaControl(c.Args))),
      ["ha.events"] = View(RemoteScopes.HomeAssistant | RemoteScopes.Calendar, async (t, c) => await t.Host("ha.events", t.CalendarArgs(c))),
      ["shortcut.start"] = Launch(RemoteScopes.None, (t, c) => t.StartShortcut(c)),
      return Started(c, "shortcut.start", Text(start["label"]), await Host("shortcut.run", start)); "Nur am PC möglich."`);
    expect([...commands.keys()].sort()).toEqual(["ha.events", "media.control", "shortcut.start"]);
    expect(commands.get("ha.events")).toEqual({ tier: "View", scopes: ["homeAssistant", "calendar"] });
    expect(commands.get("shortcut.start")).toEqual({ tier: "Launch", scopes: [] });
    expect(commands.has("shortcut.run")).toBe(false);
    expect(host.has("shortcut.run")).toBe(false);
    const policy = policyConfigKeys('SnapshotKeys = new Dictionary<string, RemoteScopes>\n{\n ["time"] = RemoteScopes.None,\n}.ToFrozenDictionary();\nWidgetConfigKeys = new Dictionary<string, RemoteScopes>\n{\n ["title"] = RemoteScopes.None,\n ["haEntities"] = RemoteScopes.HomeAssistant,\n}.ToFrozenDictionary(StringComparer.Ordinal);');
    expect([...policy]).toEqual([["title", null], ["haEntities", "homeAssistant"]]);
  });
});
