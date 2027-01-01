import "../locales/en-development";
// The view "Development" on a phone or tablet: the present large, one card per agent that is used, and the last hour below it. The same
// as on the PC (DevelopmentPage.tsx) with what a device gets: states, times, counts and limits, never a title, a project, a folder or a
// text of a task; the open requests with the right "KI-Freigaben" in the card that answers them everywhere (remote/DeviceApprovals.tsx).
// Each part goes by its own right: the agents and the hardware by their data areas, the builds by the GitHub card on the device's own
// dashboard, the focus timer by "PC-Steuerung". Times are the PC's (hostClock.ts). An agent nobody set up takes no room here either;
// setting one up is the PC's. Loaded when the view is first shown (remote/DeviceViews.tsx).
import "./deviceDevelopment.css";
import { useEffect, useRef, type CSSProperties } from "react";
import { useProfile, useSnapshotOf } from "../DeckContext";
import type { AgentName } from "../agentStatus";
import { WidgetBoundary } from "../ErrorBoundary";
import { useDemand, useStoredState } from "../featureHooks";
import { t } from "../i18n";
import { deviceViewCards, ViewCard } from "../remote/DeviceViews";
import type { AgentOnDevice } from "../remote/AgentOverview";
import { agentCounts } from "../remote/deviceData";
import { widgetShown } from "../remote/grants";
import { useLinkState } from "../remote/useLink";
import type { Widget } from "../types";
import { FocusCard } from "./FocusCard";
import { HourBand } from "./HourBand";
import { agentsInOrder, hintsOff, nowOnDevice, placesOf, unseenOf } from "./now";
import { useActivity, useBuilds, useCpuHour, useLoads, useTall } from "./useDevData";

const [codexCard, claudeCard, focusCard] = deviceViewCards.development, cardOf: Record<AgentName, Widget> = { codex: codexCard, claude: claudeCard };
/** Asked by its kind alone whether the device may see the hardware. */
const hardware: Widget = { ...codexCard, id: "view-hardware", kind: "sensors", config: {} };

export function DeviceDevelopment() {
  const link = useLinkState(), may = (widget: Widget) => widgetShown(widget, link, null).kind === "live", agents = may(codexCard), system = may(hardware);
  useDemand("agents");
  const snapshot = useSnapshotOf("codex", "claude"), { pages } = useProfile().settings, off = hintsOff(pages);
  const { turns, since, now } = useActivity({ active: agents, card: claudeCard.id }), builds = useBuilds(), hour = useCpuHour(system), loads = useLoads();
  const [known, setKnown] = useStoredState<AgentName[]>("emberdeck-development-agents", []);
  const places = placesOf(snapshot, turns, { off, known, busy: agentsInOrder.filter((agent) => agentCounts(snapshot[agent] as AgentOnDevice).active > 0) });
  const cards = agents ? places.cards : [], rows = agents ? places.rows : [], here = cards.join();
  useEffect(() => { if (agents && here && here !== known.join()) setKnown(here.split(",") as AgentName[]); }, [agents, here, known, setKnown]);
  // One that waits has the most to say. (Without the data area one card says so, with the way to it.)
  const shares: number[] = cards.map((agent) => nowOnDevice(agent, { ...snapshot[agent], activeCount: agentCounts(snapshot[agent] as AgentOnDevice).active, waitingCount: agentCounts(snapshot[agent] as AgentOnDevice).waiting }, turns).mood === "asks" ? 1.9 : cards.length > 1 ? .95 : 1.4);
  const page = useRef<HTMLDivElement>(null), tall = useTall(page), focus = agents && may(focusCard) && (!cards.length || (tall && cards.length === 1));
  if (focus && cards.length) shares.push(.9);
  const all = shares.reduce((sum, share) => sum + share, 0) || (agents ? focus ? 1.2 : 0 : .8);
  return <div ref={page} data-tall={tall || undefined} className="mode-page device-view device-view-development" data-nows={cards.length || Number(focus || !agents)} style={{ "--nows": `minmax(0, ${all}fr)`, "--shares": shares.map((share) => `minmax(0, ${share}fr)`).join(" ") || undefined } as CSSProperties}>
    {(cards.length > 0 || focus || !agents) && <div className="dev-device-nows">
      {cards.map((agent) => <ViewCard key={agent} widget={cardOf[agent]} />)}
      {!agents && <ViewCard widget={codexCard} label={t("KI-Agenten")} />}
      {focus && <ViewCard widget={focusCard} label={t("Fokus")}><FocusCard /></ViewCard>}
    </div>}
    <WidgetBoundary><HourBand agents={rows} turns={turns} unseen={rows.filter((agent) => unseenOf(agent, snapshot[agent]))} since={since} now={now} builds={builds} commits={!cards.length} cpu={system ? { hour, ...loads } : undefined} /></WidgetBoundary>
    {agents && !cards.length && off.length < agentsInOrder.length && <p className="dev-device-note">{t("KI-Agenten richtest du am PC ein.")}</p>}
  </div>;
}
