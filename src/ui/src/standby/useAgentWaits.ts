// Since when Codex and Claude wait, by the PC's own record ("agents.activity": states and times, never which task), for the
// Standby places: on the PC, and with the data area "KI-Agenten" alone on a phone or tablet. A page that opens an hour later
// knows it too, and every place counts the ten minutes of the huge "Claude wartet" (standbyRules.ts) the same.
import { useEffect, useState } from "react";
import { onLinkReady } from "../bridge";
import { useDeckActions, useSnapshot } from "../DeckContext";
import type { AgentName } from "./standbyRules";

/** The beginnings of the waits that go on (on the PC's clock), the oldest first; undefined until the PC answered, none when it does
 * not know. Read when `on` begins and whenever the PC says that its record changed, never on a timer. */
export function useAgentWaits(on: boolean): Record<AgentName, number[]> | undefined {
  const { run } = useDeckActions(), version = useSnapshot((s) => s.agentActivity);
  const [waits, setWaits] = useState<Record<AgentName, number[]>>();
  useEffect(() => {
    if (!on) { setWaits(undefined); return; }
    let live = true;
    const load = () => void run("agents.activity", {}, { quiet: true }).then((answer) => {
      const since = (agent: string) => (answer?.spans ?? []).filter((span) => span.agent === agent && span.state === "waiting" && span.to === null).map(({ from }) => Date.parse(from)).filter(Number.isFinite).sort((a, b) => a - b);
      if (live) setWaits({ Claude: since("claude"), Codex: since("codex") });
    });
    load();
    const stop = onLinkReady(load);
    return () => { live = false; stop(); };
  }, [run, on, version]);
  return waits;
}
