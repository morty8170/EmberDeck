// Contract between the interface and the host: the typed command map (commands.ts: Commands) names exactly the commands
// of the host's table (MainWindow.Commands(), run by BridgeDispatcher), and the event map (Events) exactly the events the
// host sends; every command the interface sends has an entry in the host's table, and every host command has a caller
// (or is listed below with its reason). Read from the sources, like the language checks, so a renamed or removed
// command on one side fails here instead of in the running app. `call`/`run` take only names of the map, so together
// with the compiler a misspelt command cannot reach the host.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mainWindowSource } from "./test/hostSource";

const ui = join(__dirname);
const hostFile = mainWindowSource();

/** The entries of a type in commands.ts (`export type Name = { … };`), in order, duplicates kept: one per line, two
 * spaces in, the name in quotes. `strays` are other lines at that depth (an entry written differently would escape the
 * comparison, so it fails the test instead). */
function mapEntries(source: string, type: string): { names: string[]; strays: string[] } {
  const start = source.indexOf(`export type ${type} = {`);
  if (start < 0) return { names: [], strays: [`no "export type ${type} = {"`] };
  const end = source.indexOf("\n};", start);
  const lines = source.slice(source.indexOf("\n", start) + 1, end).split(/\r?\n/).filter((line) => /^ {2}\S/.test(line));
  const names = lines.flatMap((line) => /^ {2}"([A-Za-z][\w.]*)":/.exec(line)?.[1] ?? []);
  const strays = lines.filter((line) => !/^ {2}("[A-Za-z][\w.]*":|\/\/|\/\*\*|\};?\s*$)/.test(line));
  return { names, strays };
}
/** What differs between the host's list and the map: names only on one side, and names given twice on either. */
function compareLists(host: string[], map: string[]) {
  const twice = (list: string[]) => [...new Set(list.filter((name, i) => list.indexOf(name) !== i))];
  return {
    missingInMap: [...new Set(host.filter((name) => !map.includes(name)))],
    notOnHost: [...new Set(map.filter((name) => !host.includes(name)))],
    duplicates: [...twice(host), ...twice(map)],
  };
}
const commandsFile = readFileSync(join(ui, "commands.ts"), "utf8");

/** The entries of the command table in MainWindow.Commands() ({ "name", args => … }), in order, duplicates kept. */
function hostTable(): string[] {
  const start = hostFile.indexOf("private BridgeCommands Commands() => new()");
  const end = hostFile.indexOf("\n    };", start);
  expect(start, "command table MainWindow.Commands()").toBeGreaterThan(0);
  return [...hostFile.slice(start, end).matchAll(/\{ "([A-Za-z][\w.]*)", (?:async )?(?:_|args) =>/g)].map((m) => m[1]);
}
const hostEntries = hostTable();
function hostCommands(): Set<string> {
  return new Set(hostEntries);
}

/** The interface's code; the command map itself names every command and is no caller. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "locales" || /\.test\.tsx?$/.test(e.name) || join(dir, e.name) === join(ui, "commands.ts")) return [];
    if (e.isDirectory()) return sources(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const host = hostCommands();
const namespaces = new Set([...host].filter((c) => c.includes(".")).map((c) => c.split(".")[0]));
/** Event names with a dot ("remote.open") share the namespace of commands, so a listener is no command call. */
const events = new Set(mapEntries(commandsFile, "Events").names.filter((name) => !host.has(name)));
const texts = sources(ui).map((file) => ({ file: file.slice(ui.length + 1).replace(/\\/g, "/"), src: strip(readFileSync(file, "utf8")) }));
/** Names passed straight to the bridge (run/call/send wrappers; commands are "namespace.name", only "init" has no dot,
 * and Grid.tsx has its own send() for touch events), and every "namespace.name" literal of a host namespace (commands
 * chosen in a condition, method tables). */
const sent = texts.flatMap(({ file, src }) => [
  ...[...src.matchAll(/\b(?:run|call|send|runQuiet)\s*(?:<[^>()]*>)?\(\s*["'`]([A-Za-z][\w.]*)["'`]/g)]
    .filter((m) => m[1].includes(".") || host.has(m[1])).map((m) => ({ file, name: m[1] })),
  ...[...src.matchAll(/["'`]([a-z][A-Za-z]*\.[A-Za-z]+)["'`]/g)].filter((m) => namespaces.has(m[1].split(".")[0])).map((m) => ({ file, name: m[1] })),
]).filter(({ name }) => !events.has(name));

/** Host commands without a caller in the interface, each with its reason. */
const hostOnly: Record<string, string> = {
  "codex.archive": "the host end-to-end tests (src/ui/e2e) archive their test sessions with it",
  // 0.27: "Bericht kopieren" left Hilfe & Info; Problem melden copies its own summary (report.copySummary). The entry
  // goes when the host drops the command.
  "diagnostics.copy": "replaced in the interface by report.copySummary (Problem melden); still in the host's table",
  // DEVELOPMENT MARKER (Android app plan): the host side of lane L2 is in; the USB assistant of lane L3 calls them. The
  // integration removes these four entries (the check below fails once the callers are there).
  "remote.app.install": "lane L3's USB assistant calls it (Android app plan, integration)",
  "remote.app.open": "lane L3's USB assistant calls it (Android app plan, integration)",
  "remote.app.remove": "lane L3's USB assistant calls it (Android app plan, integration)",
  "remote.app.autoUpdate": "lane L3's USB assistant calls it (Android app plan, integration)",
};
/** DEVELOPMENT MARKER (Android app plan, Task 0; the integration removes it): commands typed in commands.ts ahead of
 * their host side. Lane L5a registers "remote.defaults" (lane L2's "remote.app.*" are on the host); until then it is not
 * on the host, and a lane that already calls it is not failed for it. Once a name is on the host it is checked like any
 * other. */
const pendingOnHost = new Set(["remote.defaults"]);
const pending = (name: string) => pendingOnHost.has(name) && !host.has(name);
/** Host events nothing in the interface listens to, each with its reason. */
const eventsWithoutListener: Record<string, string> = {
  monitors: "the next regular update carries the displays as well (commands.ts: Events)",
};

describe("bridge commands between interface and host", () => {
  it("finds the host's commands", () => {
    expect(host.size).toBeGreaterThan(100);
    expect(host.has("init")).toBe(true);
  });

  it("names every host command once", () => {
    // The table is a dictionary: a second entry would replace the first (the host refuses it at start).
    expect(hostEntries.filter((name, i) => hostEntries.indexOf(name) !== i)).toEqual([]);
  });

  it("has a host case for every command the interface sends", () => {
    const missing = sent.filter(({ name }) => !host.has(name) && !pending(name)).map(({ file, name }) => `${file}: ${name}`);
    expect([...new Set(missing)]).toEqual([]);
  });

  it("has a caller for every host command, or a stated reason", () => {
    const used = new Set(sent.map((s) => s.name));
    const unused = [...host].filter((c) => !used.has(c) && !(c in hostOnly));
    expect(unused).toEqual([]);
    // The list stays honest: an entry that gained a caller or lost its host case is removed.
    expect(Object.keys(hostOnly).filter((c) => used.has(c) || !host.has(c))).toEqual([]);
  });

  it("types exactly the host's commands, each once (commands.ts: Commands)", () => {
    const map = mapEntries(commandsFile, "Commands");
    expect(map.strays).toEqual([]);
    expect(map.names.length).toBeGreaterThan(100);
    expect(compareLists(hostEntries, map.names.filter((name) => !pending(name)))).toEqual({ missingInMap: [], notOnHost: [], duplicates: [] });
    // The pending ones are typed, each once (the marker hides no other name).
    expect([...pendingOnHost].filter((name) => map.names.filter((typed) => typed === name).length !== 1)).toEqual([]);
  });

  it("types exactly the events the host sends, each once (commands.ts: Events)", () => {
    // Emit("name", …) in MainWindow and send("name", …) in StatePublisher (snapshot, delta, patch).
    const publisher = readFileSync(join(__dirname, "../../EmberDeck/Services/StatePublisher.cs"), "utf8");
    const sent = [...new Set([...hostFile.matchAll(/\bEmit\("([A-Za-z][\w.]*)"/g), ...publisher.matchAll(/\bsend\("([A-Za-z]+)"/g)].map((m) => m[1]))];
    expect(sent).toContain("snapshot");
    expect(sent).toContain("flush");
    const map = mapEntries(commandsFile, "Events");
    expect(map.strays).toEqual([]);
    expect(compareLists(sent, map.names)).toEqual({ missingInMap: [], notOnHost: [], duplicates: [] });
  });

  it("listens to every event the host sends, or says why not", () => {
    // subscribe("name", …) anywhere in the interface; remote/remoteApi.ts subscribes on behalf of its callers, so its
    // event wrappers count only where something calls them (the notification area's remote.open reaches App this way).
    const subscribed = new Set(texts.flatMap(({ src }) => [...src.matchAll(/\bsubscribe\(\s*["'`]([A-Za-z][\w.]*)["'`]/g)].map((m) => m[1])));
    const wrappers: Record<string, string> = { remote: "onRemoteStatus", "remote.open": "onRemoteOpen" };
    const called = (wrapper: string) => texts.some(({ file, src }) => file !== "remote/remoteApi.ts" && new RegExp(`\\b${wrapper}\\(`).test(src));
    const heard = (name: string) => subscribed.has(name) && (!(name in wrappers) || called(wrappers[name]));
    const unheard = mapEntries(commandsFile, "Events").names.filter((name) => !heard(name) && !(name in eventsWithoutListener));
    expect(unheard).toEqual([]);
    expect(Object.keys(eventsWithoutListener).filter(heard)).toEqual([]);
  });

  it("types exactly the device-only events the hub sends (commands.ts: RemoteEvents)", () => {
    // RemoteHub/RemoteSession send them straight to the phones and tablets (SendEvent("name", …)), never through Emit:
    // they need no host Emit, no Events entry and no caller in the panel.
    const remoteDir = join(__dirname, "../../EmberDeck/Services/Remote");
    const remote = ["RemoteHub.cs", "RemoteSession.cs"].map((f) => readFileSync(join(remoteDir, f), "utf8")).join("\n");
    const sent = [...new Set([...remote.matchAll(/\bSendEvent\("([A-Za-z.]+)"/g)].map((m) => m[1]))];
    expect(sent).toContain("profile");
    const map = mapEntries(commandsFile, "RemoteEvents");
    expect(map.strays).toEqual([]);
    expect(compareLists(sent, map.names)).toEqual({ missingInMap: [], notOnHost: [], duplicates: [] });
    const events = mapEntries(commandsFile, "Events").names;
    expect(map.names.filter((name) => events.includes(name))).toEqual([]);
    expect(map.names.filter((name) => hostFile.includes(`Emit("${name}"`))).toEqual([]);
    // Of the host's own events only allowlisted ones reach a device (RemoteHub.ForwardedEvents), never PC-only ones.
    const forwarded = /ForwardedEvents\s*=\s*new\[\]\s*\{([^}]*)\}/.exec(remote)?.[1] ?? "";
    const names = [...forwarded.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !events.includes(name))).toEqual([]);
    expect(names.filter((name) => ["hotkey", "flush", "monitors", "requests", "notifications", "discordText"].includes(name))).toEqual([]);
    // The panel sends the same events to its preview frame (previewHost.ts).
    const preview = readFileSync(join(__dirname, "preview/previewHost.ts"), "utf8");
    expect(map.names.filter((name) => !preview.includes(`event: "${name}"`))).toEqual([]);
  });

  it("notices a missing, an extra and a doubled entry (the comparison itself)", () => {
    expect(compareLists(["init", "profile.save"], ["init"]).missingInMap).toEqual(["profile.save"]);
    expect(compareLists(["init"], ["init", "profile.sav"]).notOnHost).toEqual(["profile.sav"]);
    expect(compareLists(["init", "init"], ["init"]).duplicates).toEqual(["init"]);
    expect(compareLists(["init"], ["init", "init"]).duplicates).toEqual(["init"]);
    const sample = 'export type Commands = {\n  // ---- start ----\n  "init": { args: None; result: true };\n  /** Doc. */\n  "a.b":\n    | { args: None; result: true };\n  "c": {\n    args: None;\n  };\n  d: { args: None; result: true };\n};\n';
    expect(mapEntries(sample, "Commands")).toEqual({ names: ["init", "a.b", "c"], strays: ["  d: { args: None; result: true };"] });
  });

  it("forwards only real host commands from the showcase", () => {
    const shim = readFileSync(join(__dirname, "../showcase/shim.ts"), "utf8");
    const forward = /const forward = new Set\(\[([\s\S]*?)\]\)/.exec(shim)?.[1] ?? "";
    const names = [...forward.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(3);
    expect(names.filter((n) => !host.has(n))).toEqual([]);
  });
});
