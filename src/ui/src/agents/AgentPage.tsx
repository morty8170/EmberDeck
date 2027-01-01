import "../locales/en-center";
import "../locales/en-claude-options";
// The page of one agent (a tap on it below the list): the way to it as long as it is not ready, then its account, its limits
// and the ways on. What always applies is set in one place, the settings; this page leads there.
import { Eye, Plus, Settings2 } from "lucide-react";
import { agentReady } from "../agentStatus";
import { useSnapshot } from "../DeckContext";
import { unseenOf } from "../development/now";
import { unseenWords } from "../development/words";
import { openSettingsTab } from "../IntegrationGuide";
import { t } from "../i18n";
import { AgentConnection, agentIcons } from "./AgentConnection";
import { connectionView } from "./connection";
import { LimitsPanel } from "./Limits";
import { openClaudeSwitch } from "./open";
import { cleanLine } from "./plainText";
import { agentName, type Agent } from "./tasks";

export function AgentPage({ agent, onNew }: { agent: Agent; onNew: () => void }) {
  const state = useSnapshot((s) => s[agent]);
  if (!agentReady(state)) return <div className="ki-page"><AgentConnection agent={agent} look="page" /></div>;
  const view = connectionView(agent, state), Icon = agentIcons[agent], unseen = unseenOf(agent, state);
  return <div className="ki-page ki-about">
    <div className="ki-about-head"><span className="ki-tile" aria-hidden="true"><Icon size={32} /></span><h3>{view.title}</h3><p>{view.lead}{state.account?.email && <> {cleanLine(state.account.email)}</>}</p></div>
    <div className="ki-about-acts">
      <button type="button" className="primary-button ki-btn ki-main" onClick={onNew}><Plus size={20} aria-hidden="true" />{t("Neue Aufgabe für {agent}", { agent: agentName[agent] })}</button>
      <button type="button" className="ki-btn" onClick={() => openSettingsTab("agents")}><Settings2 size={19} aria-hidden="true" />{t("Einstellungen")}</button>
      {unseen === "off" && <button type="button" className="ki-btn" onClick={openClaudeSwitch}><Eye size={19} aria-hidden="true" />{t("Gespräche hier zeigen")}</button>}
    </div>
    <section aria-label={t("Limits deines {agent}-Abos", { agent: agentName[agent] })}><h4>{t("Limits deines {agent}-Abos", { agent: agentName[agent] })}</h4><LimitsPanel agent={agent} /></section>
    <p className="ki-hint">{!unseen ? t("Gespräche aus dem Terminal und dem Editor erscheinen hier. Das, Meldungen und Freigaben stellst du in den Einstellungen ein.")
      : unseen === "never" ? `${unseenWords(agent)} ${t("Gespeicherte Gespräche von dort stehen trotzdem in der Liste.")}` : unseenWords(agent)}</p>
  </div>;
}
