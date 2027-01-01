// The last hour of the Development page as values: the agents' turns, where they stand in their row, the marks of the axis and
// the builds. The host tells stretches of time per task ("agents.activity"): working or waiting, and how a turn ended. On the PC
// each carries its session; a phone or tablet gets none, there a stretch goes on where another of the same agent stopped without
// an end (the host closes and opens at the same moment). All times are the PC's (hostClock.ts). Pure (hour.test.ts).
import type { AgentName } from "../agentStatus";
import type { AgentSpan } from "../types";

export const HOUR = 3_600_000;
const MINUTE = 60_000;

/** One turn of a task: from its beginning to its end (`to` null: it goes on), and when it waited for the person. */
export interface Turn { agent: AgentName; session?: string; from: number; to: number | null; end?: AgentSpan["end"]; held: { from: number; to: number | null }[];
  /** It goes on in a terminal and nothing was heard of it since then: nobody knows whether it still works (tasksNow.ts, heardTurns). */
  heard?: number;
  /** It seems to wait, as far as a terminal tells: nothing here can answer it. */
  soft?: boolean }

/** A stretch that follows at once belongs to the same turn (the host drops what is shorter than a second). */
const SAME = 1_000;
export function turnsOf(spans: readonly AgentSpan[] | undefined, now: number): Turn[] {
  const turns: Turn[] = [];
  for (const { agent, session, state, ...span } of spans ?? []) {
    const from = Date.parse(span.from), end = span.to === null ? null : Date.parse(span.to), to = Number.isNaN(end) ? now : end;
    if (Number.isNaN(from)) continue;
    let turn = turns.find((one) => one.agent === agent && one.session === session && !one.end && one.to !== null && Math.abs(from - one.to) <= SAME);
    if (turn) turn.to = to; else turns.push(turn = { agent, ...(session ? { session } : {}), from, to, held: [] });
    if (span.end) turn.end = span.end;
    if (state === "waiting") turn.held.push({ from, to });
  }
  return turns.filter(({ to }) => (to ?? now) > now - HOUR);
}

/** How long a turn has taken, waiting included. */
export const minutesOf = ({ from, to }: Pick<Turn, "from" | "to">, now: number) => Math.max(1, Math.round(((to ?? now) - from) / MINUTE));

/** Minutes of the hour in which at least one task was worked on. */
export function workedMinutes(turns: readonly Turn[], now: number): number {
  const begin = now - HOUR, pieces: [number, number][] = [];
  for (const { from, to, held, heard } of turns) {
    // (What nobody heard of is not counted.)
    const end = to ?? heard ?? now;
    let at = from;
    for (const wait of held) { pieces.push([at, Math.min(end, wait.from)]); at = wait.to ?? end; }
    pieces.push([at, end]);
  }
  let sum = 0, until = begin;
  for (const [from, to] of pieces.sort((a, b) => a[0] - b[0])) {
    sum += Math.max(0, to - Math.max(from, until));
    until = Math.max(until, to);
  }
  return Math.round(sum / MINUTE);
}

/** What stands in an agent's row: a turn, or several for which there is no line of their own. `alone`: nothing beside it. */
export interface Block { row: number; alone: boolean; turns: Turn[]; from: number; to: number | null }
export function placeTurns(turns: readonly Turn[], rows: number): Block[] {
  const blocks: Block[] = [], last: Block[] = [], ends = (block: Block | undefined) => (block ? block.to ?? Infinity : -Infinity);
  for (const turn of [...turns].sort((a, b) => a.from - b.from)) {
    const free = Array.from({ length: rows }, (_, row) => row).find((row) => ends(last[row]) <= turn.from);
    if (free !== undefined) { blocks.push(last[free] = { row: free, alone: true, turns: [turn], from: turn.from, to: turn.to }); continue; }
    const block = last[rows - 1];
    block.turns.push(turn);
    block.to = block.to === null || turn.to === null ? null : Math.max(block.to, turn.to);
  }
  for (const block of blocks) block.alone = !blocks.some((other) => other.row !== block.row && other.from < ends(block) && ends(other) > block.from);
  return blocks;
}

/** The quarters (or other steps) of the hour that ends now; `clear`: none in the last minutes, where "Jetzt" stands. */
export function ticksOf(now: number, { every = 15, clear = 1 }: { every?: number; clear?: number } = {}): number[] {
  const step = every * MINUTE, ticks: number[] = [];
  // (Every time zone is a whole number of quarters away.)
  for (let at = Math.ceil((now - HOUR) / step) * step; at <= now - clear * MINUTE; at += step) ticks.push(at);
  return ticks;
}
const share = (at: number, now: number) => Math.round(Math.max(0, Math.min(100, ((at - now + HOUR) / HOUR) * 100)) * 100) / 100;
/** Where a stretch stands, in percent of the hour. */
export const marksOf = (from: number, to: number | null, now: number) => ({ left: share(from, now), right: share(to ?? now, now) });

/* ---------------- builds and commits ---------------- */
export type RunState = "ok" | "bad" | "runs" | "other";
export interface RunLike { at?: number; status?: string; conclusion?: string | null }
export const runState = ({ status, conclusion }: RunLike): RunState => (status && status !== "completed" ? "runs" : conclusion === "success" ? "ok" : conclusion === "failure" || conclusion === "timed_out" || conclusion === "startup_failure" ? "bad" : "other");
const worst: readonly RunState[] = ["bad", "runs", "ok", "other"];
export interface Point<T> { at: number; state: RunState; items: T[]; /** There is room for a word beside it. */ named: boolean }
/** The hour's points, oldest first. `near`: minutes within which several are one point; `label`: the minutes a word needs. */
export function pointsOf<T extends RunLike>(runs: readonly T[], now: number, { near, label }: { near: number; label: number }): Point<T>[] {
  const points: Point<T>[] = [];
  for (const run of runs.filter(({ at }) => at !== undefined && at > now - HOUR && at <= now + MINUTE).sort((a, b) => a.at! - b.at!)) {
    const before = points.at(-1), state = runState(run);
    if (!before || run.at! - before.at > near * MINUTE) { points.push({ at: run.at!, state, items: [run], named: true }); continue; }
    before.items.push(run);
    if (worst.indexOf(state) < worst.indexOf(before.state)) before.state = state;
  }
  points.forEach((point, i) => { point.named = (points[i + 1]?.at ?? now) - point.at >= label * MINUTE; });
  return points;
}
