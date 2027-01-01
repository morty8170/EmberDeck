// The KI-Center's one list for both agents, as values: which conversations there are, how each one stands, in which group
// it is shown, and the search over title and folder. Pure (tasks.test.ts); Rail.tsx draws it.
import { cleanLine } from "./plainText";
import type { AgentSession, PendingRequest, Snapshot } from "../types";

export type Agent = "codex" | "claude";
export const agents: readonly Agent[] = ["codex", "claude"];
/** The name in the KI-Center, where there is little room ("Claude"), and the one the host's requests carry. */
export const agentName: Record<Agent, string> = { codex: "Codex", claude: "Claude" };
const inRequests: Record<Agent, string> = { codex: "Codex", claude: "Claude Code" };

/** A conversation as the host sends it. `turnStartedAt`: since when the running turn runs (only while it runs); `effort`:
 * the thoroughness its last task was started with; `background`: it works on the word of its last answer alone, that an agent of it is
 * busy in the background. */
export type TaskSession = AgentSession & { turnStartedAt?: string; effort?: string | null; background?: boolean };

/** asks: waits for the person · works · done · stopped: the person ended it · failed · open: nobody says how it ended. */
export type TaskState = "asks" | "works" | "done" | "stopped" | "failed" | "open";
/** own: EmberDeck started it here · terminal: EmberDeck started it in Claude's own window · saved: a conversation of another
 * Codex program · watched: a Claude session in a terminal or an editor. Only `own` ones go on here as they are. */
export type TaskKind = "own" | "terminal" | "saved" | "watched";
export interface Task {
  /** "codex:<id>": the same id can never mean two agents. */
  key: string;
  agent: Agent;
  id: string;
  title: string;
  cwd: string;
  state: TaskState;
  kind: TaskKind;
  /** When something last happened in it (ms); null: the host does not say. */
  at: number | null;
  session: TaskSession;
  /** The request it waits with. */
  request?: PendingRequest;
}

export const taskKey = (agent: Agent, id: string) => `${agent}:${id}`;
export const isWorking = (status: string | undefined) => status === "starting" || status === "running" || status === "inProgress" || status === "waiting";
const time = (text: string | null | undefined) => { const at = text ? Date.parse(text) : NaN; return Number.isFinite(at) ? at : null; };
/** The open request of a conversation; one whose outcome is unclear asks nothing any more. */
export const requestOf = (requests: readonly PendingRequest[], agent: Agent, id: string) =>
  requests.find((request) => !request.stale && request.sessionId === id && request.agent === inRequests[agent]);

const states = new Map<string, TaskState>(Object.entries({
  starting: "works", running: "works", inProgress: "works", waiting: "asks", completed: "done", interrupted: "stopped",
  error: "failed", failed: "failed", disconnected: "failed",
}));
export function taskOf(agent: Agent, session: TaskSession, requests: readonly PendingRequest[] = []): Task {
  const request = requestOf(requests, agent, session.id);
  return {
    key: taskKey(agent, session.id), agent, id: session.id, title: cleanLine(session.title), cwd: session.cwd ?? "", session,
    state: request ? "asks" : states.get(session.status) ?? "open",
    kind: agent === "codex" ? (session.owned ? "own" : "saved") : !session.owned ? "watched" : session.headless ? "own" : "terminal",
    at: time(session.updatedAt) ?? time(session.startedAt),
    ...(request ? { request } : {}),
  };
}

/** Every conversation, the latest first. */
export function tasksOf(snapshot: Pick<Snapshot, Agent>, requests: readonly PendingRequest[] = []): Task[] {
  return agents.flatMap((agent) => snapshot[agent].sessions.map((session) => taskOf(agent, session, requests)))
    .sort((a, b) => (b.at ?? -Infinity) - (a.at ?? -Infinity) || a.key.localeCompare(b.key));
}

/** Requests of conversations the list does not have (a terminal session EmberDeck has not seen yet): they still wait. */
export const looseRequests = (tasks: readonly Task[], requests: readonly PendingRequest[]) =>
  requests.filter((request) => !request.stale && !tasks.some((task) => task.request?.key === request.key || (task.id === request.sessionId && inRequests[task.agent] === request.agent)));

export type GroupId = "asks" | "works" | "today" | "yesterday" | "week" | "older";
const order: readonly GroupId[] = ["asks", "works", "today", "yesterday", "week", "older"];
/** Midnights between two moments, by the calendar of this PC (a day with a clock change has 23 or 25 hours). */
export function daysBefore(at: number, now: number): number {
  const midnight = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  return Math.max(0, Math.round((midnight(now) - midnight(at)) / 86_400_000));
}
export function groupOf(task: Pick<Task, "state" | "at">, now: number): GroupId {
  if (task.state === "asks" || task.state === "works") return task.state;
  if (task.at === null) return "older";
  const days = daysBefore(task.at, now);
  return days === 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? "week" : "older";
}
/** The groups that have something in them, in their order; inside a group the order of `tasks` stays. */
export function groupTasks<T extends Pick<Task, "state" | "at">>(tasks: readonly T[], now: number): { id: GroupId; tasks: T[] }[] {
  const groups = new Map<GroupId, T[]>();
  for (const task of tasks) { const id = groupOf(task, now); const group = groups.get(id); if (group) group.push(task); else groups.set(id, [task]); }
  return order.flatMap((id) => { const group = groups.get(id); return group ? [{ id, tasks: group }] : []; });
}

/* ---------------- folders ---------------- */
const parts = (path: string) => path.split(/[\\/]+/).filter(Boolean);
/** The last part of a path ("Wetterstation"); a drive as it is ("D:\"). */
export const folderName = (path: string) => { const all = parts(path); return all.length > 1 ? all.at(-1)! : all.length ? path.trim() : ""; };
const samePlace = (path: string) => parts(path).join("\\").toLowerCase();
export const sameFolder = (a: string, b: string) => samePlace(a) === samePlace(b);
/** The folders worked in, the latest first and each once; `first`: chosen before, in front of them. */
export function recentFolders(tasks: readonly Pick<Task, "cwd">[], first: readonly string[] = []): string[] {
  const seen = new Set<string>(), found: string[] = [];
  for (const path of [...first, ...tasks.map((task) => task.cwd)]) {
    const place = samePlace(path);
    if (!place || seen.has(place)) continue;
    seen.add(place);
    found.push(path.trim());
  }
  return found;
}
/** Names for folders that stand beside each other: two of the same name get the folder above them as well. */
export function folderLabels(paths: readonly string[]): string[] {
  const names = paths.map(folderName);
  return names.map((name, i) => names.some((other, j) => j !== i && other.toLowerCase() === name.toLowerCase()) ? parts(paths[i]).slice(-2).join("\\") : name);
}

/* ---------------- search ---------------- */
/** Lower case without accents, and for every character of it where it stands in the text. */
function folded(text: string): { text: string; at: number[] } {
  let out = "";
  const at: number[] = [];
  let i = 0;
  for (const c of text) {
    const plain = c.toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (let k = 0; k < plain.length; k++) at.push(i);
    out += plain;
    i += c.length;
  }
  return { text: out, at };
}
const words = (query: string) => folded(query).text.split(/\s+/).filter(Boolean);
/** Conversations whose title or folder has every word of the query. */
export function searchTasks<T extends Pick<Task, "title" | "cwd">>(tasks: readonly T[], query: string): T[] {
  const wanted = words(query);
  if (!wanted.length) return [...tasks];
  return tasks.filter((task) => { const text = `${folded(task.title).text}\n${folded(folderName(task.cwd)).text}`; return wanted.every((word) => text.includes(word)); });
}
/** The text in pieces, the found ones marked. */
export function marked(text: string, query: string): { text: string; hit: boolean }[] {
  const wanted = words(query);
  if (!wanted.length || !text) return [{ text, hit: false }];
  const plain = folded(text), hits = new Uint8Array(text.length);
  for (const word of wanted) for (let i = plain.text.indexOf(word); i >= 0; i = plain.text.indexOf(word, i + word.length)) {
    const end = plain.at[i + word.length] ?? text.length;
    hits.fill(1, plain.at[i], end);
  }
  const pieces: { text: string; hit: boolean }[] = [];
  for (let from = 0, i = 1; i <= text.length; i++) if (i === text.length || hits[i] !== hits[from]) { pieces.push({ text: text.slice(from, i), hit: hits[from] === 1 }); from = i; }
  return pieces;
}
