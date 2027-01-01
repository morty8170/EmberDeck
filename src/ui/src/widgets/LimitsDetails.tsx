// What a tap on the usage limits opens on a phone or tablet: every window of an agent, or of all of them, with its reset time and how
// long it lasts. Loaded with the first tap (LimitsCard.tsx).
import type { RefObject } from "react";
import { Gauge } from "lucide-react";
import { AgentLimits } from "./infoDirect";
import { WidgetSheet } from "./sheet/WidgetSheet";

export interface LimitsShown { key: "codex" | "claude"; name: string; title: string; /** Why it has none. */ why: { long: string } | null }

export function LimitsDetails({ agents, title, opener, onClose }: { agents: readonly LimitsShown[]; title: string; opener: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  return <WidgetSheet title={agents.length === 1 ? agents[0].title : title} icon={<Gauge size={20} />} returnFocus={opener} onClose={onClose}>
    {agents.map(({ key, name, why }) => <section key={key} className="quota-details">
      {agents.length > 1 && <h3>{name}</h3>}
      {why ? <p className="info-detail-text">{why.long}</p> : <AgentLimits provider={key} />}
    </section>)}
  </WidgetSheet>;
}
