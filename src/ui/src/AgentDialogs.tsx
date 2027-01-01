import { useEffect, useRef, useState } from "react";
import { approvalArmMs, approvalClickAllowed, isApproving } from "./approvalGuard";
import { useShape } from "./armed";
import {
  Bell,
  SlidersVertical,
  Trash2,
  Check,
  LoaderCircle,
  ShieldAlert,
} from "lucide-react";
import { useDeckActions, useInbox, useProfile } from "./DeckContext";
import { Dialog } from "./dialogs";
import { DiscordServerIcon } from "./widgets";
import { LargeMixer } from "./widgets/Audio";
import type { PendingRequest, Widget } from "./types";
import { SourceIcon, SwipeToDelete, relativeTime } from "./NotificationBanner";
import { ConfirmDialog } from "./ConfirmDialog";
import { calmRow, useCalmRows } from "./calmRows";
import { deleteLater, useHiddenDeletes } from "./pendingDeletes";
import { ErrorBoundary } from "./ErrorBoundary";
import { evenRow } from "./evenRow";
import { locale, t } from "./i18n";
import { changePreview, omittedFiles } from "./approvalPreview";
import { isExternalRequest, needsSecondTap, revealHidden, secondTapMs } from "./externalApproval";
import { claudeQuestionsOf, isClaudeQuestion, selectionComplete } from "./claudeQuestions";
import { ClaudeQuestionForm } from "./ClaudeQuestionForm";
import { showsRequest } from "./agents/open";
import { SeeInCenter } from "./agents/SeeInCenter";
import { agentIcon } from "./development/icons";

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
  // A request read back after a restart only carries the host's short summary (commands and paths).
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
  // Approving buttons are armed after a moment and only count a press that began on them after the dialog opened; a panel
  // that is turned moves them, so they are armed anew (armed.ts). The focus starts on "Ablehnen" (or the first neutral choice).
  const [armed, setArmed] = useState(false), shape = useShape();
  const pressed = useRef<string | null>(null);
  const neutral = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const focus = window.setTimeout(() => neutral.current?.focus(), 0);
    return () => window.clearTimeout(focus);
  }, []);
  useEffect(() => {
    setArmed(false);
    setConfirming(false);
    pressed.current = null;
    const arm = window.setTimeout(() => setArmed(true), approvalArmMs);
    return () => window.clearTimeout(arm);
  }, [shape]);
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
  const Sign = agentIcon[request.agent === "Codex" ? "codex" : "claude"];
  return (
    <Dialog
      icon={questions.length || claudeAsk ? <Sign size={24} /> : <ShieldAlert size={24} />}
      title={
        request.stale ? t("Ausgang unklar") : questions.length || claudeAsk
          ? t("Der Agent braucht deine Antwort")
          : t("Deine Freigabe ist gefragt")
      }
      subtitle={`${request.agent} · ${request.project || t("Projekt nicht gemeldet")}`}
      onClose={onClose}
      className="approval-dialog"
      backdropClassName="approval-backdrop"
    >
      {/* (Two parts for its layout alone, styles/agents.css: on a low wide screen the answers stand beside what is asked.) */}
      <div className="approval-asks">
      <div className="approval-heading">
        <span className="approval-sign" aria-hidden="true"><Sign size={24} /></span>
        <div>
          <strong>{request.agent}</strong>
          <span className="mono">{t("Sitzung")}{" "}{request.sessionId}</span>
          <span>{request.method}</span>
          {/* (An extra: whatever happens to it, the dialog stays.) */}
          <ErrorBoundary fallback={() => null}><SeeInCenter request={request} disabled={busy} onLeave={onClose} /></ErrorBoundary>
        </div>
      </div>
      {external && <ExternalApprovalNote request={request} />}
      {summary && <div className="approval-summary">
        <span className="approval-action"><ShieldAlert aria-hidden="true" />{summary.title}</span>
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
          {t("Der Ausgang ist unklar: Die Antwort kam vielleicht nicht an, oder EmberDeck wurde neu gestartet. Bitte im Agenten prüfen. Nichts wurde automatisch erlaubt.")}</p>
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
      </div>
      <div className="approval-answers">
      {/* Nobody waits for an answer to an unclear request any more: no buttons that lead nowhere. */}
      {request.stale ? <div className="dialog-actions"><button className="secondary-button" autoFocus onClick={onClose}>{t("Schließen")}</button></div> : <>
      <div className="dialog-actions even-row" style={evenRow(request.choices.map((choice) => choiceLabels[choice] ?? choice))}>
        {request.choices.map((choice) => (
          <button
            key={choice}
            ref={choice === request.choices.find((c) => !isApproving(c)) ? neutral : undefined}
            disabled={
              busy ||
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
        {t("Bei Verbindungsverlust oder fehlender Antwort erfolgt keine automatische Zustimmung.")}</p></>}
      </div>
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
  // Entries the host takes away while the list is open fold away calmly (calmRows.ts); it is told when the list opens and
  // closes (shell/useHostEvents.ts, useReadNotices).
  const asked = useCalmRows(requests, (request) => request.key);
  const shown = useCalmRows(notifications, (item) => item.id).filter(({ item }) => !hidden.has(item.id));
  const count = shown.filter((row) => !row.going).length;
  const removeOne = (id: string) => {
    const undo = deleteLater(id, () => void run("notifications.delete", { id }));
    toast(t("Meldung gelöscht."), { label: t("Rückgängig"), run: undo });
  };
  return (
    <Dialog
      icon={<Bell size={24} />}
      title={t("Meldungen")}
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
      {asked.length > 0 && (
        <>
          <h3 className={calmRow(asked.every((row) => row.going))}>{t("Offene Anfragen")}</h3>
          <div className="notification-requests">{asked.map(({ item: request, going }) => (
            <div className={calmRow(going)} key={request.key}>
            <button
              className="notification-item"
              {...showsRequest(request.key)}
              onClick={() => onRequest(request.key)}
            >
              <ShieldAlert size={20} />
              <span>
                <strong>
                  {request.agent} ·{" "}
                  {request.stale ? t("Ausgang unklar") : t("Wartet auf dich")}
                </strong>
                <small>{request.project}</small>
                <small className="mono">{request.sessionId}</small>
              </span>
            </button>
            </div>
          ))}</div>
          {asked.some(({ item }) => item.stale) && (
            <div className={calmRow(!asked.some(({ item, going }) => item.stale && !going))}>
              <p className="muted"><small>{t("Bei „Ausgang unklar“ weiß EmberDeck nicht, was aus der Anfrage wurde. Bitte im Agenten prüfen. Der Eintrag verschwindet bald von selbst.")}</small></p>
              <button className="text-button" onClick={() => void run("requests.dismissStale")}>{t("Jetzt entfernen")}</button>
            </div>
          )}
        </>
      )}
      <div className="notification-tools"><h3>{t("Verlauf")}{count > 0 && <span className="feed-count"> {count}</span>}</h3>{count > 0 &&
        <button className="secondary-button" onClick={() => setAskAll(true)}><Trash2 size={18}/>{t("Alle löschen")}</button>}</div>
      {/* All at once cannot be taken back: ask. A single one goes at once and can be taken back (DESIGN_SYSTEM.md). */}
      {askAll && <ConfirmDialog title={t("Alle Meldungen löschen?")} detail={t("Der ganze Verlauf wird gelöscht und lässt sich nicht zurückholen.")}
        label={t("Alle löschen")} onCancel={() => setAskAll(false)} onConfirm={() => { setAskAll(false); void run("notifications.delete"); }} />}
      {shown.length === 0 ? (
        <div className="empty-state">
          <Bell size={32} />
          <strong>{t("Noch keine Meldungen")}</strong>
          <span>{t("Neue Ereignisse erscheinen hier.")}</span>
        </div>
      ) : (
        <div className="notification-stack">
          <p className="muted swipe-hint"><small>{t("Nach rechts wischen zum Löschen.")}</small></p>
          {shown.map(({ item, going }) => (
            <SwipeToDelete key={item.id} label={t(item.title)} className={calmRow(going)} onDelete={() => removeOne(item.id)}>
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
/** The large mixer; `selection`: the mixer card whose choice of programs it shows. */
export function AudioDialog({ onClose, selection }: { onClose: () => void; selection?: Widget }) {
  return (
    <Dialog
      icon={<SlidersVertical size={24} />}
      title={t("Audiomixer")}
      onClose={onClose}
      wide
    >
      <LargeMixer selection={selection} />
    </Dialog>
  );
}
/** Window event: a Discord window was laid over the dashboard (true) or put back (false); the app shows "Stream
 * zurücklegen" in the free menu bar area meanwhile. */
export const streamMovedEvent = "emberdeck:discord-stream";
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
