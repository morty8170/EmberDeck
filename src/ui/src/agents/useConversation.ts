// One conversation as it is shown: asks the host for its finished turns when it opens and whenever a turn begins or ends,
// and joins them with the answer that is being written (conversation.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { growLive, joinTalk, outputTail, type Live, type TalkTurn } from "./conversation";
import { keepRead, readBefore, sentFor, useMemory, type ReadTalk } from "./memory";
import { isWorking, type Task } from "./tasks";

export interface ShownTalk {
  turns: TalkTurn[];
  /** There was more than the host keeps. */
  more: boolean;
  working: boolean;
  /** Nothing to show yet, the host is being asked. */
  waiting: boolean;
  /** The last task the host knows has its answer. */
  answered: boolean;
  /** Why the earlier turns could not be read. */
  failed: string | null;
  again: () => void;
}

export function useConversation({ key, agent, id, session }: Task): ShownTalk {
  const { run } = useDeckActions();
  const working = isWorking(session.status);
  // While a turn runs its time changes with every step; what is asked for only changes when it begins and when it ends.
  const stand = working ? `${session.turnCount ?? "?"} works` : `${session.turnCount ?? "?"} rests ${session.updatedAt ?? ""}`;
  const [read, setRead] = useState<ReadTalk | null>(() => readBefore(key));
  const [failed, setFailed] = useState<string | null>(null), [tries, setTries] = useState(0);
  const ask = useRef(run);
  ask.current = run;
  useEffect(() => {
    let live = true;
    setFailed(null);
    void ask.current("agents.session", { agent, sessionId: id }, { failed: (text) => { if (live) setFailed(t(text)); } }).then((answer) => {
      if (!live || !answer || !Array.isArray(answer.turns)) return;
      const talk = { turns: answer.turns, more: answer.more === true, stand };
      keepRead(key, talk);
      setRead(talk);
    });
    return () => { live = false; };
  }, [key, agent, id, stand, tries]);

  // The host sends the end of a long answer only; what was seen of it here stays above.
  const output = session.output ?? "", [seen, setSeen] = useState<Live>({ text: "", whole: true }), live = useMemo(() => growLive(seen, output, outputTail[agent]), [seen, output, agent]);
  if (live.text !== seen.text || live.whole !== seen.whole) setSeen(live);
  // Over, and only its end is here: the host's answer is a moment away, and showing this first would change under one's eyes.
  const known = !working && !live.whole && !read && !failed ? "" : live.text;

  const sent = sentFor(useMemory((memory) => memory.sent.get(key)), session, working), fresh = read?.stand === stand;
  const turns = useMemo(() => joinTalk({ turns: read?.turns ?? null, fresh, live: known, whole: live.whole, working, sent }), [read, fresh, known, live.whole, working, sent]);
  return { turns, more: read?.more === true, working, waiting: !read && !failed && !turns.length, answered: read?.turns.at(-1)?.who === "agent", failed, again: () => setTries((n) => n + 1) };
}
