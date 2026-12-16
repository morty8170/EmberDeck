// AI: the agent card (Codex or Claude Code session, limits, open requests) and the usage limit rings.
import { useRef } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { useInbox, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { useDemand, useMinuteTick } from "../featureHooks";
import { claudeLimitsNote, forecastText, limitForecast, limitsFreshness } from "../agentLimits";
import { openSettingsTab } from "../IntegrationGuide";
import type { AgentSession, RateWindow, Widget } from "../types";
import { locale, t } from "../i18n";
import { hostRole } from "../transport";
import { useControlStyle } from "./direct/controlStyle";
import { LimitsOpen } from "./infoDirectParts";

/** What the limit rings need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const limitsNormalSize = { width: 260, height: 150 } as const;

export const stepLabel = (step: string | undefined) =>
  step
    ? ((
        {
          commandExecution: t("Führt Befehl aus"),
          fileChange: t("Bearbeitet Dateien"),
          mcpToolCall: t("Verwendet Werkzeug"),
          reasoning: t("Denkt nach"),
          agentMessage: t("Antwortet"),
          userMessage: t("Aufgabe übernommen"),
        } as Record<string, string>
      )[step] ?? step)
    : "";
/** The window's reset time has passed: its old use no longer applies (Codex keeps its last numbers until it reports
 * again, so "95 % · Reset 14:00" stayed after 14:00). Shown as reset instead of the old percentage. */
const resetPassed = (window: RateWindow | undefined) => !!window?.resetsAt && window.resetsAt * 1000 <= Date.now();
export function RateLimit({
  window,
  label,
  at,
}: {
  window: RateWindow | undefined;
  label: string;
  /** When the host read the limits (for the pace forecast). */
  at?: string;
}) {
  if (!window || resetPassed(window))
    return (
      <div className="limit-block unavailable">
        <span className="limit-name">{label}</span>
        <strong className="limit-value">—</strong>
        <small>{window ? t("Zurückgesetzt") : t("Noch keine Daten")}</small>
      </div>
    );
  const name =
    window.windowDurationMins === 10080
      ? t("Woche")
      : window.windowDurationMins
        ? t("{v} Stunden", { v: window.windowDurationMins / 60 })
        : label;
  const used = Math.max(0, Math.min(100, window.usedPercent));
  const level = used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const reset = window.resetsAt ? new Date(window.resetsAt * 1000) : null;
  const sameDay = reset && reset.toDateString() === new Date().toDateString();
  const forecast = limitForecast(window, at);
  const pace = forecastText(forecast);
  return (
    <div className={`limit-block ${level}`} role="group" aria-label={t("{name}: {percent} Prozent genutzt", { name, percent: Math.round(used) })}>
      <span className="limit-name">{name}</span>
      <strong className="limit-value">{Math.round(used)}<small>%</small></strong>
      <div className="meter"><span style={{ width: `${used}%` }} /></div>
      {reset && (
        <small>
          {sameDay
            ? t("Reset um {time}", { time: reset.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
            : `${t("Reset")} ${reset.toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}`}
        </small>
      )}
      {pace && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
    </div>
  );
}
export function AgentBadge({ session }: { session?: AgentSession }) {
  const labels: Record<string, string> = {
    idle: t("Bereit"),
    running: t("Arbeitet"),
    waiting: t("Wartet auf dich"),
    starting: t("Startet"),
    completed: t("Abgeschlossen"),
    interrupted: t("Abgebrochen"),
    ended: t("Beendet"),
    saved: t("Gespeicherter Verlauf"),
    error: t("Fehler"),
    disconnected: t("Verbindung verloren"),
    failed: t("Fehlgeschlagen"),
    inProgress: t("Arbeitet"),
  };
  return (
    <span className={`agent-badge ${session?.status ?? "idle"}`}>
      <span className="status-dot" />
      {session ? (labels[session.status] ?? session.status) : t("Bereit")}
    </span>
  );
}
export function AgentWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const { requests } = useInbox();
  useDemand("agents");
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]);
  const fresh = limitsFreshness(provider, state.limitsAt);
  const session = state.sessions.find(s => s.id === widget.config.pinnedSession)
    ?? state.sessions.find(s => (s.owned || provider === "claude") && ["running","waiting","starting"].includes(s.status))
    ?? state.sessions.find(s => s.owned || provider === "claude");
  const pending = requests.filter(r => !r.stale && r.agent === (provider === "codex" ? "Codex" : "Claude Code"));
  const path = session?.cwd.split(/[\\/]/).filter(Boolean).at(-1);
  return <div className="development-card">
    <div className="development-status"><AgentBadge session={session}/><span>{path || state.status}</span></div>
    <div className="development-task">
      <small>{session ? t("Aktuelle Sitzung") : t("Arbeitsbereich")}</small>
      <h3>{session?.title || t("Bereit für deine nächste Aufgabe")}</h3>
      {session?.step && <p className="development-step">{stepLabel(session.step)}</p>}
      <div className="development-output">{session?.output?.slice(-1800) || (session ? t("Die nächste Antwort erscheint hier.") : t("Aufgabe im KI-Center öffnen oder eine vorhandene Sitzung fortsetzen."))}</div>
    </div>
    <div className={`development-limits${fresh.stale && fresh.at ? " stale" : ""}`}><RateLimit window={state.limits?.rateLimits?.primary} at={state.limitsAt} label={provider === "claude" ? t("5 Stunden") : t("Kurzzeit")}/>
      <RateLimit window={state.limits?.rateLimits?.secondary} at={state.limitsAt} label={t("Woche")}/>
      {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}</div>
    <button className={pending.length ? "primary-button" : "secondary-button"} onClick={onOpen}>
      {pending.length ? (pending.length === 1 ? t("1 offene Anfrage") : t("{n} offene Anfragen", { n: pending.length })) : t("Sitzungen öffnen")}<ChevronRight size={20}/>
    </button>
  </div>;
}
/** Compact usage limits for both agents: 5 hours and week, with reset time. */
const RING = 2 * Math.PI * 42;
/** One limit window as a ring: used percent in the middle, window name and reset time next to or below it. */
export function LimitGauge({ window: reported, label, short, at }: { window: RateWindow | undefined; label: string; short: string; at?: string }) {
  // A window whose reset has passed counts as no data ("Zurückgesetzt"), for both agents.
  const expired = resetPassed(reported);
  const window = expired ? undefined : reported;
  const used = window ? Math.max(0, Math.min(100, window.usedPercent)) : null;
  const level = used === null ? "empty" : used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const reset = window?.resetsAt ? new Date(window.resetsAt * 1000) : null;
  const today = reset && reset.toDateString() === new Date().toDateString();
  const when = reset ? `${today ? "" : reset.toLocaleDateString(locale(), { weekday: "short" }).replace(".", "") + " "}${reset.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" })}` : null;
  // Pace forecast: a mark on the ring where the use lands at the reset; a short line only as a warning (tight or full),
  // the full sentence is in the accessible name.
  const forecast = limitForecast(window, at);
  const pace = forecastText(forecast);
  const mark = forecast && forecast.kind !== "full" && used !== null ? Math.max(used, Math.min(99, forecast.projected)) : null;
  return <div className={`limit-gauge ${level}${forecast ? " forecast-" + forecast.kind : ""}`} role="group"
    aria-label={`${label}: ${used === null ? (expired ? t("zurückgesetzt") : t("keine Daten")) : t("{percent} % genutzt", { percent: Math.round(used) })}${when ? t(", Reset {when}", { when }) : ""}${pace ? " · " + pace : ""}`}>
    <div className="limit-ring" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="track" cx="50" cy="50" r="42" fill="none" strokeWidth="10" />
        {used !== null && used > 0 && <circle className="value" cx="50" cy="50" r="42" fill="none" strokeWidth="10" strokeDasharray={`${RING * used / 100} ${RING}`} />}
        {mark !== null && <circle className="forecast-mark" cx="50" cy="50" r="42" fill="none" strokeWidth="14" strokeDasharray={`${RING * 0.012} ${RING}`} strokeDashoffset={-RING * mark / 100} />}
      </svg>
      <strong>{used === null ? "—" : Math.round(used)}{used !== null && <small>%</small>}</strong>
    </div>
    <div className="limit-text" aria-hidden="true">
      <span><span className="limit-label">{label}</span><span className="limit-label-short">{short}</span></span>
      <small>{when ? <><RotateCcw size={12} strokeWidth={2.2} />{when}</> : expired ? t("Zurückgesetzt") : t("Keine Daten")}</small>
      {pace && forecast!.kind !== "ok" && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
    </div>
  </div>;
}
export function LimitsWidget({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("codex", "claude");
  useDemand("agents");
  const root = useRef<HTMLDivElement>(null);
  // On a phone or tablet with direct controls an agent's limits are one button: the details in a sheet.
  const direct = useControlStyle("limits", root, limitsNormalSize) === "direct";
  // A window that passes its reset shows "Zurückgesetzt" within a minute, even while the host reports nothing new.
  useMinuteTick();
  const agents =([["codex", "Codex"], ["claude", "Claude"]] as const).filter(([key]) => !widget.config.limitsAgent || widget.config.limitsAgent === key);
  // Claude limits refresh by themselves only when that is switched on (each probe costs tokens of the Claude plan): with
  // Claude Code installed and the refresh off, the card says so and leads to the switch in the settings. That switch is
  // the PC's (a phone or tablet gets neither the setting nor the settings): there the card only dims old values.
  const autoLimits = useProfile().settings.claudeLimitsAuto === true;
  const claudeNote = hostRole() === "panel" && snapshot.claude.installed && agents.some(([key]) => key === "claude") ? claudeLimitsNote(snapshot.claude.limitsAt, autoLimits) : null;
  // Flat cards: one row per agent (name | ring 5 h | ring week). Taller cards: agents side by side
  // (or stacked when narrow) with the text under larger rings. Sizes follow the card (container queries).
  return <div ref={root} className={`limits-widget ${agents.length === 1 ? "single" : ""}${claudeNote ? " limits-note" : ""}`}>
    {agents.map(([key, name]) => {
      const limits = snapshot[key].limits?.rateLimits;
      // Old values stay visible, dimmed and with their time ("Stand 14:05"), instead of looking current.
      const fresh = limitsFreshness(key, snapshot[key].limitsAt);
      const old = fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : undefined;
      const note = key === "claude" ? claudeNote : null;
      const about = note ?? old;
      return <section key={key} className={`limits-agent${old ? " stale" : ""}`} aria-label={t("{name} Nutzungslimits", { name }) + (about ? " · " + about : "")} title={about ?? undefined}>
        <h4>{name}</h4>
        {old && <small className="limits-age" aria-hidden="true">{fresh.at}</small>}
        <div className="limits-gauges">
          <LimitGauge window={limits?.primary} at={snapshot[key].limitsAt} label={t("5 Std.")} short="5 h" />
          <LimitGauge window={limits?.secondary} at={snapshot[key].limitsAt} label={t("Woche")} short="Wo." />
        </div>
        {note && <button className="text-button limits-auto-note" aria-label={t("{note}. In den Einstellungen einschalten", { note })} onClick={() => openSettingsTab("agents")}>
          <span className="limits-note-long">{note}</span><span className="limits-note-short" aria-hidden="true">{t("Automatik aus")}</span>
        </button>}
        {direct && <LimitsOpen provider={key} name={name} />}
      </section>;
    })}
  </div>;
}
