// What a phone or tablet draws in place of a widget (WidgetGateContext in widgetContext.ts): the widget itself when it
// is live on devices and its data area is shared, otherwise a calm surface that says why – the reason it stays on the PC,
// or the way to the switch on the PC that would show it (grants.ts, R43) – never an empty or invented widget. The
// agents' widget shows status and counts only, which is all a device gets.
import type { ReactNode } from "react";
import { Bot, LockKeyhole, Monitor } from "lucide-react";
import { useSnapshot, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { VoiceGrid } from "../widgets/Discord";
import { t } from "../i18n";
import { widgetCatalog } from "../profile";
import type { AgentState, Widget } from "../types";
import { DeviceLaunchContext, useRefusal } from "../widgetContext";
import type { AgentCounts } from "./deviceData";
import { DiscordIdle } from "./DiscordIdle";
import { launchGranted, wayText, widgetShown, type WidgetShown } from "./grants";
import "./grants.css";
import { useLinkState } from "./useLink";

/** The calm surface for a widget that is not shown: it names the widget (its catalogue name), says why and, when a right
 * of the device would show it, where on the PC that right is switched on. */
export function RemotePlaceholder({ shown, widget }: { shown: Exclude<WidgetShown, { kind: "live" }>; widget: Widget }) {
  const link = useLinkState();
  const Icon = shown.kind === "pc-only" ? Monitor : LockKeyhole;
  const name = widgetCatalog[widget.kind]?.name;
  const reason = shown.kind === "pc-only" ? t("Auf dem PC verfügbar") : t("Für dieses Gerät nicht freigegeben");
  const detail = shown.kind === "pc-only" ? shown.reason : wayText(link, shown.way);
  const said = t("{reason}. {detail}", { reason, detail });
  return <div className="remote-placeholder" data-kind={shown.kind} role="note"
    aria-label={name ? t("{widget} – {reason}", { widget: t(name), reason: said }) : said}>
    <Icon size={26} strokeWidth={1.4} aria-hidden="true" />
    {name && <strong className="remote-placeholder-name">{t(name)}</strong>}
    <span>{reason}</span>
    <small className="remote-placeholder-way">{detail}</small>
  </div>;
}

/** The gate for every widget on the phone page. Shortcut and game tiles start with the tier "Programme starten" (over USB
 * and Wi-Fi, R44), the PC actions with the grant "PC-Aktionen" (R42). */
export function RemoteGate({ widget, children }: { widget: Widget; children: ReactNode }) {
  const link = useLinkState();
  const refusal = useRefusal(widget.id);
  const shown = widgetShown(widget, link, refusal);
  if (shown.kind !== "live") return <RemotePlaceholder shown={shown} widget={widget} />;
  const launch = launchGranted(link);
  if (widget.kind === "agents") return <AgentStatus widget={widget} />;
  if (widget.kind === "discord") return <DiscordCall />;
  // Notes and lists are read on a device, never edited there (a change would only vanish with the next profile).
  if (widget.kind === "notes" || widget.kind === "checklist") return <fieldset className="remote-readonly" disabled>{children}</fieldset>;
  return <DeviceLaunchContext.Provider value={launch}>{children}</DeviceLaunchContext.Provider>;
}

/** Who is in the Discord call, read-only: muting, channels and servers stay on the PC. Outside a call the calm idle
 * state (DiscordIdle.tsx). */
function DiscordCall() {
  useDemand("discord");
  const { discord, discordSpeaking } = useSnapshotOf("discord", "discordSpeaking");
  const members = discord?.voice?.voice_states ?? [];
  const inCall = !!discord?.ready && !!discord.voice?.id;
  if (!inCall) return <DiscordIdle discord={discord} />;
  return <div className="remote-discord discord-panel compact">
    <div className="discord-profile"><div className="discord-avatar"><DiscordLogo size={26} /></div>
      <div><strong>{discord.voice!.name}</strong><span>{t("{length} im Sprachkanal", { length: members.length })}</span></div></div>
    <div className="discord-room"><VoiceGrid members={members} speaking={discordSpeaking ?? []} self={discord.user?.id} fit /></div>
  </div>;
}

const activeStates = new Set(["starting", "running", "waiting"]);
/** Counts of an agent: from the device's reduced state, or (in the preview) from the sessions the panel has. */
export function agentCounts(state: AgentState & Partial<AgentCounts>) {
  const sessions = state.sessions ?? [];
  return {
    sessions: state.sessionCount ?? sessions.length,
    active: state.activeCount ?? sessions.filter((s) => activeStates.has(s.status)).length,
    waiting: state.waitingCount ?? sessions.filter((s) => s.status === "waiting").length,
  };
}

function AgentStatus({ widget }: { widget: Widget }) {
  useDemand("agents");
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]) as AgentState & Partial<AgentCounts>;
  const counts = agentCounts(state);
  return <div className="remote-agent" data-waiting={counts.waiting > 0 || undefined}>
    <Bot size={30} strokeWidth={1.4} aria-hidden="true" />
    <strong>{provider === "claude" ? "Claude Code" : "Codex"}</strong>
    <span>{t(state.status)}</span>
    <dl>
      <div><dt>{t("Sitzungen")}</dt><dd>{counts.sessions}</dd></div>
      <div><dt>{t("Aktiv")}</dt><dd>{counts.active}</dd></div>
      <div><dt>{t("Warten auf dich")}</dt><dd>{counts.waiting}</dd></div>
    </dl>
  </div>;
}
