// Settings → "KI-Agenten": how Codex and Claude Code are connected, each with its one next step (agents/AgentConnection.tsx),
// and the options for Claude Code that always apply (agents/ClaudeOptions.tsx). Codex has none of its own. Loads with the
// settings window, never with the start.
import "./locales/en-claude-options";
import "./agents/settings.css";
import { useId, type ReactNode } from "react";
import { AgentConnection } from "./agents/AgentConnection";
import { ClaudeLimitsAutoToggle, ClaudeLimitsStatus, ClaudeObservation, ClaudeTurnNoticesToggle, ExternalApprovalsSetting } from "./agents/ClaudeOptions";
import { t } from "./i18n";

function Block({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section className="agent-block" aria-labelledby={id}><h3 id={id}>{title}</h3>{children}</section>;
}

export function AgentSettings() {
  return <div className="agent-preferences">
    <div className="agent-pair">
      <AgentConnection agent="codex" look="card" />
      <AgentConnection agent="claude" look="card" />
    </div>
    <Block title={t("Claude im Terminal und im Editor")}>
      <p className="muted">{t("Für Gespräche, die du in der Claude-App, im Terminal oder im Editor beginnst.")}</p>
      <div className="agent-rows">
        <ClaudeObservation />
        <div className="agent-rows-below"><ClaudeTurnNoticesToggle /><ExternalApprovalsSetting /></div>
      </div>
    </Block>
    <Block title={t("Limits von Claude")}>
      <ClaudeLimitsStatus />
      <div className="agent-rows"><ClaudeLimitsAutoToggle /></div>
    </Block>
  </div>;
}
