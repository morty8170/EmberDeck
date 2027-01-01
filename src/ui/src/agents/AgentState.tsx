// The small mark for how an agent is doing: a symbol and a word in the tone of the state, the same wherever Codex or
// Claude Code is named (the settings, the KI-Center's list, Hilfe & Info, the setup). Never the colour alone.
import "./state.css";
import { CircleCheck, CircleDashed, CircleSlash, LoaderCircle, ShieldAlert, TriangleAlert } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { agentMark, type AgentName, type AgentTone } from "../agentStatus";

const signs = { ok: CircleCheck, busy: LoaderCircle, ask: ShieldAlert, todo: CircleDashed, bad: TriangleAlert, off: CircleSlash } satisfies Record<AgentTone, unknown>;

/** The mark for a tone and a word of its own ("Arbeitet", "Wartet auf dich"). `dot`: a dot instead of the symbol, for a
 * narrow list. `live`: tells a screen reader when it changes (at most one per window). */
export function StateMark({ tone, word, dot = false, live = false }: { tone: AgentTone; word: string; dot?: boolean; live?: boolean }) {
  const Sign = signs[tone];
  return <span className="agent-state" data-tone={tone} role={live ? "status" : undefined}>
    {dot ? <i className="agent-state-dot" aria-hidden="true" /> : <Sign size={18} aria-hidden="true" className={tone === "busy" ? "spin" : undefined} />}
    <span>{word}</span>
  </span>;
}

/** How far this agent is set up ("Bereit", "Nicht angemeldet"), from the host's state. */
export function AgentState({ agent, dot, live }: { agent: AgentName; dot?: boolean; live?: boolean }) {
  const mark = useSnapshot((s) => agentMark(s[agent]), (a, b) => a.tone === b.tone && a.word === b.word);
  return <StateMark {...mark} dot={dot} live={live} />;
}
