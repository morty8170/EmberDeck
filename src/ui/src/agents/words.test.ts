// The KI-Center's words that depend on a moment or a state (words.ts). Times are built in local time, as they are shown.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { askKind, askTitle, doingWords, groupWords, longTime, shortTime, sinceWords, stateWords, taskLine } from "./words";

const now = new Date(2026, 11, 31, 14, 30).getTime();
const at = (day: number, hours: number, minutes: number, month = 11, year = 2026) => new Date(year, month, day, hours, minutes).getTime();
afterEach(() => setLanguage("de"));

describe("when something was", () => {
  it("is as short in the list as its age allows", () => {
    expect([shortTime(at(31, 9, 5), now, false), shortTime(at(31, 14, 5), now, true)]).toEqual(["09:05", "2:05 PM"]);
    // By the calendar, not by 24 hours.
    expect(shortTime(at(30, 23, 59), now, false)).toBe("23:59");
    expect(shortTime(at(28, 12, 0), now, false)).toBe("Mo");
    expect(shortTime(at(12, 12, 0), now, false)).toBe("12. Dez.");
    expect(shortTime(at(12, 12, 0, 11, 2025), now, false)).toContain("2025");
  });
  it("names the day in a sentence", () => {
    expect(longTime(at(31, 9, 48), now, false)).toBe("heute um 09:48");
    expect(longTime(at(30, 9, 48), now, false)).toBe("gestern um 09:48");
    expect(longTime(at(12, 9, 48), now, true)).toBe("am 12. Dez. um 9:48 AM");
    setLanguage("en");
    expect([longTime(at(31, 9, 48), now, false), longTime(at(31, 9, 48), now, true)]).toEqual(["today at 09:48", "today at 9:48 AM"]);
  });
  it("says how long something runs from the first minute on, never something about the future", () => {
    expect(sinceWords(now - 59_000, now)).toBe("");
    expect(sinceWords(now + 60_000, now)).toBe("");
    expect(sinceWords(Number.NaN, now)).toBe("");
    expect(sinceWords(now - 60_000, now)).toBe("seit einer Minute");
    expect(sinceWords(now - 4 * 60_000, now)).toBe("seit 4 Minuten");
    expect(sinceWords(now - 125 * 60_000, now)).toBe("seit 2 Std. 5 Min.");
  });
});

describe("what an agent does", () => {
  it("has the same words for both agents", () => {
    for (const step of ["Bash", "commandExecution"]) expect(doingWords(step)).toBe("Führt Befehl aus");
    for (const step of ["Edit", "Write", "fileChange"]) expect(doingWords(step)).toBe("Bearbeitet Dateien");
    expect([doingWords("Read"), doingWords("Grep"), doingWords("Glob")]).toEqual(["Liest Dateien", "Sucht im Projekt", "Sucht im Projekt"]);
    expect(doingWords("TodoWrite")).toBe("Plant die nächsten Schritte");
  });
  it("never shows a name nobody knows", () => {
    expect(doingWords("mcp__server__do_it")).toBe("Verwendet Werkzeug");
    for (const step of [undefined, null, "", "somethingNew", "\u202Efile"]) expect(doingWords(step)).toBe("Arbeitet");
  });
});

describe("a line of the list", () => {
  it("says where a task works, waits or was", () => {
    expect(taskLine({ state: "works", kind: "own" }, "Wetterstation", "Codex")).toBe("Arbeitet in Wetterstation");
    expect(taskLine({ state: "works", kind: "own" }, "", "Codex")).toBe("Arbeitet");
    expect(taskLine({ state: "asks", kind: "own" }, "Wetterstation", "Codex")).toBe("Wartet auf deine Antwort");
    // Nothing here could answer it.
    expect(taskLine({ state: "asks", kind: "watched" }, "Wetterstation", "Claude")).toBe("Wartet im Terminal auf dich");
    expect(taskLine({ state: "done", kind: "own" }, "Rezeptbuch", "Claude")).toBe("Rezeptbuch, Claude");
    expect(taskLine({ state: "done", kind: "watched" }, "Rezeptbuch", "Claude")).toBe("Rezeptbuch, Claude im Terminal");
    expect(taskLine({ state: "done", kind: "own" }, "", "Codex")).toBe("Codex");
  });
  it("keeps a folder written from right to left in a run of its own", () => {
    expect(taskLine({ state: "works", kind: "own" }, "\u05D0\u05D1", "Codex")).toBe("Arbeitet in \u2068\u05D0\u05D1\u2069");
  });
  it("has a word for every group and every state", () => {
    const words = [...(["asks", "works", "today", "yesterday", "week", "older"] as const).map(groupWords), ...(["asks", "works", "done", "stopped", "failed", "open"] as const).map(stateWords)];
    expect(words.filter((word) => !word)).toEqual([]);
  });
});

describe("what a request is about", () => {
  const kind = (payload: Record<string, unknown>, method = "PermissionRequest") => askKind({ payload, method });
  it("is told from Claude's tools and Codex's methods", () => {
    expect(kind({ tool_name: "Bash" })).toBe("command");
    expect(kind({}, "item/commandExecution/requestApproval")).toBe("command");
    expect(kind({ tool_name: "Write" })).toBe("files");
    expect(kind({}, "item/fileChange/requestApproval")).toBe("files");
    expect(kind({ tool_name: "WebFetch" })).toBe("web");
    expect(kind({ tool_name: "AskUserQuestion" })).toBe("question");
    expect(kind({ questions: [{}] }, "item/tool/requestUserInput")).toBe("question");
  });
  it("is only a permission when nothing is known: never a harmless word for something else", () => {
    for (const payload of [{}, { tool_name: "NewTool" }, { tool_name: 5 }, { questions: [] }]) expect(kind(payload)).toBe("tool");
    expect(askTitle("Codex", "tool")).toBe("Codex braucht deine Erlaubnis");
  });
});
