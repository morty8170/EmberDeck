import "../locales/en-center";
// Taking a finished task off the list: it goes at once and can be taken back while its row offers it (pendingDeletes.ts);
// only then the host is told. If EmberDeck ends before, the task simply stays.
import { useCallback, useEffect } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { bringBack, deleteLater, useHiddenDeletes } from "../pendingDeletes";
import { forgetTask } from "./memory";
import type { Task } from "./tasks";

const mark = (key: string) => `ki-center:${key}`;
/** Rows that still offer the way back, and tasks the host has taken off but may still list for a moment. */
const undos = new Map<string, () => void>(), gone = new Set<string>();

/** Only what EmberDeck started and what has ended ("agents.remove"); in Claude's own window that is when the window is closed. */
export const removable = (task: Pick<Task, "kind" | "state" | "session">) => task.kind === "terminal" ? task.session.status === "ended" : task.kind === "own" && task.state !== "works" && task.state !== "asks";

export function useRemoval(tasks: readonly Pick<Task, "key">[]) {
  const { run, toast } = useDeckActions(), hidden = useHiddenDeletes();
  // Off the host's list: should it ever come back (taken out of Codex' archive), it is shown again.
  useEffect(() => { for (const key of gone) if (!tasks.some((task) => task.key === key)) { gone.delete(key); bringBack(mark(key)); } }, [tasks]);
  const remove = useCallback(({ key, agent, id }: Task) => {
    const undo = deleteLater(mark(key), () => {
      undos.delete(key);
      void run("agents.remove", { agent, sessionId: id }, { failed: (text) => { bringBack(mark(key)); toast(t(text)); } }).then((done) => { if (done) { gone.add(key); forgetTask(key); } });
    });
    undos.set(key, undo);
  }, [run, toast]);
  const takeBack = useCallback((key: string) => { undos.get(key)?.(); undos.delete(key); }, []);
  return {
    remove, takeBack,
    /** "removed": its row offers the way back; "gone": the host has taken it off. */
    stateOf: (key: string): "removed" | "gone" | null => (!hidden.has(mark(key)) ? null : undos.has(key) ? "removed" : "gone"),
  };
}
/** Tests: as after a start. */
export function forgetRemovals() { for (const undo of undos.values()) undo(); for (const key of gone) bringBack(mark(key)); undos.clear(); gone.clear(); }
