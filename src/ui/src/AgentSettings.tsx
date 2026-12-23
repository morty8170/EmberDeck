// The AI options that always apply, shown in the KI-Center and in the settings ("KI-Agenten"): the local Claude
// connection, a notice for every answer, approvals of external Claude sessions and the automatic refresh of the Claude
// limits. Both places render these same controls, which read and write the same profile setting or host state, so they
// never disagree. Codex has no options of its own (it uses the ChatGPT sign-in).
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "./DeckContext";
import { Toggle } from "./dialogs/controls";
import { claudeLimitsNote, claudeProbeStatus } from "./agentLimits";
import { useDemand } from "./featureHooks";
import { t } from "./i18n";
import { ServiceState } from "./ServiceStatus";
import { codexConnected } from "./agentStatus";

/** "Lokales Claude anbinden": hooks and status line in Claude's own settings, so terminal and desktop sessions show up
 * here. Removing it also removes the approval hook. */
export function ClaudeObservation() {
  const { run, toast } = useDeckActions();
  const enabled = useSnapshot((s) => s.claude.observationEnabled === true);
  const [busy, setBusy] = useState(false);
  const configure = async () => {
    setBusy(true);
    try {
      const result = await run("claude.observe", { enabled: !enabled });
      if (result) toast(enabled
        ? t("Claude-Anbindung entfernt.")
        : result.preservedStatusLine
          ? t("Hooks eingerichtet. Bestehende Statuszeile erhalten; Limitdaten müssen dort weitergeleitet werden.")
          : t("Hooks und Statuszeile eingerichtet. Claude-Sitzung neu öffnen oder fortsetzen."));
    } finally { setBusy(false); }
  };
  return enabled
    ? <div className="agent-connected">
      <span className="status-dot" /><span>{t("Lokale Claude-Sitzungen werden angezeigt.")}</span>
      <button className="text-button" disabled={busy} onClick={() => void configure()}>{t("Anbindung entfernen")}</button>
    </div>
    : <div className="info-box">
      <p>{t("Status und Meldungen deiner lokalen Claude-Sitzungen (Terminal und Desktop) hier anzeigen.")}</p>
      {/* The label in a span: the settings search finds and marks controls by their text. */}
      <button className="secondary-button" disabled={busy} onClick={() => void configure()}><span>{t("Lokales Claude anbinden")}</span></button>
    </div>;
}

/** "Jede Antwort beobachteter Sitzungen melden" (profile setting, default off: only answers after a minute or longer). */
export function ClaudeTurnNoticesToggle() {
  const { update } = useDeckActions();
  const on = useProfile().settings.claudeTurnNotices === true;
  return <Toggle checked={on} onChange={(value) => update((p) => { p.settings.claudeTurnNotices = value; })}
    label={t("Jede Antwort beobachteter Sitzungen melden")}
    detail={t("Sonst nur Antworten nach mindestens einer Minute. Rückfragen und Fehler werden immer gemeldet.")} />;
}

/** "Claude-Limits automatisch aktualisieren" (profile setting, default off since 0.26.0): each automatic probe is a small
 * request on the person's Claude plan. */
export function ClaudeLimitsAutoToggle() {
  const { update } = useDeckActions();
  const on = useProfile().settings.claudeLimitsAuto === true;
  const blocked = useSnapshot((s) => !!s.claude.limitsBlocked);
  return <Toggle checked={on && !blocked} disabled={blocked} onChange={(value) => update((p) => { p.settings.claudeLimitsAuto = value; })}
    label={t("Claude-Limits automatisch aktualisieren")}
    detail={blocked ? undefined : t("Alle 15 Minuten eine Mini-Anfrage über dein Claude-Abo (etwa 1.600 Tokens), solange ein Limits- oder Agent-Widget, Development, KI-Agenten oder das KI-Center offen ist. Aus: „Aktualisieren“ im KI-Center liest die Limits einmal.")} />;
}

/** "Stand 14:05 · automatische Aktualisierung aus" while the automatic refresh of the Claude limits is off. */
export function ClaudeLimitsStatus() {
  const auto = useProfile().settings.claudeLimitsAuto === true;
  const state = useSnapshot((s) => s.claude);
  const note = claudeProbeStatus(state) ?? claudeLimitsNote(state.limitsAt, auto);
  return note ? <p className="muted claude-limits-status" role="status"><small>{note}</small></p> : null;
}

/** "Freigaben externer Claude-Sitzungen am Panel beantworten": off by default; switching it on asks once more and says
 * what it does. Changes Claude's own settings (one PermissionRequest hook), so it needs the local connection first. */
export function ExternalApprovalsSetting() {
  const { run, toast } = useDeckActions();
  const enabled = useSnapshot((s) => s.claude.approvalsEnabled === true);
  const observing = useSnapshot((s) => s.claude.observationEnabled === true);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const apply = async (on: boolean) => {
    setBusy(true);
    try {
      const result = await run("claude.approvals", { enabled: on });
      if (result) toast(on ? t("Freigaben externer Claude-Sitzungen eingeschaltet. Gilt für neu gestartete Claude-Sitzungen.") : t("Freigaben externer Claude-Sitzungen ausgeschaltet."));
    } finally { setBusy(false); setAsking(false); }
  };
  return <div className="external-approvals-setting">
    <Toggle checked={enabled} disabled={busy || (!observing && !enabled)}
      onChange={(on) => { if (on) setAsking(true); else void apply(false); }}
      label={t("Freigaben externer Claude-Sitzungen am Panel beantworten")}
      detail={observing || enabled
        ? t("Standardmäßig aus. Claude im Terminal oder in der IDE fragt dann hier: einmalig erlauben oder ablehnen. Ohne Entscheidung fragt Claude nach 2 Minuten selbst.")
        : t("Braucht zuerst „Lokales Claude anbinden“.")} />
    {asking && !enabled && <div className="info-box" role="alertdialog" aria-label={t("Freigaben externer Claude-Sitzungen einschalten?")}>
      <strong>{t("Freigaben externer Claude-Sitzungen einschalten?")}</strong>
      <p>{t("Wer am Panel steht, kann damit Befehle und Dateiänderungen deiner Claude-Sitzungen erlauben. EmberDeck trägt dafür einen Hook in deine Claude-Einstellungen ein; „Anbindung entfernen“ nimmt ihn wieder heraus.")}</p>
      <div className="dialog-actions">
        <button className="secondary-button" disabled={busy} onClick={() => setAsking(false)}>{t("Abbrechen")}</button>
        <button className="primary-button" disabled={busy} onClick={() => void apply(true)}>{busy ? <LoaderCircle size={16} className="spin" /> : null}{t("Einschalten")}</button>
      </div>
    </div>}
  </div>;
}

/** Settings → "KI-Agenten": the same controls as the KI-Center, so they can be found without starting a task. */
export function AgentSettings() {
  const status = useSnapshot((s) => s.claude.status);
  const codex = useSnapshot((s) => s.codex.status);
  // The app server also runs without a sign-in; tasks need the ChatGPT account (CodexAdapter), so only that counts as connected.
  const codexAccount = useSnapshot((s) => s.codex.account?.type === "chatgpt");
  const codexLost = useSnapshot((s) => !!s.codex.connectionId && s.codex.status === "Nicht verbunden");
  const signedIn = useSnapshot((s) => !!s.claude.auth?.loggedIn);
  const blocked = useSnapshot((s) => !!s.claude.limitsBlocked);
  useDemand("agents", useProfile().settings.claudeLimitsAuto === true && !blocked);
  return <section className="agent-preferences">
    <p className="muted">{t("Aufgaben startest du im KI-Center. Änderungen hier gelten auch dort.")}</p>
    <div className="agent-connection">
      <header><h3>Codex</h3><ServiceState ok={codexConnected(codex) && codexAccount} failed={codexLost}>{codexConnected(codex) && !codexAccount ? t("Ohne ChatGPT-Anmeldung") : t(codex)}</ServiceState></header>
      <p className="muted">{t("Codex nutzt deine bestehende ChatGPT-Anmeldung.")}</p>
    </div>
    <div className="agent-connection">
      <header><h3>Claude Code</h3><ServiceState ok={signedIn || status === "Verbunden"}>{t(status)}</ServiceState></header>
      <ClaudeObservation />
      <ClaudeTurnNoticesToggle />
      <ExternalApprovalsSetting />
      <ClaudeLimitsAutoToggle />
      <ClaudeLimitsStatus />
    </div>
  </section>;
}
