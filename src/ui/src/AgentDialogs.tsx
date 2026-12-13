import { useEffect, useRef, useState } from "react";
import { approvalArmMs, approvalClickAllowed, isApproving } from "./approvalGuard";
import {
  Bell,
  Bot,
  SlidersVertical,
  Trash2,
  Check,
  FolderOpen,
  LoaderCircle,
  Play,
  RefreshCw,
  ShieldAlert,
  Square,
  TerminalSquare,
} from "lucide-react";
import { useDeckActions, useInbox, useProfile, useSnapshot, useSnapshotOf } from "./DeckContext";
import { ChoiceChips, ChoiceList, Dialog, Toggle } from "./dialogs";
import { AgentBadge, MixerWidget, RateLimit, DiscordWidget, DiscordServerIcon } from "./widgets";
import type { PendingRequest, Widget } from "./types";
import { SourceIcon, SwipeToDelete, relativeTime } from "./NotificationBanner";
import { ConfirmDialog } from "./ConfirmDialog";
import { deleteLater, useHiddenDeletes } from "./pendingDeletes";
import { locale, t } from "./i18n";
import { useDemand } from "./featureHooks";
import { codexContextTokens, limitsFreshness } from "./agentLimits";
import { changePreview, omittedFiles } from "./approvalPreview";
import { isExternalRequest, needsSecondTap, revealHidden, secondTapMs } from "./externalApproval";
import { claudeQuestionsOf, isClaudeQuestion, selectionComplete } from "./claudeQuestions";
import { ClaudeQuestionForm } from "./ClaudeQuestionForm";

export function AgentCenter({ onClose, initialProvider = "codex" }: { onClose: () => void; initialProvider?: "codex" | "claude" }) {
  const { run, toast, update } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("codex", "claude");
  // While the KI-Center is open the host keeps checking the agents (otherwise only on start and "Aktualisieren").
  useDemand("agents");
  const [provider, setProvider] = useState<"codex" | "claude">(initialProvider);
  const [sessionId, setSessionId] = useState("");
  const [cwd, setCwd] = useState(snapshot[initialProvider].sessions[0]?.cwd ?? "");
  const [model, setModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [terminal, setTerminal] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const state = snapshot[provider];
  const session = state.sessions.find((s) => s.id === sessionId);
  const { stale } = limitsFreshness(provider, state.limitsAt, now);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await run(
        provider === "codex" ? "codex.start" : "claude.launch",
        {
          cwd,
          prompt,
          sessionId: sessionId || undefined,
          model: model || undefined,
          terminal: provider === "claude" && terminal && !sessionId ? true : undefined,
        },
      );
      if (result) {
        setSessionId(result);
        setPrompt("");
        toast(
          provider === "codex"
            ? t("Codex-Aufgabe gestartet.")
            : terminal && !sessionId ? t("Claude-Terminal geöffnet.") : t("Claude-Aufgabe gestartet."),
        );
      }
    } finally {
      setBusy(false);
    }
  };
  const configureClaude = async () => {
    setBusy(true);
    try {
      const result = await run("claude.observe", {
        enabled: !state.observationEnabled,
      });
      if (result) toast(state.observationEnabled
        ? t("Claude-Anbindung entfernt.")
        : result.preservedStatusLine
          ? t("Hooks eingerichtet. Bestehende Statuszeile erhalten; Limitdaten müssen dort weitergeleitet werden.")
          : t("Hooks und Statuszeile eingerichtet. Claude-Sitzung neu öffnen oder fortsetzen."));
    } finally { setBusy(false); }
  };
  return (
    <Dialog
      icon={<Bot size={24} />}
      title={t("KI-Center")}
      subtitle={t("Lokale Agenten. Echte Ereignisse. Freigaben bleiben bei dir.")}
      onClose={onClose}
      wide
    >
      <div className="agent-center">
        <div className="agent-sidebar">
          <div className="segmented">
            <button
              className={provider === "codex" ? "active" : ""}
              onClick={() => {
                setProvider("codex");
                setSessionId("");
              }}
            >
              Codex
            </button>
            <button
              className={provider === "claude" ? "active" : ""}
              onClick={() => {
                setProvider("claude");
                setSessionId("");
              }}
            >
              Claude
            </button>
          </div>
          <div className="agent-account">
            <span className="status-dot" />
            <span>{t(state.status)}</span>
            <button
              className="icon-button"
              aria-label={t("Agent-Status aktualisieren")}
              onClick={() =>
                void run(
                  provider === "codex" && state.status !== "Verbunden"
                    ? "codex.connect"
                    : "agents.refresh",
                )
              }
            >
              <RefreshCw size={15} />
            </button>
          </div>
          {provider === "claude" && state.account?.email && (
            <p className="muted">{t("CLI:")}{" "}{state.account.email} · {state.account.planType ?? state.account.type}</p>
          )}
          <button
            className={`new-session ${!sessionId ? "active" : ""}`}
            onClick={() => {
              setSessionId("");
              setPrompt("");
            }}
          >
            <TerminalSquare size={18} />
            {t("Neue Aufgabe")}</button>
          <div className="session-list">
            {[...state.sessions]
              .sort((a, b) => Number(b.owned) - Number(a.owned))
              .map((item) => (
                <button
                  key={item.id}
                  className={sessionId === item.id ? "active" : ""}
                  onClick={() => {
                    setSessionId(item.id);
                    setCwd(item.cwd);
                    setPrompt("");
                  }}
                >
                  <strong>{item.title || t("Ohne Titel")}</strong>
                  <span>{item.cwd}</span>
                  <AgentBadge session={item} />
                </button>
              ))}
          </div>
        </div>
        <div className="agent-main">
          {session ? (
            <>
              <div className="agent-session-header">
                <div>
                  <h3>{session.title}</h3>
                  <span className="muted">{session.cwd}</span>
                </div>
                <AgentBadge session={session} />
              </div>
              <dl className="diagnostic-list">
                <dt>{t("Sitzung")}</dt>
                <dd className="mono">{session.id}</dd>
                <dt>{t("Modell")}</dt>
                <dd>{session.model || t("Vom Agenten nicht gemeldet")}</dd>
                {session.usage && (
                  <>
                    <dt>{t("Letzter Turn")}</dt>
                    <dd>{t("{input} Eingabe · {output} Ausgabe (Tokens)", { input: session.usage.inputTokens.toLocaleString(locale()), output: session.usage.outputTokens.toLocaleString(locale()) })}</dd>
                  </>
                )}
                {session.startedAt && (
                  <>
                    <dt>{t("Sitzungsdauer")}</dt>
                    <dd>
                      {Math.max(
                        0,
                        Math.floor(
                          (now - Date.parse(session.startedAt)) / 60_000,
                        ),
                      )}{" "}
                      {t("Min.")}</dd>
                  </>
                )}
                <dt>{t("Arbeitsschritt")}</dt>
                <dd>{session.step || t("Kein aktiver Schritt")}</dd>
              </dl>
              {session.plan?.length ? (
                <div className="task-plan">
                  <strong>
                    {
                      session.plan.filter((step) => step.status === "completed")
                        .length
                    }{" "}
                    / {session.plan.length} {" "}{t("Schritte abgeschlossen")}</strong>
                  {session.plan.map((step, i) => (
                    <div key={i}>
                      <span
                        className={`status-dot ${step.status === "completed" ? "" : "amber"}`}
                      />
                      {step.step}
                    </div>
                  ))}
                </div>
              ) : null}
              {session.tokenUsage?.modelContextWindow && (
                <p className="info-box">
                  {/* Context use comes from the latest call; the thread total adds up every call and is shown apart. */}
                  {t("Kontextfenster:")}{" "}
                  {codexContextTokens(session.tokenUsage)?.toLocaleString(locale()) ?? "—"}{" "}
                  /{" "}
                  {session.tokenUsage.modelContextWindow.toLocaleString(locale())}{" "}
                  {t("Tokens")}
                  {session.tokenUsage.total?.totalTokens != null && (
                    <small className="muted">{" · "}{t("Thread gesamt: {value} Tokens", { value: session.tokenUsage.total.totalTokens.toLocaleString(locale()) })}</small>
                  )}
                </p>
              )}
              {session.output && (
                <pre className="agent-output">{session.output}</pre>
              )}
              {session.error && <p className="error-box">{t(session.error)}</p>}
              {session.owned &&
                ["starting", "running", "waiting"].includes(session.status) &&
                (provider === "codex" || session.headless) && (
                  <button
                    className="danger-button"
                    onClick={() =>
                      void run(provider === "codex" ? "codex.interrupt" : "claude.interrupt", { sessionId: session.id })
                    }
                  >
                    <Square size={14} />
                    {t("Aufgabe abbrechen")}</button>
                )}
              {provider === "claude" && session.context && (
                <p className="info-box">
                  {t("Kontext:")}{" "}{session.context.usedPercent == null ? t("Nicht verfügbar") : t("{percent} % genutzt", { percent: session.context.usedPercent.toLocaleString(locale(), {maximumFractionDigits: 1}) })}
                  {session.context.size != null && t(" · {value} Tokens Fenstergröße", { value: session.context.size.toLocaleString(locale()) })}
                  {now - Date.parse(session.context.updatedAt) > 180_000 && t(" · veraltet")}
                </p>
              )}
              {provider === "claude" && session.updatedAt && (
                <small className="muted">{t("Letztes Ereignis:")}{" "}{new Date(session.updatedAt).toLocaleString(locale())}</small>
              )}
              {!session.owned && provider === "codex" && (
                <p className="info-box">
                  {t("Gespeicherter Verlauf. Beim Fortsetzen erstellt EmberDeck eine eigene Kopie. Bestehende Desktop- und CLI-Sitzungen bleiben unabhängig.")}</p>
              )}
              {!session.owned && provider === "claude" && (
                <p className="info-box">{t("Beobachtete lokale Sitzung. Freigaben, Rückfragen und Fortsetzung erfolgen direkt in Claude.")}</p>
              )}
            </>
          ) : (
            <>
              <h3>{t("Woran möchtest du arbeiten?")}</h3>
              <p className="muted">
                {provider === "codex"
                  ? t("Verwendet deine bestehende ChatGPT-Anmeldung. Keine API-Abrechnung aktiviert.")
                  : t("Nutzt deine angemeldete Claude-CLI direkt in EmberDeck. Antworten erscheinen hier, Datei- und Befehlsfreigaben kommen als Anfrage aufs Deck.")}
              </p>
            </>
          )}
          {provider === "claude" && !state.observationEnabled && (
            <div className="info-box">
              <p>{t("Status und Meldungen deiner lokalen Claude-Sitzungen (Terminal und Desktop) hier anzeigen.")}</p>
              <button className="secondary-button" disabled={busy} onClick={() => void configureClaude()}>{t("Lokales Claude anbinden")}</button>
            </div>
          )}
          {provider === "claude" && state.observationEnabled && (
            <div className="agent-connected">
              <span className="status-dot" /><span>{t("Lokale Claude-Sitzungen werden angezeigt.")}</span>
              <button className="text-button" disabled={busy} onClick={() => void configureClaude()}>{t("Anbindung entfernen")}</button>
            </div>
          )}
          {provider === "claude" && state.observationEnabled && (
            <Toggle checked={profile.settings.claudeTurnNotices === true}
              onChange={(on) => update((p) => { p.settings.claudeTurnNotices = on; })}
              label={t("Jede Antwort beobachteter Sitzungen melden")}
              detail={t("Sonst nur Antworten nach mindestens einer Minute. Rückfragen und Fehler werden immer gemeldet.")} />
          )}
          {provider === "claude" && state.observationEnabled && <ExternalApprovalsSetting enabled={state.approvalsEnabled === true} />}
            <div className="account-limits">
              <h4>
                {t("Kontolimits")}{" "}
                {state.limitsProbing ? (
                  <span className="muted">{t("· wird abgefragt …")}</span>
                ) : stale && (
                  <span className="muted">
                    {t("· Daten fehlen oder sind veraltet")}</span>
                )}
              </h4>
              <RateLimit
                window={state.limits?.rateLimits?.primary}
                at={state.limitsAt}
                label={provider === "claude" ? t("5 Stunden") : t("Kurzzeit")}
              />
              <RateLimit
                window={state.limits?.rateLimits?.secondary}
                at={state.limitsAt}
                label={t("Woche")}
              />
              <small>
                {t("Kontolimit und Kontextfenster sind getrennte Größen.")}{provider === "claude" && t(" Claude-Limits kommen mit jeder EmberDeck-Sitzung und der Statuszeile; „Aktualisieren“ liest sie über eine Mini-Anfrage der CLI.")}
              </small>
              {provider === "claude" && (
                <Toggle checked={profile.settings.claudeLimitsAuto === true}
                  onChange={(on) => update((p) => { p.settings.claudeLimitsAuto = on; })}
                  label={t("Claude-Limits automatisch aktualisieren")}
                  detail={t("Alle 15 Minuten eine Mini-Anfrage über dein Claude-Abo, solange ein Limits- oder Agent-Widget, die Ansicht Development oder dieses Center offen ist.")} />
              )}
              {state.limitsAt && <p className="muted"><small>{t("Stand:")}{" "}{new Date(state.limitsAt).toLocaleString(locale())}</small></p>}
            </div>
          {provider === "claude" && session?.owned && !session.headless && (
            <p className="info-box">{t("Diese Aufgabe läuft im Claude-Terminal. Folgeaufgaben dort eingeben.")}</p>
          )}
          {!(provider === "claude" && session && (!session.owned || !session.headless)) && <div className="task-compose">
            <label className="field">
              {t("Projektordner")}<div className="input-action">
                <input
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                  placeholder={t("C:\\Projekt")}
                />
                <button
                  className="icon-button"
                  aria-label={t("Projektordner auswählen")}
                  onClick={async () => {
                    const result = await run("project.pick");
                    if (result) setCwd(result);
                  }}
                >
                  <FolderOpen size={18} />
                </button>
              </div>
            </label>
            {provider === "claude" && (
              <ChoiceChips label={t("Modell")} value={model} options={[["", t("Standard")], ["opus", t("Opus")], ["sonnet", t("Sonnet")], ["haiku", t("Haiku")]] as const} onChange={setModel} />
            )}
            {provider === "claude" && !sessionId && (
              <Toggle checked={terminal} onChange={setTerminal} label={t("Stattdessen im Claude-Terminal starten")}
                detail={t("Freie Rückfragen und Anmeldung erfolgen dann im Terminalfenster.")} />
            )}
            {provider === "codex" && (
              <ChoiceChips label={t("Modell")} value={model} options={[["", t("Standard")], ...(state.models ?? []).map((m) => [m.model, m.displayName || m.model] as const)]} onChange={setModel} />
            )}
            <label className="field">
              {sessionId ? t("Nächste Aufgabe") : t("Aufgabe")}
              <textarea
                value={prompt}
                maxLength={100_000}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t("Beschreibe deine Aufgabe …")}
                rows={3}
              />
            </label>
            <div className="button-row">
              <button
                className="primary-button"
                disabled={
                  busy ||
                  !cwd.trim() ||
                  !prompt.trim() ||
                  (session?.owned &&
                    ["starting", "running", "waiting"].includes(session.status))
                }
                onClick={() => void start()}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={17} />
                ) : (
                  <Play size={16} />
                )}{" "}
                {provider === "claude" && terminal && !sessionId
                  ? t("Im Claude-Terminal starten")
                  : provider === "codex" && session && !session.owned
                    ? t("Kopie fortsetzen")
                    : session
                      ? t("Aufgabe senden")
                      : t("Aufgabe starten")}
              </button>
              <button
                className="secondary-button"
                onClick={() => void run("system.keyboard")}
              >
                {t("Tastatur öffnen")}</button>
            </div>
          </div>}
        </div>
      </div>
    </Dialog>
  );
}
type Question = {
  id: string;
  header?: string;
  question: string;
  options?: { label: string; description?: string }[];
  isOther?: boolean;
  isSecret?: boolean;
};
/** What the agent wants, in one line plus the essential detail (command, file, address), from the raw request. */
export function describeRequest(request: PendingRequest): { title: string; detail?: string; reason?: string; where?: string } | null {
  const p = request.payload as Record<string, unknown>;
  const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : undefined;
  // A stale request read back after a restart only carries the host's short summary (commands and paths).
  if (request.stale && typeof p.summary === "string" && Object.keys(p).length === 1)
    return { title: t("Zusammenfassung der früheren Anfrage"), detail: text(p.summary) };
  if (typeof p.tool_name === "string") {
    const input = (p.tool_input ?? {}) as Record<string, unknown>;
    switch (p.tool_name) {
      case "Bash": case "PowerShell": return { title: t("Befehl ausführen"), detail: text(input.command), reason: text(input.description), where: text(p.cwd) };
      case "Write": return { title: t("Datei schreiben"), detail: text(input.file_path) };
      case "Edit": case "MultiEdit": return { title: t("Datei ändern"), detail: text(input.file_path) };
      case "NotebookEdit": return { title: t("Notebook ändern"), detail: text(input.notebook_path) };
      case "WebFetch": return { title: t("Webseite abrufen"), detail: text(input.url) };
      case "WebSearch": return { title: t("Im Web suchen"), detail: text(input.query) };
      // Multiple-choice questions: the questions and options follow in their own part of the dialog.
      case "AskUserQuestion": return { title: t("Claude stellt eine Rückfrage") };
      default: return { title: t("Werkzeug „{tool_name}“ verwenden", { tool_name: p.tool_name }) };
    }
  }
  if (request.method.includes("commandExecution")) {
    const command = Array.isArray(p.command) ? p.command.join(" ") : text(p.command);
    return { title: t("Befehl ausführen"), detail: command, reason: text(p.reason), where: text(p.cwd) };
  }
  if (request.method.includes("fileChange"))
    return { title: t("Dateien ändern"), detail: text(p.grantRoot) ? t("Schreibzugriff auf {grantRoot}", { grantRoot: p.grantRoot }) : undefined, reason: text(p.reason) };
  return null;
}
export function RequestDialog({
  request,
  onClose,
}: {
  request: PendingRequest;
  onClose: () => void;
}) {
  const { run } = useDeckActions();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // Approving buttons are armed after a moment and only count a press that began on them after the dialog opened; the
  // focus starts on "Ablehnen" (or the first neutral choice).
  const [armed, setArmed] = useState(false);
  const pressed = useRef<string | null>(null);
  const neutral = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const arm = window.setTimeout(() => setArmed(true), approvalArmMs);
    const focus = window.setTimeout(() => neutral.current?.focus(), 0);
    return () => { window.clearTimeout(arm); window.clearTimeout(focus); };
  }, []);
  // External Claude sessions (opt-in): "Erlauben" for tools that change something needs a second tap.
  const external = isExternalRequest(request);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const reset = window.setTimeout(() => setConfirming(false), secondTapMs);
    return () => window.clearTimeout(reset);
  }, [confirming]);
  const questions = (request.payload.questions ?? []) as Question[];
  // Claude's multiple-choice questions (AskUserQuestion): chosen labels per question, sent as "selections".
  const claudeAsk = isClaudeQuestion(request);
  const claudeQuestions = claudeQuestionsOf(request);
  const [selections, setSelections] = useState<string[][]>([]);
  const answer = async (choice: string) => {
    if (busy) return;
    setBusy(true);
    const result = await run("request.answer", {
      key: request.key,
      sessionId: request.sessionId,
      connectionId: request.connectionId,
      choice,
      answers: Object.fromEntries(
        Object.entries(answers).map(([key, value]) => [
          key,
          { answers: [value] },
        ]),
      ),
      ...(claudeQuestions && choice === "answer" ? { selections: claudeQuestions.map((_, i) => selections[i] ?? []) } : {}),
    });
    setBusy(false);
    if (result) onClose();
  };
  const choiceLabels: Record<string, string> = {
    accept: request.choices.includes("acceptForSession") ? t("Einmalig erlauben") : t("Erlauben"),
    acceptForSession: t("Für diese Sitzung erlauben"),
    decline: t("Ablehnen"),
    cancel: t("Abbrechen"),
    answer: t("Antwort senden"),
    terminal: t("Im Terminal beantworten"),
  };
  const summary = describeRequest(request);
  // Invisible and direction-changing characters are shown as markers instead of hiding or reordering the command.
  const detail = summary?.detail ? revealHidden(summary.detail) : null;
  const reason = summary?.reason ? revealHidden(summary.reason) : null;
  const preview = changePreview(request);
  const omitted = omittedFiles(request);
  return (
    <Dialog
      title={
        questions.length || claudeAsk
          ? t("Der Agent braucht deine Antwort")
          : t("Deine Freigabe ist gefragt")
      }
      subtitle={`${request.agent} · ${request.project || t("Projekt nicht gemeldet")}`}
      onClose={onClose}
      className="approval-dialog"
      backdropClassName="approval-backdrop"
    >
      <div className="approval-heading">
        <ShieldAlert size={27} />
        <div>
          <strong>{request.agent}</strong>
          <span className="mono">{t("Sitzung")}{" "}{request.sessionId}</span>
          <span>{request.method}</span>
        </div>
      </div>
      {external && <ExternalApprovalNote request={request} />}
      {summary && <div className="approval-summary">
        <span className="approval-action">{summary.title}</span>
        {detail && <code>{detail.text}</code>}
        {reason && <p>{reason.text}</p>}
        {(detail?.hidden || reason?.hidden) && <p className="error-box">{t("Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.")}</p>}
        {summary.where && <small>{t("in")}{" "}{summary.where}</small>}
      </div>}
      {(preview.length > 0 || omitted > 0) && (
        <div className="approval-diff" aria-label={t("Änderungsvorschau")}>
          {preview.map((f, i) => (
            <div key={i} className="approval-diff-file">
              <strong className="mono">{f.path ?? t("Datei ohne Pfadangabe")}</strong>
              {f.noPreview ? <small className="muted">{t("Keine Vorschau – Inhalt nur in den Details")}</small> : <pre>
                {f.lines.map((line, j) => (
                  <span key={j} className={`diff-${line.kind}`}>{line.kind === "add" ? "+ " : line.kind === "del" ? "- " : "  "}{line.text}{"\n"}</span>
                ))}
              </pre>}
              {f.more > 0 && <small className="muted">{t("… {n} weitere Zeilen in den Details", { n: f.more })}</small>}
            </div>
          ))}
          {omitted > 0 && <p className="approval-diff-more">{omitted === 1 ? t("… 1 weitere Datei, nur in den Details") : t("… {n} weitere Dateien, nur in den Details", { n: omitted })}</p>}
        </div>
      )}
      {request.stale ? (
        <p className="error-box">
          {t("Diese Anfrage ist veraltet. Im ursprünglichen Agenten prüfen. Es wurde keine automatische Zustimmung erteilt.")}</p>
      ) : null}
      {questions.map((q) => (
        <label className="field question" key={q.id}>
          <strong>{q.header}</strong>
          {q.question}
          {q.options && (
            <div className="question-options">
              {q.options.map((option) => (
                <button
                  type="button"
                  className={answers[q.id] === option.label ? "active" : ""}
                  key={option.label}
                  onClick={() =>
                    setAnswers({ ...answers, [q.id]: option.label })
                  }
                >
                  <strong>{option.label}</strong>
                  <span>{option.description}</span>
                </button>
              ))}
            </div>
          )}
          <input
            type={q.isSecret ? "password" : "text"}
            placeholder={t("Eigene Antwort eingeben")}
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
          />
        </label>
      ))}
      {claudeQuestions && (
        <ClaudeQuestionForm questions={claudeQuestions} selections={selections} onChange={setSelections} disabled={busy || request.stale} />
      )}
      {claudeAsk && !request.stale && (
        <p className="muted">
          {!claudeQuestions
            ? t("Diese Rückfrage lässt sich hier nicht vollständig anzeigen.")
            : request.choices.includes("terminal")
              ? t("Eine eigene Antwort ist nur im Terminal oder in der IDE möglich.")
              : t("Eine eigene Antwort ist hier nicht möglich. „Ablehnen“ meldet Claude, dass die Rückfrage unbeantwortet bleibt.")}</p>
      )}
      {request.method === "mcpServer/elicitation/request" && (
        <p className="info-box">
          {t("Diese MCP-Anfrage benötigt eine Oberfläche, die das angeforderte Formular oder die Verifikation unterstützt. Hier sind nur Ablehnen und Abbrechen verfügbar.")}</p>
      )}
      <details open={(!questions.length && !summary) || omitted > 0 || preview.some((f) => f.noPreview)}>
        <summary>{t("Genaue Aktion und betroffene Daten")}</summary>
        <pre className="request-payload">
          {JSON.stringify(request.payload, null, 2)}
        </pre>
      </details>
      <div className="dialog-actions">
        {request.choices.map((choice) => (
          <button
            key={choice}
            ref={choice === request.choices.find((c) => !isApproving(c)) ? neutral : undefined}
            disabled={
              busy ||
              request.stale ||
              (choice === "answer" &&
                (questions.some((q) => !answers[q.id]?.trim()) ||
                  (claudeAsk && !(claudeQuestions && selectionComplete(claudeQuestions, selections)))))
            }
            className={`${
              choice === "accept" || choice === "answer"
                ? "primary-button"
                : choice === "decline"
                  ? "danger-button"
                  : "secondary-button"
            }${isApproving(choice) ? " approval-arming" : ""}`}
            data-armed={isApproving(choice) ? armed : undefined}
            aria-disabled={isApproving(choice) && !armed ? true : undefined}
            onPointerDown={() => { pressed.current = choice; }}
            onClick={(event) => {
              // A click from a pointer reports detail > 0; keyboard activation reports 0.
              if (!approvalClickAllowed(choice, armed, pressed.current, event.detail > 0)) return;
              if (choice === "accept" && needsSecondTap(request) && !confirming) { setConfirming(true); return; }
              void answer(choice);
            }}
          >
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : choice === "accept" ? (
              <Check size={16} />
            ) : null}
            {choice === "accept" && confirming ? t("Wirklich erlauben?") : choiceLabels[choice] ?? choice}
          </button>
        ))}
      </div>
      <button className="text-button" onClick={onClose}>
        {t("Später entscheiden")}</button>
      <p className="muted">
        {t("Bei Verbindungsverlust oder fehlender Antwort erfolgt keine automatische Zustimmung.")}</p>
    </Dialog>
  );
}
export function NotificationCenterDialog({
  onClose,
  onRequest,
}: {
  onClose: () => void;
  onRequest: (key: string) => void;
}) {
  const { notifications, requests } = useInbox();
  const { run, update, toast } = useDeckActions();
  const profile = useProfile();
  const [askAll, setAskAll] = useState(false);
  const hidden = useHiddenDeletes();
  const shown = notifications.filter((item) => !hidden.has(item.id));
  const removeOne = (id: string) => {
    const undo = deleteLater(id, () => void run("notifications.delete", { id }));
    toast(t("Mitteilung gelöscht."), { label: t("Rückgängig"), run: undo });
  };
  useEffect(() => {
    void run("notifications.read");
  }, [run]);
  return (
    <Dialog
      icon={<Bell size={24} />}
      title={t("Mitteilungen")}
      subtitle={t("Alles Wichtige an einem Ort.")}
      onClose={onClose}
    >
      <label className="toggle-row">
        <span>{t("Nicht stören")}</span>
        <input
          type="checkbox"
          role="switch"
          checked={profile.settings.dnd}
          onChange={(e) =>
            update((p) => {
              p.settings.dnd = e.target.checked;
            })
          }
        />
      </label>
      {requests.length > 0 && (
        <>
          <h3>{t("Offene Anfragen")}</h3>
          {requests.map((request) => (
            <button
              className={`notification-item ${request.stale ? "stale" : ""}`}
              key={request.key}
              onClick={() => onRequest(request.key)}
            >
              <ShieldAlert size={20} />
              <span>
                <strong>
                  {request.agent} ·{" "}
                  {request.stale ? t("Veraltet") : t("Wartet auf dich")}
                </strong>
                <small>{request.project}</small>
                <small className="mono">{request.sessionId}</small>
              </span>
            </button>
          ))}
          {requests.some((r) => r.stale) && (
            <button
              className="text-button"
              onClick={() => void run("requests.dismissStale")}
            >
              {t("Veraltete Hinweise entfernen")}</button>
          )}
        </>
      )}
      <div className="notification-tools"><h3>{t("Verlauf")}</h3>{shown.length > 0 &&
        <button className="secondary-button" onClick={() => setAskAll(true)}><Trash2 size={18}/>{t("Alle löschen")}</button>}</div>
      {/* All at once cannot be taken back: ask. A single one goes at once and can be taken back (DESIGN_SYSTEM.md). */}
      {askAll && <ConfirmDialog title={t("Alle Mitteilungen löschen?")} detail={t("Der ganze Verlauf wird gelöscht und lässt sich nicht zurückholen.")}
        label={t("Alle löschen")} onCancel={() => setAskAll(false)} onConfirm={() => { setAskAll(false); void run("notifications.delete"); }} />}
      {shown.length === 0 ? (
        <div className="empty-state">
          <Bell size={32} />
          <strong>{t("Noch keine Mitteilungen")}</strong>
          <span>{t("Neue Ereignisse erscheinen hier.")}</span>
        </div>
      ) : (
        <div className="notification-stack">
          <p className="muted swipe-hint"><small>{t("Nach rechts wischen zum Löschen.")}</small></p>
          {shown.map((item) => (
            <SwipeToDelete key={item.id} label={t(item.title)} onDelete={() => removeOne(item.id)}>
              <article className={`notification-card ${item.priority === "high" ? "important" : ""}`}>
                <SourceIcon source={item.source} />
                <div className="banner-text">
                  <div className="banner-meta">
                    <span>{t(item.source)}</span>
                    {item.priority === "high" && <span className="banner-flag">{t("Wichtig")}</span>}
                    <time dateTime={item.time} title={new Date(item.time).toLocaleString(locale())}>{relativeTime(item.time)}</time>
                  </div>
                  <strong>{t(item.title)}</strong>
                  {item.message && <p>{t(item.message)}</p>}
                </div>
                <button className="icon-button" data-no-swipe aria-label={item.title + t(" löschen")} onClick={() => removeOne(item.id)}><Trash2 size={20}/></button>
              </article>
            </SwipeToDelete>
          ))}
        </div>
      )}
    </Dialog>
  );
}
export function AudioDialog({ onClose, selection }: { onClose: () => void; selection?: Widget }) {
  const [everything, setEverything] = useState(false);
  return (
    <Dialog
      icon={<SlidersVertical size={24} />}
      title={t("Dein Audiomixer")}
      subtitle={t("Lautstärke je Programm, Ausgabegerät und Mikrofon.")}
      onClose={onClose}
      wide
    >
      <MixerWidget devices selection={everything ? undefined : selection} />
      {selection && <button className="text-button mixer-all-toggle" aria-pressed={everything} onClick={() => setEverything((v) => !v)}>
        {everything ? t("Nur die Auswahl des Widgets zeigen") : t("Alle Apps zeigen")}</button>}
    </Dialog>
  );
}
/** Window event: a Discord window was laid over the dashboard (true) or put back (false); the app shows "Stream
 * zurücklegen" in the free menu bar area meanwhile. */
export const streamMovedEvent = "emberdeck:discord-stream";
/** Physical pixels at the bottom of the dashboard that a stream window laid over it leaves free (the menu bar). */
function menuBarReserve() {
  const dock = document.querySelector<HTMLElement>(".deck-dock");
  if (!dock) return 0;
  return Math.ceil((window.innerHeight - dock.getBoundingClientRect().top + 8) * window.devicePixelRatio);
}
export function DiscordDialog({ onClose, stream = false }: { onClose: () => void; stream?: boolean }) {
  const { run, toast } = useDeckActions();
  const profile = useProfile();
  const monitors = useSnapshot((s) => s.monitors);
  const [windows, setWindows] = useState<
    { id: string; title: string; process: string; minimized?: boolean; moved?: boolean }[]
  >([]);
  const [monitorId, setMonitorId] = useState(
    profile.settings.displayId || monitors[0]?.id || "",
  );
  const [busy, setBusy] = useState("");
  const load = () =>
    void run("discord.windows").then((result) =>
      setWindows(result ?? []),
    );
  useEffect(load, []);
  // While the list is open, new pop-out windows appear without pressing "Fenster aktualisieren".
  useEffect(() => { const timer = window.setInterval(load, 3000); return () => window.clearInterval(timer); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const move = async (id: string) => {
    setBusy(id);
    try {
      const result = await run("discord.move", { id, monitorId, reserveBottom: menuBarReserve() });
      if (!result) return;
      if (result.onDashboard) { window.dispatchEvent(new CustomEvent(streamMovedEvent, { detail: true })); onClose(); }
      else toast(t("Fenster liegt jetzt auf dem gewählten Monitor."));
    } finally { setBusy(""); load(); }
  };
  const restore = async () => { await run("discord.restore"); window.dispatchEvent(new CustomEvent(streamMovedEvent, { detail: false })); load(); };
  return (
    <Dialog
      icon={<DiscordServerIcon />}
      title={stream ? t("Stream aufs Panel holen") : t("Discord auf deinem Deck")}
      subtitle={stream ? t("Pop-out-Fenster von Discord auf einen Monitor legen") : t("Native Fensterübernahme · experimentell")}
      onClose={onClose}
    >
      {!stream && <DiscordWidget expanded/>}
      <details className="discord-window-tools" open={stream}><summary>{t("Streamfenster auf einen Monitor legen")}</summary>
      <ol className="discord-stream-steps">
        <li>{t("In Discord den Stream öffnen und oben rechts „Pop-out“ wählen.")}</li>
        <li>{t("Hier das neue Fenster antippen. Auf dem Dashboard-Monitor liegt es über EmberDeck, die Menüleiste bleibt frei.")}</li>
        <li>{t("„Stream zurücklegen“ bringt es an seinen alten Platz.")}</li>
      </ol>
      <ChoiceList label={t("Zielmonitor")} value={monitorId}
        options={monitors.map((m) => ({ value: m.id, label: m.deviceName.replace(/^.*DISPLAY/i, "Display "), detail: `${m.width} × ${m.height}${m.primary ? t(" · Hauptmonitor") : ""}${m.id === profile.settings.displayId ? t(" · Dashboard") : ""}` }))}
        onChange={setMonitorId} />
      <div className="discord-windows">
        {windows.map((window) => (
          <button
            className="notification-item"
            key={window.id}
            disabled={!!busy}
            onClick={() => void move(window.id)}
          >
            {busy === window.id ? <LoaderCircle className="spin" size={20} /> : <MonitorIcon />}
            <span>
              <strong>{window.title}</strong>
              <small>{window.moved ? t("Verschoben") : window.minimized ? t("Minimiert · wird wiederhergestellt") : t("Auf Zielmonitor anzeigen")}</small>
            </span>
          </button>
        ))}
        {windows.length === 0 && (
          <p className="muted">{t("Kein Discord-Fenster offen. In Discord einen Stream öffnen und „Pop-out“ wählen; das Fenster erscheint dann hier.")}</p>
        )}
      </div>
      <button className="secondary-button" onClick={() => void restore()}>
        <RefreshCw size={16} />{t("Stream zurücklegen")}</button>
      <p className="muted">
        {t("EmberDeck verschiebt nur Fenster und liest keine Discord-Nutzertokens. Die Fensterübernahme kann den Fokus eines Spiels verändern.")}</p></details>
    </Dialog>
  );
}
/** "Stream zurücklegen" in the free menu bar area while a Discord window lies over the dashboard. */
export function StreamReturnButton() {
  const { run } = useDeckActions();
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setMoved(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(streamMovedEvent, on);
    return () => window.removeEventListener(streamMovedEvent, on);
  }, []);
  if (!moved) return null;
  return <button className="stream-return" onClick={() => void run("discord.restore").finally(() => setMoved(false))}>
    <DiscordServerIcon size={18} />{t("Stream zurücklegen")}</button>;
}
function MonitorIcon() {
  return <TerminalSquare size={20} />;
}

/** What an approval of an external Claude session (terminal, IDE) is about: session, project, and what happens without
 * a decision. Only one-time decisions; nothing is remembered for later. */
function ExternalApprovalNote({ request }: { request: PendingRequest }) {
  const title = typeof request.payload.session_title === "string" && request.payload.session_title.trim() ? revealHidden(request.payload.session_title).text : null;
  const cwd = typeof request.payload.cwd === "string" ? request.payload.cwd : request.project;
  return <div className="info-box approval-external" role="note">
    <strong>{t("Externe Claude-Sitzung (Terminal oder IDE)")}</strong>
    {title && <span>{t("Sitzung: {title}", { title })}</span>}
    <span className="mono">{t("Projekt: {path}", { path: cwd || t("Projekt nicht gemeldet") })}</span>
    <small>{t("Nur einmalig. Ohne Entscheidung innerhalb von 2 Minuten, nach einer Entscheidung im Terminal oder wenn EmberDeck schließt, fragt Claude selbst.")}</small>
  </div>;
}

/** "Freigaben externer Claude-Sitzungen am Panel beantworten": off by default; switching it on asks once more and says
 * what it does. Changes Claude's own settings (one PermissionRequest hook), like the observation itself. */
function ExternalApprovalsSetting({ enabled }: { enabled: boolean }) {
  const { run, toast } = useDeckActions();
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
    <Toggle checked={enabled} disabled={busy}
      onChange={(on) => { if (on) setAsking(true); else void apply(false); }}
      label={t("Freigaben externer Claude-Sitzungen am Panel beantworten")}
      detail={t("Standardmäßig aus. Claude im Terminal oder in der IDE fragt dann hier: einmalig erlauben oder ablehnen. Ohne Entscheidung fragt Claude nach 2 Minuten selbst.")} />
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
