// What the KI-Center keeps while EmberDeck runs, so closing its window or looking at another task loses nothing: texts that
// are not sent yet, tasks sent from here until the host shows them, and what each was started with. In memory only: what
// somebody writes to an agent is never put on the disk by this window. Every part reads it with `useMemory`.
import { useSyncExternalStore } from "react";
import type { AgentTurn } from "../types";
import { isWorking, taskKey, type Agent, type TaskSession } from "./tasks";

/** Where the text for a new task is kept: one for both agents, the agent is only chosen beside it. */
export const newTask = "new";
export interface Sent {
  text: string;
  /** When the host had taken it, and when it was asked to (what the host says of the task is never older). */
  at: string;
  asked: string;
  /** How many turns were finished when it was sent (undefined: the host did not say). */
  turns: number | undefined;
}
interface Memory {
  drafts: ReadonlyMap<string, string>;
  sent: ReadonlyMap<string, Sent>;
  /** Tasks the host has taken but not listed yet. */
  begun: ReadonlyMap<string, { agent: Agent; session: TaskSession }>;
  /** Model and thoroughness somebody chose for a conversation. */
  chosen: ReadonlyMap<string, { model?: string; effort?: string }>;
  /** What an agent did not take, by where it was sent from: until something else is sent from there. */
  refused: ReadonlyMap<string, Refused>;
}
/** The task, and why it was refused (useSend.ts). */
export interface Refused { task: string; text: string; folder?: boolean }
const empty: Memory = { drafts: new Map(), sent: new Map(), begun: new Map(), chosen: new Map(), refused: new Map() };
let memory = empty;
const listeners = new Set<() => void>();
function change<K extends keyof Memory>(part: K, key: string, value: (Memory[K] extends ReadonlyMap<string, infer V> ? V : never) | undefined) {
  const next = new Map(memory[part] as ReadonlyMap<string, unknown>);
  if (value === undefined) { if (!next.delete(key)) return; } else next.set(key, value);
  memory = { ...memory, [part]: next };
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useMemory<T>(read: (memory: Memory) => T): T {
  return useSyncExternalStore(subscribe, () => read(memory));
}

export const draftOf = (key: string) => memory.drafts.get(key) ?? "";
export const useDraft = (key: string) => useMemory((m) => m.drafts.get(key) ?? "");
export const keepDraft = (key: string, text: string) => change("drafts", key, text || undefined);
export const keepRefused = (key: string, refused: Refused | undefined) => change("refused", key, refused);
export const keepChoice = (key: string, choice: { model?: string; effort?: string }) => change("chosen", key, choice);

/** The host took a task: it shows at once, and its text leaves the field. `id`: the conversation it works in now (for a
 * saved one of Codex a new one, the copy). */
export function taskSent(agent: Agent, id: string, { text, cwd, terminal, turns, choice, draft, asked }: {
  text: string; asked: string; cwd: string; terminal: boolean; turns: number | undefined; choice: { model?: string; effort?: string }; draft: string;
}) {
  const key = taskKey(agent, id), at = new Date().toISOString();
  // Only the text that was sent: whoever typed on meanwhile keeps that.
  if (memory.drafts.get(draft) === text) keepDraft(draft, "");
  change("sent", key, { text, at, asked, turns });
  change("chosen", key, choice);
  change("begun", key, { agent, session: { id, title: text, cwd, status: "starting", owned: true, headless: !terminal, startedAt: at, updatedAt: at, turnCount: turns } });
}
/** The host's list has the task as it is now: what stood in for it goes. */
export function taskListed(key: string) { change("begun", key, undefined); }
/** Whether what the host lists is still from before a task was sent (its next state is on the way). */
export function isBefore(session: Pick<TaskSession, "status" | "updatedAt">, sent: Sent | undefined): boolean {
  return !!sent && !isWorking(session.status) && !(Date.parse(session.updatedAt ?? "") >= Date.parse(sent.asked));
}

/** The task sent from here, as long as the conversation still works on it or has just ended it. */
export function sentFor(sent: Sent | undefined, session: Pick<TaskSession, "turnCount" | "turnStartedAt">, working: boolean): Sent | null {
  if (!sent) return null;
  const { turnCount, turnStartedAt } = session;
  // A turn that began well after it is another one: its beginning is named before the host answers.
  if (turnStartedAt && Date.parse(turnStartedAt) - Date.parse(sent.at) > 10_000) return null;
  if (turnCount === undefined || sent.turns === undefined) return sent;
  return turnCount <= sent.turns || (!working && turnCount === sent.turns + 1) ? sent : null;
}

/* ---------------- conversations read before ---------------- */
export interface ReadTalk { turns: AgentTurn[]; more: boolean; /** What the host's state was when it was read (useConversation.ts). */ stand: string }
const read = new Map<string, ReadTalk>(), kept = 12;
export const readBefore = (key: string) => read.get(key) ?? null;
/** The last few stay, so going back to one shows it at once. */
export function keepRead(key: string, talk: ReadTalk) {
  read.delete(key);
  read.set(key, talk);
  if (read.size > kept) read.delete(read.keys().next().value!);
}

/** A conversation is no longer listed: what was being written there goes on as a new task, behind whatever stands there
 * already. False: nothing was written. */
export function rescueDraft(key: string): boolean {
  const text = memory.drafts.get(key), there = memory.drafts.get(newTask);
  if (!text?.trim()) return false;
  keepDraft(newTask, there?.trim() ? `${there.trimEnd()}\n\n${text}` : text);
  keepDraft(key, "");
  return true;
}
/** A conversation is gone: nothing of it stays. */
export function forgetTask(key: string) {
  read.delete(key);
  for (const part of ["drafts", "sent", "begun", "chosen", "refused"] as const) change(part, key, undefined);
}
/** Tests: as after a start. */
export function forgetAll() { read.clear(); memory = empty; listeners.forEach((listener) => listener()); }
