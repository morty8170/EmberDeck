import "../locales/en-center";
import "../locales/en-development";
// Words of the KI-Center that depend on a moment or a state: when something was, for how long, what an agent does or waits
// for. Pure (words.test.ts).
import { saidAt } from "../clock/clockTime";
import { locale, t, tIn } from "../i18n";
import type { PendingRequest } from "../types";
import { apart } from "./plainText";
import { daysBefore, type GroupId, type Task, type TaskState } from "./tasks";

const day = (at: number, now: number) => new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
/** In the list: the time today and yesterday, then the day of the week, then the date. */
export function shortTime(at: number, now: number, hour12: boolean): string {
  const days = daysBefore(at, now);
  return days < 2 ? saidAt(at, hour12) : days < 7 ? new Date(at).toLocaleDateString(locale(), { weekday: "short" }).replace(".", "") : day(at, now);
}
/** In a sentence: "heute um 09:48". */
export function longTime(at: number, now: number, hour12: boolean): string {
  const days = daysBefore(at, now), time = saidAt(at, hour12);
  return days === 0 ? t("heute um {time}", { time }) : days === 1 ? t("gestern um {time}", { time }) : t("am {day} um {time}", { day: day(at, now), time });
}
export { sinceWords } from "../development/words";

/** What the agent is doing now, the same in the KI-Center, on the Development page and in the agents' cards. Codex names kinds of
 * steps, Claude Code its tools; one nobody knows here is just work. */
export function doingWords(step: string | null | undefined): string {
  switch (step) {
    case "Bash": case "PowerShell": case "BashOutput": case "commandExecution": return t("Führt Befehl aus");
    case "Read": case "NotebookRead": return t("Liest Dateien");
    case "Glob": case "Grep": case "LS": return t("Sucht im Projekt");
    case "Edit": case "MultiEdit": case "Write": case "NotebookEdit": case "fileChange": return t("Bearbeitet Dateien");
    case "WebFetch": case "WebSearch": case "webSearch": return t("Sucht im Internet");
    case "TodoWrite": case "TaskCreate": case "TaskUpdate": case "EnterPlanMode": case "ExitPlanMode": return t("Plant die nächsten Schritte");
    case "Task": case "Agent": return t("Lässt Helfer arbeiten");
    case "AskUserQuestion": return t("Hat eine Frage");
    case "reasoning": return t("Denkt nach");
    case "agentMessage": return t("Antwortet");
    case "userMessage": return t("Aufgabe übernommen");
    default: return step === "mcpToolCall" || step?.startsWith("mcp__") ? t("Verwendet Werkzeug") : t("Arbeitet");
  }
}

export function groupWords(id: GroupId): string {
  switch (id) {
    case "asks": return t("Wartet auf dich");
    // Elsewhere the same words are about music.
    case "works": return tIn("agents", "Läuft gerade");
    case "today": return t("Heute");
    case "yesterday": return t("Gestern");
    case "week": return t("Diese Woche");
    case "older": return t("Älter");
  }
}
/** How a conversation stands, for its symbol. */
export function stateWords(state: TaskState): string {
  switch (state) {
    case "asks": return t("Wartet auf dich");
    case "works": return t("Arbeitet");
    case "done": return t("Fertig");
    case "stopped": return t("Abgebrochen");
    case "failed": return t("Fehlgeschlagen");
    case "open": return tIn("agents", "Gespräch");
  }
}
/** The line below a title in the list. */
export function taskLine({ state, kind }: Pick<Task, "state" | "kind">, folder: string, agent: string): string {
  const elsewhere = kind === "watched" || kind === "terminal";
  if (state === "asks") return elsewhere ? t("Wartet im Terminal auf dich") : t("Wartet auf deine Antwort");
  if (state === "works") return folder ? t("Arbeitet in {folder}", { folder: apart(folder) }) : t("Arbeitet");
  return [apart(folder), elsewhere ? t("{agent} im Terminal", { agent }) : agent].filter(Boolean).join(", ");
}

/* ---------------- a request ---------------- */
export type AskKind = "command" | "files" | "web" | "question" | "tool";
/** What an agent asks for. The whole request with its safeguards is the approval dialog's (AgentDialogs.tsx); here it is
 * only named. */
export function askKind({ payload, method }: Pick<PendingRequest, "payload" | "method">): AskKind {
  const tool = typeof payload.tool_name === "string" ? payload.tool_name : "";
  if (tool === "AskUserQuestion" || (Array.isArray(payload.questions) && payload.questions.length)) return "question";
  if (tool === "Bash" || tool === "PowerShell" || method.includes("commandExecution")) return "command";
  if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(tool) || method.includes("fileChange")) return "files";
  return tool === "WebFetch" || tool === "WebSearch" ? "web" : "tool";
}
export function askTitle(agent: string, kind: AskKind): string {
  switch (kind) {
    case "command": return t("{agent} möchte einen Befehl ausführen", { agent });
    case "files": return t("{agent} möchte Dateien ändern", { agent });
    case "web": return t("{agent} möchte ins Internet", { agent });
    case "question": return t("{agent} hat eine Frage an dich", { agent });
    case "tool": return t("{agent} braucht deine Erlaubnis", { agent });
  }
}
