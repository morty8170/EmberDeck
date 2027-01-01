import "../locales/en-development";
// What the PC knows about the present of its agents: every conversation and request of the KI-Center, how each agent stands by them, and
// what can be said about a session in a terminal, which tells little. A phone or tablet never gets any of this (now.ts,
// nowOnDevice), so it stands in a file of its own. Pure (now.test.ts).
import { looseRequests, tasksOf, type Task } from "../agents/tasks";
import type { AgentName } from "../agentStatus";
import { t } from "../i18n";
import type { AgentState, PendingRequest, Snapshot } from "../types";
import type { Turn } from "./hour";
import { asks, lastTurn, resting, works, type Now } from "./now";

const time = (text: string | null | undefined) => { const at = text ? Date.parse(text) : NaN; return Number.isFinite(at) ? at : null; };
/** Every conversation of the KI-Center, and the requests of those it does not know yet: whatever waits has a place on the page. (Such
 * a task has no id: there is no conversation to open.) */
export function tasksNow(snapshot: Pick<Snapshot, AgentName>, requests: readonly PendingRequest[]): Task[] {
  const tasks = tasksOf(snapshot, requests);
  return [...looseRequests(tasks, requests).map((request): Task => ({ key: `request:${request.key}`, agent: request.agent === "Codex" ? "codex" : "claude", id: "", title: "", cwd: request.project ?? "", state: "asks", kind: "own", at: time(request.createdAt),
    session: { id: "", title: "", cwd: request.project ?? "", status: "waiting", owned: true }, request })), ...tasks];
}

/** After this long without news a session elsewhere is said to be quiet, and after this long it counts as over. While agents of it work
 * in the background it has nothing to tell until one reports back: then only the host gives it up (ClaudeTelemetry.AgentsLimit). */
const QUIET = 10 * 60_000, OVER = 60 * 60_000;
const isOver = ({ session }: Pick<Task, "session">, heard: number, now: number) => !(session.background && session.status === "running") && now - heard > OVER;
const elsewhere = ({ kind }: Pick<Task, "kind">) => kind === "watched" || kind === "terminal";
const heardOf = (task: Task, now: number) => (elsewhere(task) && task.at !== null && now - task.at > QUIET ? task.at : null);
/** The turns with what the PC knows about sessions in a terminal: a turn without news fades from there on and ends after an hour,
 * and one that waits there only seems to. */
export function heardTurns(turns: readonly Turn[], tasks: readonly Task[], now: number): Turn[] {
  return turns.map((turn) => {
    const task = turn.to === null ? tasks.find((one) => one.agent === turn.agent && one.id === turn.session) : undefined, heard = task ? heardOf(task, now) : null;
    if (!task || !elsewhere(task)) return turn;
    if (heard !== null && isOver(task, heard, now)) return { ...turn, to: Math.max(turn.from, heard) };
    return { ...turn, ...(heard !== null ? { heard: Math.max(turn.from, heard) } : {}), ...(task.request ? {} : { soft: true }) };
  });
}

/** How an agent stands, by its tasks, its requests and the hour's times. */
export function nowOf(agent: AgentName, state: AgentState, tasks: readonly Task[], turns: readonly Turn[], now: number): Now {
  const mine = turns.filter((turn) => turn.agent === agent), turnOf = (task: Task) => mine.filter((turn) => turn.session === task.id).at(-1);
  // A watched session that was stopped at its prompt tells no end: the list has it running, the hour knows better.
  // One in a terminal that is gone tells nothing at all any more.
  const stopped = (task: Task) => { const turn = turnOf(task), heard = heardOf(task, now); if (heard !== null && isOver(task, heard, now) && !task.request) return true; return !!turn?.end && turn.to !== null && turn.to >= (task.at ?? Infinity) - 1000; };
  const begun = (task: Task) => time(task.session.turnStartedAt) ?? turnOf(task)?.from ?? time(task.session.startedAt) ?? 0;
  const active = tasks.filter((task) => task.agent === agent && (!!task.request || ((task.state === "asks" || task.state === "works") && !stopped(task))))
    // Who can be answered here comes first, then who waits, then the one begun last: whoever wrote something just now changes nothing.
    .sort((a, b) => Number(!!b.request) - Number(!!a.request) || Number(b.state === "asks") - Number(a.state === "asks") || begun(b) - begun(a) || a.key.localeCompare(b.key));
  const [task] = active, rest = resting(agent, state);
  if (!task) {
    const turn = lastTurn(mine), of = turn && tasks.find((one) => one.agent === agent && one.id === turn.session);
    const listed = tasks.find((one) => one.agent === agent && one.kind !== "saved" && one.at !== null && ["done", "stopped", "failed"].includes(one.state));
    const last: Now["last"] = turn ? { at: turn.to!, end: turn.end!, title: of?.title ?? "" } : listed ? { at: listed.at!, end: listed.state as "done" | "stopped" | "failed", title: listed.title } : null;
    return { ...rest, last };
  }
  const turn = turnOf(task), open = turn && turn.to === null ? turn : null;
  const since = task.state === "asks" ? open?.held.find((wait) => wait.to === null)?.from ?? time(task.request?.createdAt) : time(task.session.turnStartedAt) ?? open?.from ?? null;
  const soft = task.state === "asks" && !task.request && elsewhere(task);
  return { ...rest, ...(task.state === "asks" ? { ...asks, word: soft ? t("Wartet wohl auf dich") : t("Wartet auf dich") } : { ...works, word: t("Arbeitet") }), since, more: active.length - 1, heard: heardOf(task, now), soft, task };
}
