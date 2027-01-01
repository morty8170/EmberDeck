import "../locales/en-development";
// The card of Codex or Claude on a dashboard of the PC: the Development page's card (development/AgentCard.tsx) at the size the person
// gave it, for the task that runs or the one that was pinned to it. One that is not set up says it calmly, with the way there.
// Loaded with the first such card (widgets/Agents.tsx); a phone or tablet has one of its own.
import { useMemo } from "react";
import { Plus } from "lucide-react";
import { openAgentCenter } from "../agents/open";
import { useInbox, useSnapshotOf } from "../DeckContext";
import { AgentCard } from "../development/AgentCard";
import { heardTurns, nowOf, tasksNow } from "../development/tasksNow";
import { useActivity } from "../development/useDevData";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import type { Widget } from "../types";

export function AgentPanel({ widget }: { widget: Widget }) {
  const agent = widget.config.agent === "claude" ? "claude" : "codex", { pinnedSession } = widget.config;
  useDemand("agents");
  const snapshot = useSnapshotOf("codex", "claude"), { requests } = useInbox(), { turns: told, now: at } = useActivity();
  const tasks = useMemo(() => tasksNow(snapshot, requests), [snapshot, requests]), turns = useMemo(() => heardTurns(told, tasks, at), [told, tasks, at]);
  // Pinned to one conversation: only what happens in that one. One that is gone is no longer pinned.
  const pinned = pinnedSession ? tasks.find((task) => task.agent === agent && task.id === pinnedSession) ?? null : null;
  const now = useMemo(() => nowOf(agent, snapshot[agent], pinned ? [pinned] : tasks, pinned ? turns.filter((turn) => turn.session === pinned.id) : turns, at), [agent, snapshot, pinned, tasks, turns, at]);
  return <AgentCard agent={agent} now={now} at={at} pinned={pinned} title={widget.config.title} heading="h3"
    buttons={now.mood === "rests" && !pinned ? [{ label: t("Neue Aufgabe"), icon: Plus, run: () => openAgentCenter({ agent, fresh: true }) }] : undefined} />;
}
