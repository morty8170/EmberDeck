// Contract between the phone page and the host's device rules: every widget kind the page shows "live" on a phone or
// tablet (remote/remoteSupport.ts) may send only commands the host allows for devices (Services/Remote/RemoteCommands.cs)
// and may read only configuration fields the host sends to devices (Services/Remote/RemoteFieldPolicy.cs, with the
// right data area); the device centre's preview answers exactly the host's "View" reads (preview/previewHost.ts). Read
// from the sources, like bridgeContract.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { helper } from "./mixer";
import { previewAlwaysKeys, previewReads, previewScopeKeys, readScopes } from "./preview/previewHost";
import { controlCommands, launchCommands } from "./remote/grants";
import { remoteHaDomains } from "./remote/haDomains";
import { commonConfig, remoteGranted, remoteKinds, remoteLaunch, remotePcControl, remoteSupport, remoteVariants } from "./remote/remoteSupport";
import { pageReport } from "./remote/screenReport";

const remoteDir = join(__dirname, "../../EmberDeck/Services/Remote");
/** The allowlist and the field policy are a core and three parts (lanes L8a–c of the Android app plan), read as one. */
const partNames = ["PcControl", "Launch", "Data"];
const commandsFile = join(remoteDir, "RemoteCommands.cs");
const policyFile = join(remoteDir, "RemoteFieldPolicy.cs");
const commandParts = partNames.map((part) => join(remoteDir, `RemoteCommands.${part}.cs`));
const policyParts = partNames.map((part) => join(remoteDir, `RemoteFieldPolicy.${part}.cs`));
const readAll = (files: string[]) => files.map((file) => readFileSync(file, "utf8")).join("\n");
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"\\])\/\/.*$/gm, "$1");

type Tier = "View" | "Control" | "Launch";
/** A right of the device's own an entry needs besides its tier (RemoteCommandTable.Grant). */
type HostGrant = "PcControl" | "DiscordControl" | "AgentApprovals";
type HostEntry = { tier: Tier; scopes: string[]; grant?: HostGrant };
/** The allowlist of RemoteCommands.cs and its parts: only its entries `["name"] = View|Control|Launch(RemoteScopes.X | …,
 * …)` (in a part `entries["name"] = …`, with a right `Control(RemoteScopes.X, Grant.Y, …)`), with their tier, data
 * areas (camelCase, without None) and right – never a name the file passes to the host for itself
 * (`Host("shortcut.run")`) or any other string in it. */
function hostEntries(source: string): Map<string, HostEntry> {
  const entries = new Map<string, HostEntry>();
  for (const m of stripComments(source).matchAll(/\["([a-z][A-Za-z]*(?:\.[A-Za-z]+)*)"\]\s*=\s*(View|Control|Launch)\(\s*((?:RemoteScopes\.[A-Za-z]+\s*\|?\s*)+),\s*(?:Grant\.([A-Za-z]+)\s*,)?/g)) {
    const scopes = [...m[3].matchAll(/RemoteScopes\.([A-Za-z]+)/g)].map((s) => s[1]).filter((s) => s !== "None").map((s) => s[0].toLowerCase() + s.slice(1));
    entries.set(m[1], { tier: m[2] as Tier, scopes, ...(m[4] ? { grant: m[4] as HostGrant } : {}) });
  }
  return entries;
}

const scopeName = (name: string) => (name === "None" ? null : name[0].toLowerCase() + name.slice(1));
/** WidgetConfigKeys (or another `name = new Dictionary<string, RemoteScopes>` table) of RemoteFieldPolicy.cs: field →
 * data area in camelCase (null for RemoteScopes.None). The core's table is CoreWidgetConfigKeys / CoreSnapshotKeys. */
function policyConfigKeys(source: string, name = "WidgetConfigKeys"): Map<string, string | null> {
  const start = source.indexOf(`${name} = new Dictionary`);
  const end = source.indexOf("}.ToFrozenDictionary", start);
  const block = start < 0 || end < 0 ? "" : source.slice(start, end);
  return new Map([...block.matchAll(/\["([A-Za-z]+)"\]\s*=\s*RemoteScopes\.([A-Za-z]+)/g)].map((m) => [m[1], scopeName(m[2])]));
}
/** What the parts add: `part.WidgetConfigKeys["name"] = RemoteScopes.X;` (or SnapshotKeys). */
function partConfigKeys(source: string, name = "WidgetConfigKeys"): Map<string, string | null> {
  return new Map([...stripComments(source).matchAll(new RegExp(`\\b${name}\\["([A-Za-z]+)"\\]\\s*=\\s*RemoteScopes\\.([A-Za-z]+)`, "g"))].map((m) => [m[1], scopeName(m[2])]));
}
/** The merged table as RemoteFieldPolicy's static constructor builds it: the core's and the parts'. */
const policyKeys = (name: "WidgetConfigKeys" | "SnapshotKeys") =>
  new Map([...policyConfigKeys(readFileSync(policyFile, "utf8"), `Core${name}`), ...partConfigKeys(readAll(policyParts), name)]);

const live = remoteKinds(true).flatMap(([name, entry]) => (entry.support === "live" ? [{ name, ...entry }] : []));
const host = hostEntries(readAll([commandsFile, ...commandParts]));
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
    const keys = policyKeys("WidgetConfigKeys");
    expect(keys.size).toBeGreaterThan(20);
    const missing = live.flatMap(({ name, config }) => [...commonConfig, ...config].filter((key) => !keys.has(key)).map((key) => `${name}: ${key}`));
    expect(missing).toEqual([]);
    // A field that needs a data area belongs to a widget of that area (notes need "notes", pictures "photos" …).
    const otherArea = live.flatMap(({ name, scopes, config }) => config.filter((key) => { const needed = keys.get(key); return needed && !(scopes as readonly string[]).includes(needed); }).map((key) => `${name}: ${key}`));
    expect(otherArea).toEqual([]);
  });

  it("the preview answers exactly the host's View reads, with the same data areas where it checks them", () => {
    // A read missing in the preview makes a widget fail there that works on the device. "init" is the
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

  it("knows the same background tools by name as the host, which keeps them out of the sleep timer", () => {
    const [, tools] = /\[GeneratedRegex\(@"([^"]+)", RegexOptions\.IgnoreCase \| RegexOptions\.CultureInvariant\)\]\s*private static partial Regex Tools\(\)/.exec(readFileSync(join(remoteDir, "../AudioPrograms.cs"), "utf8"))!;
    expect(helper.source).toBe(tools);
    expect(helper.flags).toBe("i");
  });

  it("the mixer reads exactly the fields the host writes, a device all but the process number and the microphone", () => {
    const service = stripComments(readFileSync(join(remoteDir, "../AudioService.cs"), "utf8")), read = service.slice(service.indexOf("private JsonNode ReadWindows()"), service.indexOf("internal Task<T> RunAsync"));
    const [devices, sessions] = [read.slice(read.indexOf("picture.Devices"), read.indexOf("picture.Sessions")), read.slice(read.indexOf("picture.Sessions"), read.indexOf("var state ="))]
      .map((part) => [...new Set([...part.matchAll(/\["([a-zA-Z]+)"\] =/g)].map((m) => m[1]))].sort());
    const types = stripComments(readFileSync(join(__dirname, "types.ts"), "utf8"));
    const fields = (name: string) => [...new RegExp(`interface ${name} \\{([^}]*)\\}`).exec(types)![1].matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]).sort();
    expect(sessions.length).toBeGreaterThan(10);
    expect(fields("AudioSession")).toEqual(sessions);
    expect(fields("AudioDevice")).toEqual(devices);
    expect(read).toContain('state["levels"] = true');
    const projection = stripComments(readFileSync(join(remoteDir, "RemoteProjection.cs"), "utf8")), start = projection.indexOf("private static JsonObject? AudioSession("), part = projection.slice(start, projection.indexOf("private static JsonNode? Media("));
    const told = new Set([...part.matchAll(/"([a-zA-Z]+)"/g)].map((m) => m[1]));
    expect([...told].sort()).toEqual(sessions.filter((field) => field !== "pid" && field !== "mic"));
    // One command of the mixer never names more sessions than the host takes.
    expect(/const SESSIONS = (\d+);/.exec(readFileSync(join(__dirname, "widgets/mixerChannels.ts"), "utf8"))![1]).toBe(/const int MaxSessions = (\d+);/.exec(service)![1]);
  });

  it("the preview cuts the live data to exactly the host's state keys, per data area", () => {
    // Finding of the first test on an iPhone: the preview showed more than the device got. The preview's cut and the
    // host's allowlist (SnapshotKeys) name the same keys for every data area, and the always-sent ones alike.
    const host = policyKeys("SnapshotKeys");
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
    // Only the PC actions widget sends it with the grant (remotePcActions), and the PC controls' power tiles (with the
    // right "PC-Steuerung", lane L8a) – the host runs it there only with the grant "PC-Aktionen" too (the handler above).
    const senders = live.filter(({ commands }) => (commands as readonly string[]).includes("power.action")).map(({ name }) => name);
    expect(senders).toEqual(["power:pcActions", "controls:pcControl"]);
  });

  it("confirms an update with the same grant, and nothing else about updates leaves the PC", () => {
    expect([...host.keys()].filter((name) => name.startsWith("update."))).toEqual(["update.install"]);
    expect(host.get("update.install")).toEqual({ tier: "Control", scopes: [] });
    const source = stripComments(readFileSync(join(remoteDir, "RemoteCommands.Update.cs"), "utf8"));
    expect(source.indexOf("if (!RemoteUpdateOffer.Allowed(c.Caller)) throw RemoteRefused.NotGranted();")).toBeGreaterThan(0);
    expect(source.indexOf("RemoteUpdateOffer.Allowed(c.Caller)")).toBeLessThan(source.indexOf('Host("update.install"'));
    // The state the host makes for it says what the card knows (types.ts UpdateOffer).
    const offer = readFileSync(join(remoteDir, "RemoteUpdateOffer.cs"), "utf8"), types = readFileSync(join(__dirname, "types.ts"), "utf8");
    expect(offer).toContain('Key = "updateOffer"');
    const states = [...(/const string Ready = (.*);/.exec(offer)?.[0] ?? "").matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
    expect(types).toContain(`  state: ${states.map((state) => `"${state}"`).join(" | ")};\n  confirm: boolean;`);
  });

  it("changes the PC's controls only with the right “PC-Steuerung”, reads them as the data areas allow (lane L8a)", () => {
    const commands = [...new Set(Object.values(remotePcControl).flatMap((entry) => entry!.commands as readonly string[]))];
    expect(commands.filter((command) => host.get(command)?.grant === "PcControl").sort()).toEqual([
      "capture.clip", "capture.replay", "capture.shot", "display.brightness", "display.hdr", "dnd.set", "oled.toggle", "power.setPlan", "timer.dismiss", "timer.extend", "timer.pause", "timer.reset", "timer.set", "timer.start", "windows.focus",
    ]);
    for (const read of ["timer.read", "display.list", "windows.list", "capture.read"]) expect([read, host.get(read)?.tier]).toEqual([read, "View"]);
    // Window titles need the data area "Fenster"; moving a window stays on the PC.
    expect(host.get("windows.list")!.scopes).toEqual(["windows"]);
    expect(host.get("windows.focus")).toEqual({ tier: "Control", scopes: ["windows"], grant: "PcControl" });
    expect(host.has("windows.move")).toBe(false);
    // Every other command of these widgets is one of the core's (volume, microphone, demand, the PC actions).
    expect(commands.filter((command) => !host.get(command)?.grant && host.get(command)?.tier !== "View").sort()).toEqual(["audio.set", "power.action"]);
  });

  it("switches Discord only with “Discord bedienen”, a fixed list on both sides (lane L8b)", () => {
    // The host's entry needs "Bedienen", the voice channel's data area and the device's right; its handler knows a fixed
    // list of actions, and the device's buttons send no other.
    expect(host.get("discord.action")).toEqual({ tier: "Control", scopes: ["discordVoice"], grant: "DiscordControl" });
    const part = stripComments(readFileSync(join(remoteDir, "RemoteCommands.Launch.cs"), "utf8"));
    const handler = part.slice(part.indexOf("private async Task<JsonNode?> DiscordButton(Call c)"), part.indexOf("private IEnumerable<JsonObject> DiscordFavorites()"));
    const allowed = [...handler.matchAll(/case\s+([^:]+):/g)].flatMap((m) => [...m[1].matchAll(/"([a-zA-Z]+)"/g)].map((w) => w[1])).sort();
    // Lane L9d: a person's local mute ("userMute", the direct controls' tap on another person). 0.35.2: looking through
    // servers and voice channels and keeping one as a favourite (RemoteCommands.Discord.cs).
    expect(allowed).toEqual(["channels", "deafen", "favorite", "favorites", "join", "leave", "mute", "servers", "userMute"]);
    // What the device's page (DeviceDiscordPage.tsx), its card (DiscordCard.tsx) and its menu (DiscordSheet.tsx) read, and the
    // controls all of them are made of (discord/).
    for (const file of [join("remote", "deviceDiscord.ts"), join("remote", "DiscordSheet.tsx"), join("discord", "ownVoice.ts"), join("discord", "people.ts"), join("discord", "calls.ts")]) {
      const ui = stripComments(readFileSync(join(__dirname, file), "utf8"));
      const sent = new Set([...ui.matchAll(/(?<!\{ )\baction: ([^,;}]+)/g), ...ui.matchAll(/\{ action: ([^,;}]+)/g)].flatMap((m) => [...m[1].matchAll(/"([a-zA-Z]+)"/g)].map((w) => w[1])));
      expect([file, [...sent].filter((action) => !allowed.includes(action))]).toEqual([file, []]);
      expect(sent.size).toBeGreaterThan(0);
    }
    // Only the Discord card with the right sends it.
    expect(live.filter(({ commands }) => (commands as readonly string[]).includes("discord.action")).map(({ name }) => name)).toEqual(["discord:discordControl"]);
  });

  it("the host reads exactly the numbers a page says about its screen, and sends them on under the same names", () => {
    const { screen } = pageReport({ innerWidth: 412, innerHeight: 915, screen: { width: 412, height: 915 } }, () => ({ top: 32, right: 0, bottom: 0, left: 0 }));
    const source = stripComments(readFileSync(join(remoteDir, "DeviceScreen.cs"), "utf8"));
    const frame = source.slice(source.indexOf("DeviceScreen? Read("), source.indexOf("DeviceScreen? Usable(")), edges = source.slice(source.indexOf("ScreenSide? Read("), source.indexOf("JsonObject ToJson()"));
    const read = new Set([frame, edges].flatMap((part) => [...part.matchAll(/\["([a-z]+)"\]/g)].map((m) => m[1])));
    expect([...read].sort()).toEqual(Object.keys(screen!).sort());
    // commands.ts: the status names the same (the host writes its records' fields in camelCase).
    const contract = readFileSync(join(__dirname, "commands.ts"), "utf8");
    const fields = (text: string) => [...text.matchAll(/(\w+)\??: /g)].map((m) => m[1]).sort();
    const side = /interface DeviceScreenSide \{([^}]*)\}/.exec(contract)![1], whole = /interface DeviceScreenInfo \{([^}]*)\}/.exec(contract)![1];
    const record = (name: string) => [...new RegExp(`record ${name}\\(([^)]*)\\)`).exec(source)![1].matchAll(/(\w+)(?:,|$)/g)].map((m) => m[1].toLowerCase()).sort();
    expect(fields(side)).toEqual(record("ScreenSide"));
    expect(fields(whole)).toEqual([...record("DeviceScreen"), "landscape", "portrait"].sort());
  });

  it("names the right of a refused command from the host's own tiers (R43)", () => {
    // grants.ts says "Rechte → Bedienen" or "→ Programme starten" for a refused command: its lists are the host's (the
    // entries that need a right of their own name that right instead; lane L5a).
    const tierOf = (tier: Tier) => [...host].filter(([, entry]) => entry.tier === tier && !entry.grant).map(([name]) => name).sort();
    expect([...controlCommands].sort()).toEqual(tierOf("Control"));
    expect([...launchCommands].sort()).toEqual(tierOf("Launch"));
  });

  it("reads both host files the way they are written (the parsers themselves)", () => {
    // Only the allowlist's entries count, never a name the table hands to the host itself.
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
    // The parts (Android app plan): entries with a right, and the policy's additions; comments never count.
    const parts = hostEntries(`// entries["oled.toggle"] = Control(RemoteScopes.None, Grant.PcControl, …) is only an example
      entries["windows.list"] = View(RemoteScopes.Windows, async (t, c) => await t.Host("windows.list", [])),
      entries["windows.focus"] = Control(RemoteScopes.Windows, Grant.PcControl, (t, c) => t.FocusWindow(c));`);
    expect([...parts]).toEqual([["windows.list", { tier: "View", scopes: ["windows"] }], ["windows.focus", { tier: "Control", scopes: ["windows"], grant: "PcControl" }]]);
    const added = partConfigKeys('// part.WidgetConfigKeys["example"] = RemoteScopes.None;\n part.WidgetConfigKeys["friendFavorites"] = RemoteScopes.Friends;\n part.SnapshotKeys["kitchenTimer"] = RemoteScopes.None;');
    expect([...added]).toEqual([["friendFavorites", "friends"]]);
    expect([...partConfigKeys(' part.SnapshotKeys["kitchenTimer"] = RemoteScopes.None;', "SnapshotKeys")]).toEqual([["kitchenTimer", null]]);
  });

  it("reads the core and every part of the allowlist and the field policy", () => {
    // Each part file exists (the core calls its registration; RemoteCommandPartsTests.cs) and is read here.
    for (const file of [...commandParts, ...policyParts]) expect(readFileSync(file, "utf8")).toMatch(/static partial void Register(PcControl|Launch|Data)\(/);
    expect(policyKeys("WidgetConfigKeys").get("haEntities")).toBe("homeAssistant");
    expect(policyKeys("SnapshotKeys").get("media")).toBe("media");
  });
});

describe("the live widgets' own sources", () => {
  // Before, a link in a live widget sent "shortcut.run" from the phone; the host refused it ("Nur am PC möglich.")
  // at every tap. Every command a live widget's source sends is one of its kinds' device commands (remoteSupport.ts), or
  // one of these named commands that only the PC sends, each behind a role check in that file.
  const sources: Record<string, readonly string[]> = {
    "InfoWidgets.tsx": ["news", "markets"],
    "GitHubWidget.tsx": ["github"],
    "widgets/Media.tsx": ["media"],
    "Spotify.tsx": ["media"],
    "extraWidgets.tsx": ["homecontrols", "calendar", "timer", "windows"],
    "PhotoFrame.tsx": ["photos"],
    // One reader for all of them (0.35.2). The clock designs' day arc shows the weather place's sunrise and sunset (0.34).
    "useWeather.ts": ["weather"],
    "widgets/Weather.tsx": ["weather"],
    "clock/designs.tsx": ["clock"],
    // "PC-Steuerung" (lane L8a): the PC controls with their tiles, the power plans, the brightness tile.
    "widgets/Controls.tsx": ["controls", "oled", "dnd", "volume", "micmute"],
    "widgets/Brightness.tsx": ["controls"],
    "SystemWidgets.tsx": ["powerplan", "storage", "batteries"],
    // Lane L8b: the device's parts of built widgets, of the media widget (music apps) and its Discord card.
    "widgets/DeviceBlocks.tsx": ["custom"],
    "widgets/DeviceMusic.tsx": ["media"],
    "remote/DiscordCard.tsx": ["discord"],
    // Lane L8c: notifications and AI approvals (their lists come through remote/deviceInbox.ts) and Steam friends.
    "widgets/Notifications.tsx": ["notifications"],
    "remote/deviceInbox.ts": ["notifications", "agents"],
    "SteamFriends.tsx": ["friends"],
    // 0.34: the hardware card's detail views (history, speed test).
    "widgets/Sensors.tsx": ["sensors"],
    "widgets/hardware/HardwareDetail.tsx": ["sensors"],
    "widgets/hardware/SpeedTest.tsx": ["sensors"],
    // 0.35: new tasks and notes, ticks.
    "NotesWidgets.tsx": ["notes", "checklist"],
    "widgets/NotesDirect.tsx": ["notes", "checklist"],
  };
  const pcOnly: Record<string, readonly string[]> = {
    "NotesWidgets.tsx": ["system.keyboard" /* the PC's editor and field: a device has its own, widgets/NotesDirect.tsx */],
    "InfoWidgets.tsx": ["shortcut.run" /* useOpenLink: the PC's browser; a phone opens its own */, "notification.add" /* price alerts: hostRole() === "panel" */],
    "GitHubWidget.tsx": ["github.createIssue", "github.issueUrl" /* "Neu melden": the tab only at the PC */],
    "Spotify.tsx": ["integrations.status" /* hostRole() === "panel" */],
    "extraWidgets.tsx": ["windows.move" /* moving a window to another monitor: the button only on the panel */],
    "PhotoFrame.tsx": ["photos.info" /* date and name: hostRole() !== "panel" returns */],
  };
  const commandsOf = (kind: string) => {
    // The base, its variants and every right's entry of the kind (a right's entry may add commands, e.g. answering
    // approvals with "KI-Freigaben").
    const entries = [remoteSupport[kind as keyof typeof remoteSupport], ...Object.entries(remoteVariants).filter(([name]) => name.startsWith(kind + ":")).map(([, entry]) => entry),
      ...Object.values(remoteGranted).map((table) => table[kind as keyof typeof table])].filter((entry) => entry?.support === "live");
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
