import "../locales/en-center";
// Sends a task to an agent: a new one or the next one of a conversation. What fails is told where the text stands, which
// stays in its field until the host has taken it. Why is kept with the task itself (memory.ts): the page that sent it may
// have changed or be closed by then.
import { useCallback, useEffect, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { keepRefused, taskSent, useMemory } from "./memory";
import { apart, cleanLine } from "./plainText";
import { folderName, type Agent } from "./tasks";

/** The host's words for a folder that is no longer there (CodexAdapter, ClaudeAdapter), compared as they are. */
const noFolder = "Projektordner existiert nicht.";
/** Longer tasks the host refuses. */
export const longestTask = 100_000;

export interface Send { agent: Agent; text: string; cwd: string; choice: { model?: string; effort?: string }; terminal?: boolean; /** The conversation it belongs to; none: a new one. */ sessionId?: string; turns?: number; /** Where its text is kept (memory.ts). */ draft: string }
export type Sender = Pick<ReturnType<typeof useSend>, "send" | "busy">;
export interface Problem { text: string; /** The folder is what is wrong. */ folder?: boolean }

/** `about`: where it is sent from – the conversation, or `newTask`. */
export function useSend(onSent: (agent: Agent, id: string) => void, about: string) {
  const { run } = useDeckActions(), refused = useMemory((memory) => memory.refused.get(about));
  // What is missing here (own) is nothing to come back to; what the host refused is.
  const [busy, setBusy] = useState(false), [own, setOwn] = useState<Problem | null>(null), problem: Problem | null = own ?? refused ?? null;
  const setProblem = useCallback((next: Problem | null) => { setOwn(next); if (!next) keepRefused(about, undefined); }, [about]);
  const running = useRef(false), alive = useRef(true), done = useRef(onSent);
  done.current = onSent;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const send = useCallback(async ({ agent, text, cwd, choice, terminal = false, sessionId, turns, draft }: Send) => {
    if (running.current) return;
    running.current = true;
    setBusy(true); setProblem(null);
    const failed = (said: string) => {
      keepRefused(about, { task: text, ...(said === noFolder ? { folder: true, text: t("Den Ordner „{name}“ gibt es nicht mehr. Wähle bitte einen anderen.", { name: apart(cleanLine(folderName(cwd) || cwd)) }) } : { text: t(said) }) });
    };
    const asked = new Date().toISOString();
    try {
      const args = { cwd, prompt: text, ...(sessionId ? { sessionId } : {}), ...choice };
      const id = agent === "codex" ? await run("codex.start", args, { failed }) : await run("claude.launch", { ...args, ...(terminal ? { terminal } : {}) }, { failed });
      if (!id) return;
      taskSent(agent, id, { text, cwd, terminal, turns: sessionId ? turns : 0, choice, draft, asked });
      if (alive.current) done.current(agent, id);
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }, [run, about, setProblem]);
  return { send, busy, problem, setProblem };
}
