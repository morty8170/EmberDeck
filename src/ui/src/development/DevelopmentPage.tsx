import "../locales/en-development";
import "../locales/en-development-pc";
import "../locales/en-agent-connection";
// The view "Development" on the PC: above, large, what runs now, one card per agent that is used; below, the last hour as a thin
// band. An agent nobody set up has no card and no row, only a small hint at the top right, which can be taken away for good; it is
// here by itself once it is set up. Without any agent: a focus timer, the builds and commits, the load, and one invitation. Loaded
// when the view is first shown (ModePages.tsx); a phone or tablet has DeviceDevelopment.tsx.
import "./development.css";
import { useEffect, useMemo, useRef } from "react";
import { Bot, Plus, X } from "lucide-react";
import { openAgentCenter } from "../agents/open";
import { starters } from "../agents/starters";
import type { AgentName } from "../agentStatus";
import { useDeckActions, useInbox, useProfile, useSnapshotOf } from "../DeckContext";
import { WidgetBoundary } from "../ErrorBoundary";
import { useDemand, useStoredState } from "../featureHooks";
import { GlassSurface } from "../GlassSurface";
import { t } from "../i18n";
import { useOpenLink } from "../InfoWidgets";
import { openSettingsTab } from "../IntegrationGuide";
import type { PageOptions } from "../types";
import { AgentCard, type CardButton } from "./AgentCard";
import { FocusButton, FocusCard } from "./FocusCard";
import { HourBand } from "./HourBand";
import { agentsInOrder, hintSetting, hintsOff, placesOf, shortName, unseenOf, type Hint } from "./now";
import { heardTurns, nowOf, tasksNow } from "./tasksNow";
import { useActivity, useBuilds, useCpuHour, useLoads, useTall } from "./useDevData";

const setUp = () => openSettingsTab("agents");

export function DevelopmentPage() {
  // While the page is shown the host keeps checking both agents (status, limits, the automatic Claude probe).
  useDemand("agents");
  const snapshot = useSnapshotOf("codex", "claude"), { requests } = useInbox(), { turns: told, since, now } = useActivity(), builds = useBuilds(), hour = useCpuHour(), loads = useLoads(), openLink = useOpenLink();
  const { pages } = useProfile().settings, { update, toast } = useDeckActions(), [known, setKnown] = useStoredState<AgentName[]>("emberdeck-development-agents", []);
  const tasks = useMemo(() => tasksNow(snapshot, requests), [snapshot, requests]), turns = useMemo(() => heardTurns(told, tasks, now), [told, tasks, now]);
  const places = placesOf(snapshot, turns, { off: hintsOff(pages), known, busy: agentsInOrder.filter((agent) => tasks.some((task) => task.agent === agent && (task.request || (task.kind === "own" && (task.state === "works" || task.state === "asks"))))) }), { cards, rows, hints } = places;

  // Who has a place is remembered for the first moment after the next start.
  const here = cards.join(), checking = agentsInOrder.some((agent) => snapshot[agent].connection?.setup === "checking");
  useEffect(() => { if (!checking && here !== known.join()) setKnown(here ? here.split(",") as AgentName[] : []); }, [checking, here, known, setKnown]);
  // Once an agent is set up its hint is due again some day: "Nicht mehr zeigen" was said about one that nobody uses.
  const back = agentsInOrder.filter((agent) => snapshot[agent].connection?.setup === "ready" && pages?.[hintSetting[agent]]).join();
  useEffect(() => { if (back) update((p) => { for (const agent of back.split(",") as AgentName[]) delete p.settings.pages?.[hintSetting[agent]]; }, { history: false }); }, [back, update]);

  const set = (agents: readonly AgentName[], off: boolean) => update((p) => {
    const next: PageOptions = { ...p.settings.pages };
    for (const agent of agents) if (off) next[hintSetting[agent]] = true; else delete next[hintSetting[agent]];
    p.settings.pages = next;
  });
  const hide = (agents: readonly AgentName[]) => {
    set(agents, true);
    toast(t("Der Hinweis ist weg. Einrichten kannst du KI-Agenten jederzeit in den Einstellungen."), { label: t("Rückgängig"), run: () => set(agents, false) });
  };

  const taskOf = (agent: AgentName, session: string | undefined) => (session ? tasks.find((task) => task.agent === agent && task.id === session) : undefined);
  const page = useRef<HTMLDivElement>(null), tall = useTall(page), single = cards.length === 1, focus = !cards.length || (single && tall);
  const buttonsOf = (agent: AgentName, rests: boolean): CardButton[] => {
    const fresh: CardButton = { label: t("Neue Aufgabe"), icon: Plus, main: single && rests, run: () => openAgentCenter({ agent, fresh: true }) };
    if (!single) return rests ? [fresh] : [];
    return [fresh, ...(rests ? starters().map(({ label, text }) => ({ label, run: () => openAgentCenter({ agent, text }) })) : focus ? [] : [{ label: t("25 Min. Fokus"), node: <FocusButton /> }])];
  };
  return <div ref={page} className="mode-page dev-page" data-cards={cards.length} data-tall={tall || undefined}>
    <div className="dev-nows">
      {cards.map((agent) => {
        const state = nowOf(agent, snapshot[agent], tasks, turns, now);
        return <Place key={agent} label={shortName[agent]} mood={state.soft ? "works" : state.mood}>
          <AgentCard page agent={agent} now={state} at={now} head={single && hints.length > 0 ? <Hints hints={hints} onHide={hide} /> : undefined} buttons={buttonsOf(agent, state.mood === "rests")} />
        </Place>;
      })}
      {focus && <Place label={t("Fokus")}><FocusCard /></Place>}
      {!cards.length && (hints.length > 0 || places.off) && <Place label={t("KI-Agenten")} className="dev-invite-card"><Invite hints={hints} off={places.off} onHide={hide} /></Place>}
    </div>
    <WidgetBoundary><HourBand agents={rows} turns={turns} unseen={rows.filter((agent) => unseenOf(agent, snapshot[agent]))} since={since} now={now} titleOf={(agent, session) => taskOf(agent, session)?.title ?? ""}
      onTask={(agent, session) => openAgentCenter(taskOf(agent, session) ? { agent, session } : agent)} builds={builds} commits={!cards.length} onBuild={openLink} cpu={{ hour, ...loads }} /></WidgetBoundary>
  </div>;
}

const Place = ({ label, mood, className = "", children }: { label: string; mood?: string; className?: string; children: React.ReactNode }) =>
  <GlassSurface className={`widget mode-card dev-now ${className}`} role="region" aria-label={label} data-mood={mood}><div className="widget-body mode-card-body"><WidgetBoundary>{children}</WidgetBoundary></div></GlassSurface>;

const hintWords = (agent: AgentName, kind: Hint["kind"]) => kind === "runs" ? t("{agent} wird gerade eingerichtet", { agent: shortName[agent] })
  : kind === "again" ? t("{agent} ist nicht angemeldet", { agent: shortName[agent] }) : t("{agent} ist nicht eingerichtet", { agent: shortName[agent] });

/** Where the sentence before it has no room the button names the agent itself (development.css). */
function Way({ agent, words }: { agent: AgentName; words: string }) {
  const whole = `${shortName[agent]}: ${words}`;
  return <button type="button" aria-label={whole} onClick={setUp}><span data-long="">{words}</span><span data-brief="">{whole}</span></button>;
}
/** The small hint beside the agent that is used. It goes for good with "Nicht mehr zeigen", for this agent alone. */
function Hints({ hints, onHide }: { hints: readonly Hint[]; onHide: (agents: AgentName[]) => void }) {
  return <span className="dev-hints">{hints.map(({ agent, kind }) => <span key={agent} className="dev-hint">
    <span>{hintWords(agent, kind)}</span>
    <Way agent={agent} words={kind === "runs" ? t("Ansehen") : t("Einrichten")} />
    {kind !== "runs" && <button type="button" className="dev-hint-off" aria-label={t("Hinweis zu {agent} nicht mehr zeigen", { agent: shortName[agent] })} title={t("Nicht mehr zeigen")} onClick={() => onHide([agent])}><X size={17} aria-hidden="true" /><span>{t("Nicht mehr zeigen")}</span></button>}
  </span>)}</span>;
}

/** No agent at all: one friendly invitation, or what is going on instead. */
function Invite({ hints, off, onHide }: { hints: readonly Hint[]; off: boolean; onHide: (agents: AgentName[]) => void }) {
  const busy = hints.find(({ kind }) => kind !== "setup"), away = hints.filter(({ kind }) => kind !== "runs").map(({ agent }) => agent);
  return <div className="dev-invite">
    <Bot size={28} aria-hidden="true" />
    <h2>{off ? t("KI-Agenten sind ausgeschaltet") : busy ? hintWords(busy.agent, busy.kind) : t("Lass dir beim Programmieren helfen")}</h2>
    <p>{off ? t("Beim nächsten normalen Start von EmberDeck sind sie wieder da.") : t("Claude Code oder Codex arbeiten in deinem Projekt, du siehst hier den Stand.")}</p>
    {!off && <div><button type="button" className="secondary-button" onClick={setUp}>{busy?.kind === "runs" ? t("Ansehen") : t("Einrichten")}</button>
      {away.length > 0 && <button type="button" className="dev-invite-off" onClick={() => onHide(away)}>{t("Nicht mehr zeigen")}</button>}</div>}
  </div>;
}
