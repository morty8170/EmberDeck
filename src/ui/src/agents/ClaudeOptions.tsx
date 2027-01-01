import "../locales/en-claude-options";
// The options for Claude Code that always apply, each as one switch in plain words: conversations from the terminal and
// the editor shown here, a notice for every answer, their approvals answered here, and the automatic refresh of the
// limits. Each reads and writes the same profile setting or host state wherever it stands, so two places never disagree.
import { useEffect, useRef, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useHour12 } from "../clock/useHour12";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { Toggle } from "../dialogs/controls";
import { highlightLabel } from "../dialogs/searchHit";
import { claudeProbeStatus, limitsFreshness } from "../agentLimits";
import { agentReady, agentSetup } from "../agentStatus";
import { locale, t, tIn } from "../i18n";
import { takeClaudeSwitch } from "./open";

/** "Gespräche hier zeigen": EmberDeck's entries in Claude's own settings (hooks and status line), so conversations from
 * the terminal and the editor show up here. Switching it off takes them out again, with the one for approvals. */
export function ClaudeObservation() {
  const { run, toast } = useDeckActions();
  const enabled = useSnapshot((s) => s.claude.observationEnabled === true);
  const there = useSnapshot((s) => !["missing", "installing", "off"].includes(agentSetup(s.claude) ?? ""));
  const [busy, setBusy] = useState(false), place = useRef<HTMLDivElement>(null);
  // An agent's card led here: shown, marked for a moment and under the keyboard, once the window has found its own place.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (!takeClaudeSwitch()) return;
      highlightLabel(place.current, t("Gespräche hier zeigen"));
      place.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);
  const configure = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await run("claude.observe", { enabled: on });
      if (result) toast(!on
        ? t("Gespräche aus dem Terminal und dem Editor werden nicht mehr gezeigt.")
        : result.preservedStatusLine
          ? t("Eingeschaltet. Gilt, sobald du Claude neu öffnest. Deine eigene Statuszeile bleibt, deshalb kommen von dort keine Limits.")
          : t("Eingeschaltet. Gilt, sobald du Claude neu öffnest."));
    } finally { setBusy(false); }
  };
  return <div ref={place}><Toggle checked={enabled} disabled={busy || (!there && !enabled)} onChange={(on) => void configure(on)} label={t("Gespräche hier zeigen")}
    detail={there || enabled
      ? t("Stand und letzte Antwort erscheinen im KI-Center. EmberDeck trägt sich dafür bei Claude Code ein; Ausschalten nimmt den Eintrag wieder heraus.")
      : t("Geht, sobald Claude Code auf diesem PC ist.")} /></div>;
}

/** Why the two switches below "Gespräche hier zeigen" cannot be used yet. */
const needsObservation = () => t("Geht, sobald „Gespräche hier zeigen“ an ist.");

/** "Bei jeder Antwort melden" (profile setting, default off: only answers after a minute or longer). */
export function ClaudeTurnNoticesToggle() {
  const { update } = useDeckActions();
  const on = useProfile().settings.claudeTurnNotices === true;
  const observing = useSnapshot((s) => s.claude.observationEnabled === true);
  return <Toggle checked={on} disabled={!observing && !on} onChange={(value) => update((p) => { p.settings.claudeTurnNotices = value; })}
    label={t("Bei jeder Antwort melden")}
    detail={observing || on ? t("Aus: nur, wenn Claude länger als eine Minute gebraucht hat. Fragen und Fehler meldet EmberDeck immer.") : needsObservation()} />;
}

/** "Freigaben hier beantworten": off by default; switching it on asks once more and says what it does. Changes Claude's
 * own settings (one entry), so it needs the conversations first. */
export function ExternalApprovalsSetting() {
  const { run, toast } = useDeckActions();
  const enabled = useSnapshot((s) => s.claude.approvalsEnabled === true);
  const observing = useSnapshot((s) => s.claude.observationEnabled === true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // The question opens below the switch: the focus goes to its quiet answer and back to the switch afterwards.
  const box = useRef<HTMLDivElement>(null), stay = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) stay.current?.focus(); }, [asking]);
  const back = () => { setAsking(false); box.current?.querySelector<HTMLInputElement>("input[role=switch]")?.focus(); };
  const apply = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await run("claude.approvals", { enabled: on });
      if (result) toast(on ? t("Freigaben kannst du jetzt hier beantworten. Gilt, sobald du Claude neu öffnest.") : t("Freigaben fragt Claude wieder selbst."));
    } finally { setBusy(false); back(); }
  };
  return <div className="external-approvals-setting" ref={box}>
    <Toggle checked={enabled} disabled={busy || (!observing && !enabled)}
      onChange={(on) => { if (on) setAsking(true); else void apply(false); }}
      label={t("Freigaben hier beantworten")}
      detail={observing || enabled
        ? t("Erlauben oder ablehnen direkt am Display. Das kann dann jeder, der davor steht. Ohne Antwort fragt Claude nach 2\u00a0Minuten selbst.")
        : needsObservation()} />
    {asking && !enabled && <div className="info-box" role="alertdialog" aria-label={t("Freigaben hier beantworten?")}>
      <strong>{t("Freigaben hier beantworten?")}</strong>
      <p>{t("Wer vor dem Display steht, kann damit Befehle und Dateiänderungen von Claude erlauben. EmberDeck trägt sich dafür bei Claude Code ein; Ausschalten nimmt den Eintrag wieder heraus.")}</p>
      <div className="dialog-actions">
        <button ref={stay} className="secondary-button" aria-disabled={busy || undefined} onClick={() => { if (!busy) back(); }}>{t("Abbrechen")}</button>
        <button className="primary-button" aria-disabled={busy || undefined} onClick={() => void apply(true)}>{busy ? <LoaderCircle size={16} className="spin" /> : null}{t("Einschalten")}</button>
      </div>
    </div>}
  </div>;
}

/** "Limits von selbst aktualisieren" (profile setting, default off since 0.26.0): each automatic check is a small request
 * on the person's Claude plan. */
export function ClaudeLimitsAutoToggle() {
  const { update } = useDeckActions();
  const on = useProfile().settings.claudeLimitsAuto === true;
  const blocked = useSnapshot((s) => !!s.claude.limitsBlocked);
  return <Toggle checked={on && !blocked} disabled={blocked} onChange={(value) => update((p) => { p.settings.claudeLimitsAuto = value; })}
    label={t("Limits von selbst aktualisieren")}
    detail={blocked ? undefined : t("Alle 15 Minuten, solange Limits zu sehen sind. Jede Abfrage verbraucht ein wenig von deinem Claude-Abo (etwa 1.600 Tokens).")} />;
}

/** "Zuletzt gelesen um 14:05.", with the day when it was not today; null while the limits were never read. */
export function limitsReadAt(limitsAt: string | undefined, hour12: boolean, now = Date.now()): string | null {
  const { at } = limitsFreshness("claude", limitsAt, hour12, now), day = new Date(limitsAt ?? NaN);
  if (!at) return null;
  return day.toDateString() === new Date(now).toDateString() ? t("Zuletzt gelesen um {time}.", { time: at })
    : t("Zuletzt gelesen am {date} um {time}.", { date: day.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" }), time: at });
}

/** When the Claude limits were read, or why there are none, with "Jetzt aktualisieren" beside it (one check, which costs as
 * much as an automatic one). */
export function ClaudeLimitsStatus() {
  const { run } = useDeckActions();
  const state = useSnapshot((s) => s.claude);
  const [busy, setBusy] = useState(false);
  const read = limitsReadAt(state.limitsAt, useHour12()), reason = claudeProbeStatus(state), working = busy || state.limitsProbing === true;
  const refresh = async () => {
    if (working) return;
    setBusy(true);
    try { await run("agents.refresh"); } finally { setBusy(false); }
  };
  return <div className="claude-limits-line">
    <p className="muted claude-limits-status" role="status">{[reason, read ?? (reason ? null : t("Noch nicht gelesen."))].filter(Boolean).join(" ")}</p>
    {agentReady(state) && !state.limitsBlocked && <button className="text-button" aria-busy={working || undefined} onClick={() => void refresh()}>
      <RefreshCw size={18} aria-hidden="true" className={working ? "spin" : undefined} /><span>{tIn("limits", "Jetzt aktualisieren")}</span></button>}
  </div>;
}
