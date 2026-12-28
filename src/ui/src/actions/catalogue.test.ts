// One catalogue: the interface's table of what a shortcut can do is the host's (Services/Steps/StepTable.cs), row by row.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hotkeyActions, type HotkeyAction } from "../hotkeys";
import { setLanguage, t } from "../i18n";
import { en } from "../locales/en";
import { powerActionIds } from "../power";
import { modes } from "../types";
import { catalogue, entryOf, fromAction, fromDeckAction, groups, readyKeys, searchActions, stepAsks, suggested, usable } from "./catalogue";
import { stepKinds, stepProblem, validKeys } from "./stepCheck";

const root = join(__dirname, "../../../..");
const table = readFileSync(join(root, "src/EmberDeck/Services/Steps/StepTable.cs"), "utf8");
const cases = JSON.parse(readFileSync(join(root, "tests/step-cases.json"), "utf8")) as { valid: { type: string; target: string }[] };
/** `new("media", "next", "sound", StepNeeds.Media, StepAsk.Never, StepValue.None, "Nächster Titel", "Next track"),` */
const row = /^\s*new\("([a-z]+)", (null|"[a-z]+"), "([a-z]+)", ((?:StepNeeds\.\w+(?: \| )?)+), StepAsk\.(\w+), StepValue\.(\w+), "([^"]+)", "([^"]+)"\),$/;
const lower = (word: string) => word[0].toLowerCase() + word.slice(1);
const host = table.split(/\r?\n/).flatMap((line) => {
  const m = row.exec(line);
  return m ? [{ kind: m[1], target: m[2] === "null" ? undefined : m[2].slice(1, -1), group: m[3], needs: m[4].split(" | ").map((n) => lower(n.replace("StepNeeds.", ""))).filter((n) => n !== "none").sort(),
    asks: lower(m[5]), value: lower(m[6]), name: m[7], english: m[8] }] : [];
});

afterEach(() => setLanguage("de"));

describe("the catalogue", () => {
  it("reads every row of the host's table", () => {
    expect(host.length).toBe((table.match(/^\s*new\("/gm) ?? []).length);
    expect(host.length).toBeGreaterThan(80);
  });
  it("has exactly the host's rows, in its order, with the same names", () => {
    // The three Windows tiles of every profile are no choice any more: the same pages stand under "settings".
    const mine = catalogue.map(({ kind, target, group, needs, asks, value, name }) => ({ kind, target, group, needs: [...needs].sort(), asks, value, name, english: en[name] }));
    expect(mine).toEqual(host.filter((r) => r.kind !== "system"));
  });
  it("knows the kinds the check knows, and every group has a name and something in it", () => {
    expect([...new Set(catalogue.map((e) => e.kind))].sort()).toEqual([...stepKinds].sort());
    expect([...new Set(catalogue.map((e) => e.group))].sort()).toEqual(groups.map((g) => g.id).sort());
    expect(new Set(catalogue.map((e) => e.id)).size).toBe(catalogue.length);
    for (const entry of catalogue) {
      expect(entry.icon, entry.id).toBeTruthy();
      expect(entry.words.length, entry.id).toBeGreaterThan(3);
    }
  });
  it("finds the entry of every step", () => {
    for (const step of cases.valid) expect(entryOf(step)?.kind, JSON.stringify(step)).toBe(step.type);
    expect(entryOf({ type: "volume", target: "up" })?.id).toBe("volume:up");
    expect(entryOf({ type: "powerplan", target: "381b4222-f694-41f0-9685-ff5bb260df2e" })?.id).toBe("powerplan");
    expect(entryOf({ type: "teleport", target: "x" })).toBeUndefined();
    expect(entryOf({ type: "media", target: "seek" })).toBeUndefined();
  });
  it("offers ready key combinations the host can press", () => {
    expect(readyKeys.length).toBeGreaterThanOrEqual(15);
    for (const ready of readyKeys) expect(validKeys(ready.keys), ready.keys).toBe(true);
    expect(new Set(readyKeys.map((r) => r.keys)).size).toBe(readyKeys.length);
  });
  it("starts with a few suggestions that exist", () => {
    expect(suggested.length).toBeGreaterThanOrEqual(4);
    expect(suggested.length).toBeLessThanOrEqual(8);
    expect(suggested.filter((id) => !catalogue.some((e) => e.id === id))).toEqual([]);
  });
});

describe("the search", () => {
  const first = (query: string, n = 4) => searchActions(query).slice(0, n).map((e) => e.id);
  it.each([
    ["leiser", "volume:down"], ["mute", "volume:mute"], ["mikro", "mic:default"], ["pause", "media:toggle"], ["nächstes lied", "media:next"], ["licht", "ha"],
    ["wlan", "settings:wifi"], ["bluetooth", "settings:bluetooth"], ["screenshot", "capture:screenshot"], ["bildschirmfoto", "capture:screenshot"], ["clip", "capture:replay"],
    ["sperren", "power:lock"], ["lock", "power:lock"], ["shutdown", "power:shutdown"], ["programm", "app"], ["browser", "url"], ["kopfhörer", "audiodevice"], ["headset", "audiodevice"],
    ["eieruhr", "timer"], ["papierkorb", "tool:recyclebin"], ["prozesse", "tool:taskmgr"], ["textbaustein", "text"], ["kopieren", "hotkey"], ["auflegen", "discord:leave"],
    ["monitor aus", "power:displayoff"], ["dunkler", "brightness"], ["hdr", "hdr"], ["warten", "wait:time"], ["design", "theme"], ["spiel", "game"], ["nicht stören", "dnd:deck"],
  ])("finds „%s“ with everyday words", (query, id) => expect(first(query)).toContain(id));
  it("works in English, with a typo, and with nothing typed", () => {
    setLanguage("en");
    expect(first("louder")).toContain("volume:up");
    expect(first("brightnes")).toContain("brightness");
    expect(first("recycle")).toContain("tool:recyclebin");
    expect(searchActions("")).toHaveLength(catalogue.length);
    expect(searchActions("xyzzyx")).toEqual([]);
  });
  it("leaves out what is not set up, except when nothing is asked", () => {
    expect(usable({ discord: false, home: false, ai: false }).some((e) => ["discord", "home", "ai"].includes(e.group))).toBe(false);
    expect(usable({ discord: true, home: false, ai: false }).some((e) => e.kind === "discord")).toBe(true);
  });
});

describe("when a step asks", () => {
  it.each([
    [{ type: "app", target: "C:\\Tools\\a.exe" }, "never"], [{ type: "app", target: "C:\\Tools\\a.exe", workingDirectory: "c:\\tools\\" }, "never"],
    [{ type: "app", target: "C:\\Tools\\a.exe", arguments: "-x" }, "once"], [{ type: "app", target: "C:\\Tools\\a.exe", workingDirectory: "C:\\Other" }, "once"],
    [{ type: "folder", target: "\\\\server.example\\share" }, "once"], [{ type: "folder", target: "C:\\Texts" }, "never"], [{ type: "script", target: "C:\\a.ps1" }, "once"],
    [{ type: "hotkey", target: "CTRL+T" }, "once"], [{ type: "ha", target: "script.evening", value: "on" }, "once"], [{ type: "ha", target: "light.desk", value: "on" }, "never"],
    [{ type: "power", target: "shutdown" }, "always"], [{ type: "power", target: "lock" }, "never"], [{ type: "media", target: "next", confirm: true }, "always"], [{ type: "teleport", target: "x" }, "always"],
  ] as const)("%o: %s", (step, asks) => expect(stepAsks(step)).toBe(asks));
});

describe("the older vocabularies", () => {
  it("every keyboard shortcut action is a step of the catalogue", () => {
    for (const action of Object.keys(hotkeyActions) as HotkeyAction[]) {
      const step = fromDeckAction(action);
      expect(stepProblem(step), action).toBeNull();
      expect(entryOf(step), action).toBeDefined();
    }
    expect(fromDeckAction("viewGaming")).toEqual({ type: "view", target: "gaming" });
    expect(fromDeckAction("sleepTimer")).toEqual({ type: "sleeptimer", target: "toggle", value: 30 });
  });
  it("every action of a built widget is one, too", () => {
    expect(fromAction({ kind: "ha", entity: "light.desk", confirm: true })).toEqual({ type: "ha", target: "light.desk", value: "toggle", confirm: true });
    expect(fromAction({ kind: "ha", entity: "scene.movie" })).toEqual({ type: "ha", target: "scene.movie", value: "on" });
    expect(fromAction({ kind: "url", url: "https://example.com/" })).toEqual({ type: "url", target: "https://example.com/" });
    expect(fromAction({ kind: "audio", profile: "p1" })).toEqual({ type: "audio", target: "p1" });
    expect(fromAction({ kind: "deck", action: "micMute" })).toEqual({ type: "mic", target: "default", value: "toggle" });
    for (const id of powerActionIds) expect(entryOf(fromAction({ kind: "power", action: id })!)?.id).toBe(`power:${id}`);
    // A shortcut stays a shortcut: it has steps of its own.
    expect(fromAction({ kind: "shortcut", id: "s1" })).toBeUndefined();
  });
  it("has every view", () => expect(catalogue.filter((e) => e.kind === "view").map((e) => e.target).sort()).toEqual([...modes, "next"].sort()));
  it("speaks both languages", () => {
    setLanguage("en");
    expect(t(entryOf({ type: "volume", target: "up" })!.name)).toBe("Louder");
    expect(t(groups[0].name)).toBe("Open");
  });
});
