// Contract between the phone page and the host's device rules: every widget kind the page shows "live" on a phone or
// tablet (remote/remoteSupport.ts) may send only commands the host allows for devices (Services/Remote/RemoteCommands.cs)
// and may read only configuration fields the host sends to devices (Services/Remote/RemoteFieldPolicy.cs, with the
// right data area); the device centre's preview answers exactly the host's "View" reads (preview/previewHost.ts). Read
// from the sources, like bridgeContract.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { previewAlwaysKeys, previewReads, previewScopeKeys, readScopes } from "./preview/previewHost";
import { controlCommands, launchCommands } from "./remote/grants";
import { remoteHaDomains } from "./remote/haDomains";
import { commonConfig, remoteKinds, remoteLaunch, remoteSupport, remoteVariants } from "./remote/remoteSupport";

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

/** WidgetConfigKeys (or another `name = new Dictionary<string, RemoteScopes>` table) of RemoteFieldPolicy.cs: field →
 * data area in camelCase (null for RemoteScopes.None). */
function policyConfigKeys(source: string, name = "WidgetConfigKeys"): Map<string, string | null> {
  const start = source.indexOf(`${name} = new Dictionary`);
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

  it("the volume tile and the mixer change the volume with audio.set, a command of the tier “Bedienen”", () => {
    // A device with "Nur ansehen" shows them read-only and says where to allow it (remote/deviceControl.ts), because the
    // host refuses audio.set below Control.
    expect(host.get("audio.set")).toEqual({ tier: "Control", scopes: ["media"] });
    for (const kind of ["volume", "mixer"] as const) {
      const entry = remoteSupport[kind];
      expect(entry.support === "live" && entry.commands.includes("audio.set"), kind).toBe(true);
    }
  });

  it("the preview cuts the live data to exactly the host's state keys, per data area", () => {
    // Finding of the first test on an iPhone: the preview showed more than the device got. The preview's cut and the
    // host's allowlist (SnapshotKeys) name the same keys for every data area, and the always-sent ones alike.
    const host = policyConfigKeys(readFileSync(policyFile, "utf8"), "SnapshotKeys");
    expect(host.size).toBeGreaterThan(20);
    const hostKeys = (scope: string | null) => [...host].filter(([, area]) => area === scope).map(([key]) => key).sort();
    expect([...previewAlwaysKeys].sort()).toEqual(hostKeys(null));
    for (const [scope, keys] of Object.entries(previewScopeKeys)) expect([...keys].sort(), scope).toEqual(hostKeys(scope));
    const areas = new Set([...host.values()].filter((area): area is string => area !== null));
    expect([...areas].every((area) => area in previewScopeKeys)).toBe(true);
  });

  it("switches exactly the Home Assistant domains the host allows, and gets no thermostat action (ruling R40)", () => {
    const source = stripComments(readFileSync(commandsFile, "utf8"));
    const list = (name: string) => [...(new RegExp(`${name}\\s*=\\s*new\\[\\]\\s*\\{([^}]*)\\}`).exec(source)?.[1] ?? "").matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    const toggle = list("HaToggleDomains"), scripts = list("HaScriptDomains");
    expect(toggle.length).toBeGreaterThan(3);
    expect([...remoteHaDomains].sort()).toEqual([...toggle, ...scripts].sort());
    // The finer controls only for domains a device may switch: never a thermostat (it is read-only on a device).
    const calls = source.slice(source.indexOf("HaCallActions = new Dictionary"), source.indexOf("}.ToFrozenDictionary", source.indexOf("HaCallActions = new Dictionary")));
    const callDomains = [...calls.matchAll(/\["([a-z_]+)"\]\s*=/g)].map((m) => m[1]);
    expect(callDomains.length).toBeGreaterThan(2);
    expect(callDomains.every((domain) => toggle.includes(domain))).toBe(true);
    expect(callDomains).not.toContain("climate");
    expect(remoteHaDomains.has("climate")).toBe(false);
  });

  it("runs the PC actions as “Bedienen” with the grant “PC-Aktionen” only, exactly the widget's actions (ruling R42)", () => {
    // R42 lifts R40 for this grant only: the host's entry needs "Bedienen" and no data area, and its handler checks the
    // device's own grant before anything runs; its list of actions is the PC actions widget's.
    expect(host.get("power.action")).toEqual({ tier: "Control", scopes: [] });
    const source = stripComments(readFileSync(commandsFile, "utf8"));
    const handler = source.slice(source.indexOf("private async Task<JsonNode?> RunPcAction(Call c)"));
    expect(handler.indexOf("if (!c.Caller.Device.PcActions) throw RemoteRefused.NotGranted();")).toBeGreaterThan(0);
    expect(handler.indexOf("if (!c.Caller.Device.PcActions)")).toBeLessThan(handler.indexOf('Host("power.action"'));
    const actions = [...(/PcActions\s*=\s*new\[\]\s*\{([^}]*)\}/.exec(source)?.[1] ?? "").matchAll(/"([a-z]+)"/g)].map((m) => m[1]).sort();
    const widget = readFileSync(join(__dirname, "PowerWidget.tsx"), "utf8");
    const block = widget.slice(widget.indexOf("export const powerActions = {"), widget.indexOf("} as const satisfies"));
    const offered = [...block.matchAll(/^\s*([a-z]+):\s*\{/gm)].map((m) => m[1]).sort();
    expect(offered.length).toBe(7);
    expect(actions).toEqual(offered);
    // Only the PC actions widget sends it, and only with the grant (remotePcActions); no other live kind does.
    const senders = live.filter(({ commands }) => (commands as readonly string[]).includes("power.action")).map(({ name }) => name);
    expect(senders).toEqual(["power:pcActions"]);
  });

  it("names the right of a refused command from the host's own tiers (R43)", () => {
    // grants.ts says "Rechte → Bedienen" or "→ Programme starten" for a refused command: its lists are the host's.
    const tierOf = (tier: Tier) => [...host].filter(([, entry]) => entry.tier === tier).map(([name]) => name).sort();
    expect([...controlCommands].sort()).toEqual(tierOf("Control"));
    expect([...launchCommands].sort()).toEqual(tierOf("Launch"));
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

describe("the live widgets' own sources", () => {
  // Finding E-1: a link in a live widget sent "shortcut.run" from the phone; the host refused it ("Nur am PC möglich.")
  // at every tap. Every command a live widget's source sends is one of its kinds' device commands (remoteSupport.ts), or
  // one of these named commands that only the PC sends, each behind a role check in that file.
  const sources: Record<string, readonly string[]> = {
    "InfoWidgets.tsx": ["news", "markets"],
    "GitHubWidget.tsx": ["github"],
    "widgets/Media.tsx": ["media"],
    "Spotify.tsx": ["media"],
    "extraWidgets.tsx": ["homecontrols", "calendar"],
    "PhotoFrame.tsx": ["photos"],
    "widgets/Weather.tsx": ["weather"],
  };
  const pcOnly: Record<string, readonly string[]> = {
    "InfoWidgets.tsx": ["shortcut.run" /* useOpenLink: the PC's browser; a phone opens its own */, "notification.add" /* price alerts: hostRole() === "panel" */],
    "GitHubWidget.tsx": ["github.createIssue", "github.issueUrl" /* "Neu melden": the tab only at the PC */],
    "Spotify.tsx": ["integrations.status" /* hostRole() === "panel" */],
    "extraWidgets.tsx": ["windows.focus", "windows.list", "windows.move" /* the window switcher, a PC-only kind */],
    "PhotoFrame.tsx": ["photos.info" /* date and name: hostRole() !== "panel" returns */],
  };
  const commandsOf = (kind: string) => {
    const entries = [remoteSupport[kind as keyof typeof remoteSupport], ...Object.entries(remoteVariants).filter(([name]) => name.startsWith(kind + ":")).map(([, entry]) => entry),
      remoteLaunch[kind as keyof typeof remoteLaunch]].filter((entry) => entry?.support === "live");
    return entries.flatMap((entry) => (entry as { commands: readonly string[] }).commands);
  };
  it("send only device commands of their kinds, or named PC-only ones", () => {
    const stray = Object.entries(sources).flatMap(([file, kinds]) => {
      const code = stripComments(readFileSync(join(__dirname, file), "utf8"));
      const sent = [...new Set([...code.matchAll(/\b(?:run|call)\(\s*"([a-z][A-Za-z]*(?:\.[A-Za-z]+)+)"/g)].map((m) => m[1]))];
      const allowed = new Set([...kinds.flatMap(commandsOf), ...(pcOnly[file] ?? [])]);
      return sent.filter((command) => !allowed.has(command)).map((command) => `${file}: ${command}`);
    });
    expect(stray).toEqual([]);
  });
  it("opens links on a device in its own browser, never through the PC", () => {
    const code = stripComments(readFileSync(join(__dirname, "InfoWidgets.tsx"), "utf8"));
    const body = code.slice(code.indexOf("export function useOpenLink()"), code.indexOf("export function NewsWidget"));
    const remote = body.indexOf('if (role === "remote") { window.open(url, "_blank", "noopener,noreferrer"); return; }');
    const preview = body.indexOf('if (role === "preview") return;');
    expect(remote).toBeGreaterThan(0);
    expect(preview).toBeGreaterThan(0);
    expect(body.indexOf('run("shortcut.run"')).toBeGreaterThan(Math.max(remote, preview));
  });
  it("treat the preview like a device: only the panel adds a GitHub report or switches a read-only tile (finding E-8)", () => {
    // `=== "remote"` would let the device centre's preview offer what the device then refuses.
    for (const [file, gate] of [["GitHubWidget.tsx", 'const tabs = hostRole() !== "panel" ? all.filter(([id]) => id !== "new") : all;'],
      ["extraWidgets.tsx", 'const readOnly = hostRole() !== "panel" && !remoteHaDomains.has(control.domain);']]) {
      const code = stripComments(readFileSync(join(__dirname, file), "utf8"));
      expect(code).toContain(gate);
      expect(code).not.toMatch(/hostRole\(\)\s*===\s*"remote"/);
    }
  });
});
