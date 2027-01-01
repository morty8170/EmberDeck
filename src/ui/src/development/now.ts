// Who has a place on the Development page and in the agents' cards, and how each agent stands right now. An agent nobody set up
// takes no room: only a small hint names it, which can be taken away for good ("Nicht mehr zeigen", one setting per agent); it is
// back by itself once it is set up. On the PC everything comes from the tasks and requests the KI-Center shows (tasksNow.ts), on a
// phone or tablet from the status text, counts and times alone. Pure (now.test.ts).
import type { Task } from "../agents/tasks";
import { agentMark, agentSetup, type AgentName, type AgentTone } from "../agentStatus";
import { t } from "../i18n";
import "../locales/en-development";
import type { AgentState, PageOptions } from "../types";
import type { Turn } from "./hour";

export const agentsInOrder: readonly AgentName[] = ["codex", "claude"];
export const shortName: Record<AgentName, string> = { codex: "Codex", claude: "Claude" };

/* ---------------- who has a place ---------------- */
/** setup: nobody set it up · again: it worked a moment ago and needs a sign-in · runs: somebody is setting it up right now. */
export interface Hint { agent: AgentName; kind: "setup" | "again" | "runs" }
export interface Places { /** With a card of their own. */ cards: AgentName[]; /** With a row in the hour. */ rows: AgentName[]; hints: Hint[]; /** EmberDeck was started without agents. */ off: boolean }
/** `off`: agents whose hint was taken away; `known`: those that had a place last time, for the moment of the first check. (Its status is
 * "Nicht verbunden" for a phone then, before anything of an agent is there.) */
export function placesOf(states: Record<AgentName, AgentState>, turns: readonly Turn[], { off = [], known = [], busy = [] }: { off?: readonly AgentName[]; known?: readonly AgentName[]; /** Something runs or waits for the person: these always have a card. */ busy?: readonly AgentName[] }): Places {
  const places: Places = { cards: [], rows: [], hints: [], off: agentsInOrder.every((agent) => agentSetup(states[agent]) === "off") };
  for (const agent of agentsInOrder) {
    const state = states[agent], setup = agentSetup(state), worked = turns.some((turn) => turn.agent === agent);
    // (Null: a phone's "Nicht verbunden" says nothing about why. An agent in use has limits, or it worked.)
    const card = busy.includes(agent) || setup === "ready" || setup === "failed" || (setup === "checking" && known.includes(agent)) || (setup === null && (worked || !!state.limits || (known.includes(agent) && !off.includes(agent))));
    if (card) places.cards.push(agent);
    if (card || worked) places.rows.push(agent);
    if (setup === "installing" || setup === "signingIn") places.hints.push({ agent, kind: "runs" });
    else if ((setup === "missing" || setup === "signedOut" || setup === "otherAccount") && !off.includes(agent)) places.hints.push({ agent, kind: worked && setup !== "missing" ? "again" : "setup" });
  }
  return places;
}
/** The saved setting per agent (settings.pages). */
export const hintSetting = { codex: "codexHintOff", claude: "claudeHintOff" } as const satisfies Record<AgentName, keyof PageOptions>;
export const hintsOff = (pages: PageOptions | undefined): AgentName[] => agentsInOrder.filter((agent) => pages?.[hintSetting[agent]] === true);

/* ---------------- how an agent stands ---------------- */
/** asks: waits for the person · works · rests: ready, nothing runs · bad: it cannot work now · checking. */
export type Mood = "asks" | "works" | "rests" | "bad" | "checking";
export interface Now {
  agent: AgentName;
  mood: Mood;
  /** For its mark (StateMark). */
  tone: AgentTone;
  word: string;
  /** Since when it works or waits; null: nobody says. */
  since: number | null;
  /** Further tasks that run or wait. */
  more: number;
  /** A session in a terminal or an editor: when something was heard of it last, if that is a while ago. Nobody knows more. */
  heard: number | null;
  /** It seems to wait there. A tool allowed in the terminal still counts as waiting for a while, so nothing claims it for sure. */
  soft: boolean;
  /** The one that is shown; only on the PC. */
  task: Task | null;
  /** While it rests: what ended last. */
  last: { at: number; end: NonNullable<Turn["end"]>; title: string } | null;
  unseen: Unseen;
}
/** What the agent does outside EmberDeck (in its own app, a terminal, an editor) and is not known here. off: a switch shows it ("Gespräche
 * hier zeigen", Claude) · never: nothing tells it (Codex) · null: it is known. Without it nobody may say that nothing runs. */
export type Unseen = "off" | "never" | null;
/** (A phone or tablet has the status text alone, which says it as well: ClaudeAdapter.cs.) */
export const unseenOf = (agent: AgentName, state: AgentState): Unseen =>
  agent === "codex" ? "never" : (state.observationEnabled ?? state.status === "Lokale Hooks eingerichtet") ? null : "off";
export function resting(agent: AgentName, state: AgentState): Now {
  const setup = agentSetup(state), mark = agentMark(state);
  return { agent, unseen: unseenOf(agent, state), mood: setup === "ready" ? "rests" : setup === "checking" ? "checking" : "bad", ...(setup === "ready" ? { tone: "ok" as const, word: t("Bereit") } : mark), since: null, more: 0, heard: null, soft: false, task: null, last: null };
}
export const works = { mood: "works", tone: "busy" } as const, asks = { mood: "asks", tone: "ask" } as const;
export const lastTurn = (turns: readonly Turn[]) => turns.reduce<Turn | null>((last, turn) => (turn.end && turn.to !== null && turn.to > (last?.to ?? 0) ? turn : last), null);

/** How an agent stands from what a phone or tablet knows: counts and the hour's times. */
export function nowOnDevice(agent: AgentName, state: AgentState & { activeCount?: number; waitingCount?: number }, turns: readonly Turn[]): Now {
  const mine = turns.filter((turn) => turn.agent === agent), open = mine.filter((turn) => turn.to === null), active = state.activeCount ?? 0, rest = resting(agent, state);
  const last = lastTurn(mine), waiting = open.flatMap(({ held }) => held.filter((wait) => wait.to === null)).map(({ from }) => from);
  if ((state.waitingCount ?? 0) > 0) return { ...rest, ...asks, word: t("Wartet auf dich"), since: waiting.length ? Math.min(...waiting) : null, more: Math.max(0, active - 1) };
  if (active > 0) return { ...rest, ...works, word: t("Arbeitet"), since: open.length ? Math.max(...open.map(({ from }) => from)) : null, more: active - 1 };
  return { ...rest, last: last && { at: last.to!, end: last.end!, title: "" } };
}
