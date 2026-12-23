// AI: the agent card (Codex or Claude Code session, limits, open requests) and the usage limit rings.
import { useMemo, useRef, type CSSProperties } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { useInbox, useProfile, useSnapshot, useSnapshotOf } from "../DeckContext";
import { useDemand, useMinuteTick } from "../featureHooks";
import { claudeLimitsNote, codexPlan, forecastText, gaugeWords, limitColumns, limitForecast, limitsFreshness, limitsMissing, limitWindows, resetPassed, valueKnown } from "../agentLimits";
import { openSettingsTab } from "../IntegrationGuide";
import type { AgentSession, RateWindow, Widget } from "../types";
import { locale, percentSign, t } from "../i18n";
import { hostRole } from "../transport";
import { inCard, lazyPart } from "../lazyPart";
import { emWidth } from "../textWidth";
import { agentPlan } from "./agentPlan";
import { px, usePanelRoom } from "./panelRoom";

const LimitsCard = lazyPart(() => import("./LimitsDevice").then((m) => m.LimitsCard), inCard);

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
/** When a limit window starts anew; empty: not known. */
function resetText(window: RateWindow | undefined) {
  if (!window || !valueKnown(window) || resetPassed(window)) return resetPassed(window) ? t("Zurückgesetzt") : t("Noch keine Daten");
  if (!window.resetsAt) return "";
  const reset = new Date(window.resetsAt * 1000);
  return reset.toDateString() === new Date().toDateString()
    ? t("Reset um {time}", { time: reset.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) })
    : `${t("Reset")} ${reset.toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;
}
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
  // (The same name whether the window has a value or started anew.)
  const name =
    window?.windowDurationMins === 10080
      ? t("Woche")
      : window?.windowDurationMins && window.windowDurationMins % 60 === 0
        ? window.windowDurationMins === 60 ? t("1 Stunde") : t("{v} Stunden", { v: window.windowDurationMins / 60 })
        : label;
  if (!window || !valueKnown(window) || resetPassed(window))
    return (
      <div className="limit-block unavailable">
        <span className="limit-name">{name}</span>
        <strong className="limit-value">—</strong>
        <small>{resetText(window)}</small>
      </div>
    );
  const used = Math.max(0, Math.min(100, window.usedPercent));
  const level = used >= 90 ? "critical" : used >= 70 ? "high" : "";
  const reset = resetText(window);
  const forecast = limitForecast(window, at);
  const pace = forecastText(forecast);
  return (
    <div className={`limit-block ${level}`} role="group" aria-label={t("{name}: {percent} Prozent genutzt", { name, percent: Math.round(used) })}>
      <span className="limit-name">{name}</span>
      <strong className="limit-value">{Math.round(used)}<small>{percentSign()}</small></strong>
      <div className="meter"><span style={{ width: `${used}%` }} /></div>
      {reset && <small>{reset}</small>}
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
/** The Codex or Claude card on the PC, placed and sized for its card (agentPlan.ts). A phone or tablet has one of its own. */
export function AgentWidget({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), em = useMemo(() => emWidth(600, 20), []);
  const { requests } = useInbox();
  useDemand("agents");
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]);
  const fresh = limitsFreshness(provider, state.limitsAt), missing = limitsMissing(provider, state);
  const session = state.sessions.find(s => s.id === widget.config.pinnedSession)
    ?? state.sessions.find(s => (s.owned || provider === "claude") && ["running","waiting","starting"].includes(s.status))
    ?? state.sessions.find(s => s.owned || provider === "claude");
  const pending = requests.filter(r => !r.stale && r.agent === (provider === "codex" ? "Codex" : "Claude Code"));
  const path = session?.cwd.split(/[\\/]/).filter(Boolean).at(-1);
  const windows = missing ? [] : limitWindows(provider, state), none = missing ? `${t("Nutzungslimits")}: ${missing.text}` : "", title = session?.title || t("Bereit für deine nächste Aufgabe");
  const longest = (texts: (string | null | undefined)[]) => texts.reduce<string>((long, text) => (text && em(text) > em(long) ? text : long), "");
  const hint = session?.output ? "" : session ? t("Die nächste Antwort erscheint hier.") : t("Aufgabe im KI-Center öffnen oder eine vorhandene Sitzung fortsetzen.");
  const plan = agentPlan(room, { title, step: !!session?.step, hint, windows: windows.length, missing: none,
    reset: longest(windows.map(({ window }) => resetText(window))), forecast: longest(windows.map(({ window }) => window && forecastText(limitForecast(window, state.limitsAt)))) }, em);
  return <div ref={root} className="development-card" data-look={plan.look} data-limits={plan.limits}
    style={{ "--status": px(plan.status), "--title": px(plan.title), "--lines": plan.lines, "--text": px(plan.text), "--small": px(plan.small), "--value": px(plan.value), "--meter": px(plan.meter),
      "--button": px(plan.button), "--gap": px(plan.gap), "--near": px(plan.near), "--side": px(plan.side) } as CSSProperties}>
    <div className="development-status">
      {/* Shown where the flat card gives up its title: two cards stay apart. */}
      <strong className="development-agent">{provider === "codex" ? "Codex" : "Claude"}</strong><AgentBadge session={session}/><span title={path || t(state.status)}>{path || t(state.status)}</span></div>
    {plan.lines > 0 && <div className="development-task">
      {plan.label && <small>{session ? t("Aktuelle Sitzung") : t("Arbeitsbereich")}</small>}
      <h3 title={title}>{title}</h3>
      {plan.step && session?.step && <p className="development-step">{stepLabel(session.step)}</p>}
      {plan.output && <div className="development-output" data-hint={hint ? "" : undefined}><div>{session?.output?.slice(-1800) || hint}</div></div>}
    </div>}
    {plan.limits > 0 && <div className={`development-limits${fresh.stale && fresh.at ? " stale" : ""}`} title={fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : undefined}>
      {missing ? <p className="development-no-limits" title={missing.detail ?? undefined}>{none}</p>
        : windows.map(({ key, window, label }) => <RateLimit key={key} window={window} at={state.limitsAt} label={label} />)}
      {fresh.stale && fresh.at && <small className="limits-age">{t("Stand {time}", { time: fresh.at })}</small>}</div>}
    <button className={pending.length ? "primary-button" : "secondary-button"} onClick={onOpen}>
      {pending.length ? (pending.length === 1 ? t("1 offene Anfrage") : t("{n} offene Anfragen", { n: pending.length })) : t("Sitzungen öffnen")}<ChevronRight size={20}/>
    </button>
  </div>;
}
/** Compact usage limits for both agents: 5 hours and week, with reset time. */
const RING = 2 * Math.PI * 42;
/** One limit window as a ring: used percent in the middle, window name and reset time next to or below it. */
export function LimitGauge({ window: reported, label, at, column }: { window: RateWindow | undefined; label: string; at?: string;
  /** Its place where several agents share the columns (from 1); none: across all of them. */
  column?: number }) {
  const { used, level, when, expired, forecast, pace, mark, name } = gaugeWords(reported, label, at);
  return <div className={`limit-gauge ${level}${forecast ? " forecast-" + forecast.kind : ""}`} role="group"
    style={column ? { "--limit-column": column } as CSSProperties : undefined} aria-label={name} title={name}>
    <div className="limit-ring" aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="track" cx="50" cy="50" r="42" fill="none" strokeWidth="10" />
        {used !== null && used > 0 && <circle className="value" cx="50" cy="50" r="42" fill="none" strokeWidth="10" strokeDasharray={`${RING * used / 100} ${RING}`} />}
        {mark !== null && <circle className="forecast-mark" cx="50" cy="50" r="42" fill="none" strokeWidth="14" strokeDasharray={`${RING * 0.012} ${RING}`} strokeDashoffset={-RING * mark / 100} />}
      </svg>
      <strong>{used === null ? "—" : Math.round(used)}{used !== null && <small>{percentSign()}</small>}</strong>
    </div>
    <div className="limit-text" aria-hidden="true">
      <span><span className="limit-label">{label}</span></span>
      <small>{when ? <><RotateCcw size={12} strokeWidth={2.2} />{when}</> : expired ? t("Zurückgesetzt") : t("Keine Daten")}</small>
      {pace && forecast!.kind !== "ok" && <small className={`limit-forecast ${forecast!.kind}`}>{pace}</small>}
    </div>
  </div>;
}
/** On a phone or tablet the card draws itself for its size (LimitsDevice.tsx). */
export const LimitsWidget = ({ widget }: { widget: Widget }) => hostRole() === "panel" ? <PanelLimits widget={widget} /> : <LimitsCard widget={widget} />;
function PanelLimits({ widget }: { widget: Widget }) {
  const snapshot = useSnapshotOf("codex", "claude");
  useDemand("agents");
  // A window that passes its reset shows "Zurückgesetzt" within a minute, even while the host reports nothing new.
  useMinuteTick();
  const agents =([["codex", "Codex"], ["claude", "Claude"]] as const).filter(([key]) => !widget.config.limitsAgent || widget.config.limitsAgent === key);
  // Claude limits refresh by themselves only when that is switched on (each probe costs tokens of the Claude plan): with
  // Claude Code installed and the refresh off, the card says so and leads to the switch in the settings.
  const autoLimits = useProfile().settings.claudeLimitsAuto === true;
  const claudeNote = !snapshot.claude.limitsBlocked && snapshot.claude.installed && agents.some(([key]) => key === "claude") ? claudeLimitsNote(snapshot.claude.limitsAt, autoLimits) : null;
  // Flat cards: a small table, one row per agent and one column per window, named once above the rings. Taller cards:
  // agents side by side (or stacked when narrow) with the text under the rings. Sizes follow the card (container queries).
  // An agent without any data says so in its row; it names no columns and draws no empty rings.
  const missing = agents.map(([key]) => limitsMissing(key, snapshot[key]));
  const windows = agents.map(([key], index) => missing[index] ? [] : limitWindows(key, snapshot[key]));
  const { columns, names } = limitColumns(windows);
  return <div className={`limits-widget ${agents.length === 1 ? "single" : ""}${claudeNote ? " limits-note" : ""}${names ? " named" : ""}`}
    style={{ "--limit-columns": Math.max(1, columns.length) } as CSSProperties}>
    {names && <div className="limits-columns" aria-hidden="true">{names.map((label) => <span key={label}>{label}</span>)}</div>}
    {agents.map(([key, name], index) => {
      const limits = windows[index];
      const plan = key === "codex" ? codexPlan(snapshot[key]) : undefined;
      // Old values stay visible, dimmed and with their time ("Stand 14:05"), instead of looking current.
      const fresh = limitsFreshness(key, snapshot[key].limitsAt);
      const old = fresh.stale && fresh.at ? t("Stand {time}", { time: fresh.at }) : undefined;
      const note = key === "claude" ? claudeNote : null;
      const none = missing[index];
      const about = [none && (none.detail ?? none.text), note ?? old].filter(Boolean).join(" · ");
      return <section key={key} className={`limits-agent${old ? " stale" : ""}${note ? " noted" : ""}${none ? " blank" : ""}`} aria-label={t("{name} Nutzungslimits", { name }) + (plan ? " · " + plan : "") + (about ? " · " + about : "")} title={about || undefined}>
        <h4>{name}{plan && <> <span className="limits-plan">{plan}</span></>}</h4>
        {old && <small className="limits-age" aria-hidden="true">{fresh.at}</small>}
        {none ? <p className="limits-none"><strong>{none.text}</strong>{none.detail && <small>{none.detail}</small>}</p> : <div className="limits-gauges">
          {limits.map(({ key: id, kind, ...row }) => <LimitGauge key={id} {...row} at={snapshot[key].limitsAt} column={kind && columns.indexOf(kind) + 1} />)}
        </div>}
        {note && <button className="text-button limits-auto-note" aria-label={`${t("Automatik aus")}: ${t("{note}. In den Einstellungen einschalten", { note })}`} onClick={() => openSettingsTab("agents")}>
          <span className="limits-note-long">{note}</span><span className="limits-note-short" aria-hidden="true">{t("Automatik aus")}</span>
        </button>}
      </section>;
    })}
  </div>;
}
