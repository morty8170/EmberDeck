// Contract between the interface and the host: every command the interface sends has an entry in the host's command
// table (MainWindow.Commands(), run by BridgeDispatcher), and every host command has a caller (or is listed below with
// its reason). Read from the sources, like the language checks, so a renamed or removed command on one side fails here
// instead of in the running app.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mainWindowSource } from "./test/hostSource";

const ui = join(__dirname);
const hostFile = mainWindowSource();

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

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "locales" || /\.test\.tsx?$/.test(e.name)) return [];
    if (e.isDirectory()) return sources(join(dir, e.name));
    return /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : [];
  });
}
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");

const host = hostCommands();
const namespaces = new Set([...host].filter((c) => c.includes(".")).map((c) => c.split(".")[0]));
const texts = sources(ui).map((file) => ({ file: file.slice(ui.length + 1).replace(/\\/g, "/"), src: strip(readFileSync(file, "utf8")) }));
/** Names passed straight to the bridge (run/call/send wrappers; commands are "namespace.name", only "init" has no dot,
 * and Grid.tsx has its own send() for touch events), and every "namespace.name" literal of a host namespace (commands
 * chosen in a condition, method tables). */
const sent = texts.flatMap(({ file, src }) => [
  ...[...src.matchAll(/\b(?:run|call|send|runQuiet)\s*(?:<[^>()]*>)?\(\s*["'`]([A-Za-z][\w.]*)["'`]/g)]
    .filter((m) => m[1].includes(".") || host.has(m[1])).map((m) => ({ file, name: m[1] })),
  ...[...src.matchAll(/["'`]([a-z][A-Za-z]*\.[A-Za-z]+)["'`]/g)].filter((m) => namespaces.has(m[1].split(".")[0])).map((m) => ({ file, name: m[1] })),
]);

/** Host commands without a caller in the interface, each with its reason. */
const hostOnly: Record<string, string> = {
  "codex.archive": "the host end-to-end tests (src/ui/e2e) archive their test sessions with it",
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
    const missing = sent.filter(({ name }) => !host.has(name)).map(({ file, name }) => `${file}: ${name}`);
    expect([...new Set(missing)]).toEqual([]);
  });

  it("has a caller for every host command, or a stated reason", () => {
    const used = new Set(sent.map((s) => s.name));
    const unused = [...host].filter((c) => !used.has(c) && !(c in hostOnly));
    expect(unused).toEqual([]);
    // The list stays honest: an entry that gained a caller or lost its host case is removed.
    expect(Object.keys(hostOnly).filter((c) => used.has(c) || !host.has(c))).toEqual([]);
  });

  it("forwards only real host commands from the showcase", () => {
    const shim = readFileSync(join(__dirname, "../showcase/shim.ts"), "utf8");
    const forward = /const forward = new Set\(\[([\s\S]*?)\]\)/.exec(shim)?.[1] ?? "";
    const names = [...forward.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(3);
    expect(names.filter((n) => !host.has(n))).toEqual([]);
  });
});
