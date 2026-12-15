// The agents' card on a phone or tablet that holds the right "KI-Freigaben" (Android app plan E10, lane L8c): the agent's
// status and, one at a time, its open requests with the summary the PC's approval dialog shows first (what, the command,
// file or address, why, where) and "Ablehnen" / "Zulassen". Like the PC's dialog, allowing counts only after a moment
// and only for a press that began on the button, and a Claude session started outside EmberDeck asks a second time for
// tools that change something; invisible and direction-changing characters are shown as markers. Questions, the change
// preview and "for this session" stay on the PC. Several requests are paged ("1 von 3"), never scrolled. Plain requests
// over the page's own connection (remote/deviceInbox.ts): the same in Safari on an iPhone or iPad as in the Android app.
// RemoteGate (RemoteWidgets.tsx) shows this card instead of the status card when `approvalsGranted(link)`.
import { useEffect, useRef, useState } from "react";
import { Bot, Check, ChevronLeft, ChevronRight, LoaderCircle, ShieldAlert } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { useDemand } from "../featureHooks";
import { approvalArmMs, approvalClickAllowed } from "../approvalGuard";
import { revealHidden, secondTapMs } from "../externalApproval";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { AgentState, Widget } from "../types";
import type { AgentCounts } from "./deviceData";
import { useDeviceRequests, type ApprovalChoice, type ApprovalKind, type DeviceRequest } from "./deviceInbox";
import type { LinkState } from "./remoteLink";
import { useLinkState } from "./useLink";
import "./approvals.css";

/** "KI-Freigaben" with at least "Bedienen" (the host checks both again). */
export const approvalsGranted = (state: LinkState | null) =>
  state?.agentApprovals === true && (state.tier === "control" || state.tier === "launch");

/** The headline of a request, in the PC dialog's words. */
function action(request: DeviceRequest): string {
  const titles: Record<ApprovalKind, string> = {
    command: t("Befehl ausführen"), write: t("Datei schreiben"), edit: t("Datei ändern"), notebook: t("Notebook ändern"),
    fetch: t("Webseite abrufen"), search: t("Im Web suchen"), question: t("Der Agent braucht deine Antwort"),
    tool: t("Werkzeug „{tool_name}“ verwenden", { tool_name: request.tool ?? "?" }), files: t("Dateien ändern"), other: t("Deine Freigabe ist gefragt"),
  };
  return titles[request.kind] ?? titles.other;
}
/** Kinds whose command, file or address must be readable before anything is allowed. */
const needsDetail = new Set<ApprovalKind>(["command", "write", "edit", "notebook", "fetch", "search"]);
/** Kinds that change files: their preview is the PC's. */
const changesFiles = new Set<ApprovalKind>(["write", "edit", "notebook", "files"]);

function RequestCard({ request, onDecide }: { request: DeviceRequest; onDecide: (choice: ApprovalChoice) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  // As the PC's dialog: allowing is armed after a moment, and only a press that began on the button counts.
  const [armed, setArmed] = useState(false);
  const pressed = useRef<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    setArmed(false);
    setConfirming(false);
    pressed.current = null;
    const arm = window.setTimeout(() => setArmed(true), approvalArmMs);
    return () => window.clearTimeout(arm);
  }, [request.id]);
  useEffect(() => {
    if (!confirming) return;
    const reset = window.setTimeout(() => setConfirming(false), secondTapMs);
    return () => window.clearTimeout(reset);
  }, [confirming]);
  const detail = request.detail ? revealHidden(request.detail) : null;
  const reason = request.reason ? revealHidden(request.reason) : null;
  // A command whose text did not reach the device (it is kept on the PC) is never allowed blind.
  const blind = needsDetail.has(request.kind) && !detail;
  // "Ablehnen" first, as the PC's dialog puts the focus on it; "Zulassen" only with a readable detail.
  const choices = (["decline", "accept"] as const).filter((choice) => request.choices.includes(choice) && (choice !== "accept" || !blind));
  const answer = async (choice: ApprovalChoice) => {
    if (busy) return;
    setBusy(true);
    try { await onDecide(choice); } finally { setBusy(false); }
  };
  const shownFiles = request.files.slice(0, 3);
  const moreFiles = request.files.length - shownFiles.length + request.moreFiles;
  return <div className="device-approval" role="group" aria-label={t("Deine Freigabe ist gefragt")}>
    <span className="device-approval-action"><ShieldAlert size={16} aria-hidden="true" />{action(request)}</span>
    {request.kind === "files" && request.detail
      ? <code>{t("Schreibzugriff auf {grantRoot}", { grantRoot: request.detail })}</code>
      : detail && <code>{detail.text}</code>}
    {shownFiles.length > 0 && <small className="device-approval-files">{shownFiles.join(" · ")}{moreFiles > 0 && ` · +${moreFiles}`}</small>}
    {reason && <p>{reason.text}</p>}
    {request.where && <small className="device-approval-where">{t("in")} {request.where}</small>}
    {(detail?.hidden || reason?.hidden) && <p className="device-approval-warning">{t("Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.")}</p>}
    {request.kind === "question" && <small className="device-approval-note">{t("Antworten nur am PC.")}</small>}
    {blind && <small className="device-approval-note">{t("Genaue Angaben nur am PC.")}</small>}
    {changesFiles.has(request.kind) && !blind && <small className="device-approval-note">{t("Vorschau der Änderung am PC.")}</small>}
    {choices.length > 0 && <div className="device-approval-actions">
      {choices.map((choice) => {
        const allow = choice === "accept";
        return <button key={choice} type="button" disabled={busy}
          className={`${allow ? "primary-button" : "danger-button"}${allow ? " approval-arming" : ""}`}
          data-armed={allow ? armed : undefined} aria-disabled={allow && !armed ? true : undefined}
          onPointerDown={() => { pressed.current = choice; }}
          onClick={(event) => {
            // A click from a finger, pen or mouse reports detail > 0; keyboard activation reports 0.
            if (!approvalClickAllowed(choice, armed, pressed.current, event.detail > 0)) return;
            if (allow && request.confirm && !confirming) { setConfirming(true); return; }
            void answer(choice);
          }}>
          {busy ? <LoaderCircle size={16} className="spin" /> : allow ? <Check size={16} /> : null}
          {allow ? (confirming ? t("Wirklich zulassen?") : t("Zulassen")) : t("Ablehnen")}
        </button>;
      })}
    </div>}
  </div>;
}

export function DeviceApprovals({ widget }: { widget: Widget }) {
  useDemand("agents");
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]) as AgentState & Partial<AgentCounts>;
  const waiting = state.waitingCount ?? 0;
  // Only the device answers, and only with the right; the device centre's preview shows the way instead (it never
  // answers for a device).
  const device = hostRole() === "remote";
  const granted = approvalsGranted(useLinkState());
  const { requests, decide } = useDeviceRequests(device && granted, waiting);
  const [index, setIndex] = useState(0);
  const count = requests?.length ?? 0;
  const at = Math.min(index, Math.max(0, count - 1));
  const current = requests?.[at];
  return <div className="device-approvals" data-waiting={count > 0 || undefined}>
    <div className="device-approvals-head">
      <Bot size={22} strokeWidth={1.5} aria-hidden="true" />
      <strong>{provider === "claude" ? "Claude Code" : "Codex"}</strong>
      <span>{current?.project ?? t(state.status)}</span>
    </div>
    {!device ? <p className="device-approvals-empty">{t("Freigaben beantwortest du auf dem Gerät.")}</p>
      : !granted ? <p className="device-approvals-empty">{t("Für dieses Gerät nicht freigegeben.")}</p>
      : requests === null ? <p className="device-approvals-empty"><LoaderCircle size={16} className="spin" aria-hidden="true" />{t("Freigaben werden geladen …")}</p>
      : !current ? <p className="device-approvals-empty">{t("Keine offenen Freigaben")}</p>
      : <>
        <RequestCard key={current.id} request={current} onDecide={(choice) => decide(current.id, choice)} />
        {count > 1 && <div className="device-approvals-pager">
          <button type="button" className="icon-button small" aria-label={t("Vorherige Anfrage")} disabled={at === 0} onClick={() => setIndex(at - 1)}><ChevronLeft size={18} /></button>
          <span>{t("{n} von {count}", { n: at + 1, count })}</span>
          <button type="button" className="icon-button small" aria-label={t("Nächste Anfrage")} disabled={at >= count - 1} onClick={() => setIndex(at + 1)}><ChevronRight size={18} /></button>
        </div>}
      </>}
  </div>;
}
