// The KI-Center's list as values: how a conversation stands, its group by the calendar, the search and the folders.
// Conversations and folders are invented.
import { describe, expect, it } from "vitest";
import { cleanLine } from "./plainText";
import { daysBefore, folderLabels, folderName, groupTasks, looseRequests, marked, recentFolders, sameFolder, searchTasks, taskOf, tasksOf, type TaskSession } from "./tasks";
import type { PendingRequest } from "../types";

const now = new Date(2026, 11, 31, 14, 6).getTime();
const at = (day: number, hour = 12, month = 11) => new Date(2026, month, day, hour).toISOString();
const session = (more: Partial<TaskSession> = {}): TaskSession => ({ id: "s1", title: "Regenmenge anzeigen", cwd: "C:\\Projekte\\Wetterstation", status: "completed", owned: true, updatedAt: at(31, 9), ...more });
const request = (more: Partial<PendingRequest> = {}): PendingRequest => ({ key: "r1", agent: "Codex", connectionId: "c", sessionId: "s1", project: "C:\\Projekte\\Wetterstation", method: "item/commandExecution/requestApproval", payload: {}, choices: ["accept", "decline"], createdAt: at(31), stale: false, ...more });

describe("a conversation", () => {
  it("stands as its status says", () => {
    const state = (status: string) => taskOf("codex", session({ status })).state;
    expect(["starting", "running", "inProgress", "waiting", "completed", "interrupted", "error", "failed", "disconnected", "saved", "idle", "ended", "something new"].map(state))
      .toEqual(["works", "works", "works", "asks", "done", "stopped", "failed", "failed", "failed", "open", "open", "open", "open"]);
  });

  it("waits while a request of its agent is open, never with a request of the other agent or an unclear one", () => {
    expect(taskOf("codex", session({ status: "running" }), [request()])).toMatchObject({ state: "asks", request: { key: "r1" } });
    expect(taskOf("claude", session({ status: "running" }), [request()]).state).toBe("works");
    expect(taskOf("claude", session({ status: "running" }), [request({ agent: "Claude Code" })]).state).toBe("asks");
    const unclear = taskOf("codex", session({ status: "running" }), [request({ stale: true })]);
    expect(unclear.state).toBe("works");
    expect(unclear.request).toBeUndefined();
  });

  it("is one that goes on here only when EmberDeck runs it itself", () => {
    expect(taskOf("codex", session()).kind).toBe("own");
    expect(taskOf("codex", session({ owned: false, status: "saved" })).kind).toBe("saved");
    expect(taskOf("claude", session({ headless: true })).kind).toBe("own");
    expect(taskOf("claude", session({ headless: false })).kind).toBe("terminal");
    expect(taskOf("claude", session({ owned: false })).kind).toBe("watched");
  });

  it("has a title in one line, without characters that hide or turn the text", () => {
    expect(cleanLine("  Zeig\n\n die\tMenge ")).toBe("Zeig die Menge");
    expect(cleanLine("safe\u202Egnp.exe\u200B")).toBe("safegnp.exe");
    expect(cleanLine(undefined)).toBe("");
    expect(cleanLine("a".repeat(5000))).toHaveLength(301);
  });
});

describe("the list", () => {
  const codex = { status: "Verbunden", sessions: [session({ id: "a", updatedAt: at(30, 17) }), session({ id: "b", updatedAt: at(31, 9) })] };
  const claude = { status: "", sessions: [session({ id: "a", owned: false, updatedAt: at(31, 11) }), session({ id: "c", updatedAt: undefined, startedAt: at(28), headless: true }), session({ id: "d", updatedAt: undefined })] };

  it("holds both agents, the latest first, those without a time last", () => {
    expect(tasksOf({ codex, claude }).map((task) => task.key)).toEqual(["claude:a", "codex:b", "codex:a", "claude:c", "claude:d"]);
  });

  it("puts what waits and what runs on top, the rest by day", () => {
    const more = { ...codex, sessions: [...codex.sessions, session({ id: "w", status: "running", updatedAt: at(1) }), session({ id: "q", status: "running", updatedAt: at(2) })] };
    const groups = groupTasks(tasksOf({ codex: more, claude }, [request({ sessionId: "q" })]), now);
    expect(groups.map((group) => [group.id, group.tasks.map((task) => task.key)])).toEqual([
      ["asks", ["codex:q"]], ["works", ["codex:w"]], ["today", ["claude:a", "codex:b"]], ["yesterday", ["codex:a"]], ["week", ["claude:c"]], ["older", ["claude:d"]],
    ]);
  });

  it("counts days by the calendar, not by 24 hours, also over a clock change", () => {
    const local = (month: number, day: number, hour: number) => new Date(2026, month, day, hour).getTime();
    expect(daysBefore(local(11, 30, 23), local(11, 31, 0))).toBe(1);
    expect(daysBefore(local(11, 31, 0), local(11, 31, 23))).toBe(0);
    // The nights the clocks change in most of Europe.
    expect(daysBefore(local(2, 28, 12), local(2, 30, 1))).toBe(2);
    expect(daysBefore(local(9, 24, 12), local(9, 26, 1))).toBe(2);
    // A clock that was set back: never "tomorrow".
    expect(daysBefore(local(11, 31, 12), local(11, 30, 12))).toBe(0);
  });

  it("keeps requests whose conversation it does not have", () => {
    const tasks = tasksOf({ codex, claude }, [request({ sessionId: "a" })]);
    const loose = looseRequests(tasks, [request({ sessionId: "a" }), request({ key: "r2", sessionId: "unknown", agent: "Claude Code" }), request({ key: "r3", sessionId: "gone", stale: true })]);
    expect(loose.map((r) => r.key)).toEqual(["r2"]);
  });
});

describe("the search", () => {
  const tasks = [["Doppelte Fotos finden", "C:\\Projekte\\Fotoarchiv"], ["Vorschaubilder kleiner machen", "D:\\Fotoarchiv\\"], ["Übersicht färben", "C:\\Projekte\\Wetterstation"]].map(([title, cwd]) => ({ title, cwd }));
  const titles = (query: string) => searchTasks(tasks, query).map((task) => task.title);

  it("finds every word in the title or the folder, whatever its case and accents", () => {
    expect(titles("FOTO")).toEqual(["Doppelte Fotos finden", "Vorschaubilder kleiner machen"]);
    expect(titles("foto finden")).toEqual(["Doppelte Fotos finden"]);
    expect(titles("ubersicht farb")).toEqual(["Übersicht färben"]);
    expect(titles("wetterstation")).toEqual(["Übersicht färben"]);
    expect(titles("   ")).toHaveLength(3);
    expect(titles("nichts")).toEqual([]);
  });

  it("does not find a folder further up: every project lies in one", () => {
    expect(titles("projekte")).toEqual([]);
  });

  it("marks what it found, in the text as it is written", () => {
    const pieces = (text: string, query: string) => marked(text, query).map((piece) => piece.hit ? `[${piece.text}]` : piece.text).join("");
    expect(pieces("Doppelte Fotos finden", "foto")).toBe("Doppelte [Foto]s finden");
    expect(pieces("Große Übersicht", "ss uber")).toBe("Gro[ß]e [Über]sicht");
    expect(pieces("Fotofoto", "foto")).toBe("[Fotofoto]");
    expect(pieces("Titel", "")).toBe("Titel");
    expect(marked("", "x")).toEqual([{ text: "", hit: false }]);
    // Characters of two code units keep their place.
    expect(pieces("🌧️ Regen", "regen")).toBe("🌧️ [Regen]");
  });
});

describe("folders", () => {
  it("are named by their last part, a drive as it is", () => {
    expect(["C:\\Projekte\\Wetterstation", "C:/Projekte/Rezeptbuch/", "D:\\", ""].map(folderName)).toEqual(["Wetterstation", "Rezeptbuch", "D:\\", ""]);
  });
  it("are each offered once, the one chosen before in front", () => {
    const tasks = ["C:\\a\\One", "c:\\A\\one\\", "C:\\a\\Two", "", "C:/a/Three"].map((cwd) => ({ cwd }));
    expect(recentFolders(tasks)).toEqual(["C:\\a\\One", "C:\\a\\Two", "C:/a/Three"]);
    expect(recentFolders(tasks, ["C:\\a\\Two"])).toEqual(["C:\\a\\Two", "C:\\a\\One", "C:/a/Three"]);
    expect(sameFolder("C:/a/one/", "c:\\A\\One")).toBe(true);
  });
  it("of the same name are told apart by the folder above", () => {
    expect(folderLabels(["C:\\shop\\app", "C:\\blog\\App", "C:\\site"])).toEqual(["shop\\app", "blog\\App", "site"]);
  });
});
