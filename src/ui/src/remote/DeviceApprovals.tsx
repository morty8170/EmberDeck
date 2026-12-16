// The agents' card on a phone or tablet that holds the right "KI-Freigaben" (Android app plan E10, lane L8c): the agent's
// status and, one at a time, its open requests with the summary the PC's approval dialog shows first (what, the command,
// file or address, why, where) and "Ablehnen" / "Zulassen". Like the PC's dialog, allowing counts only after a moment
// and only for a press that began on the button, and a Claude session started outside EmberDeck asks a second time for
// tools that change something; invisible and direction-changing characters are shown as markers.
// Only what the person sees completely can be allowed (review L8c): a command, web page or search the host sent whole
// ("complete"), and – when the card cannot show all of it (lines, padding, length, a narrow card: measured) – only after
// the whole text was opened in its own sheet (a modal sheet may scroll; the card never does). File changes and other
// tools (their content or preview is the PC's, ruling R18), questions and "for this session" stay on the PC; the host
// refuses all of that as well. Several requests are paged ("1 von 3"), never scrolled. The card fits whatever size it
// gets (review F2): its buttons and the pager never shrink, the request's text shows less (approvalLevels, what a level
// leaves out counts as not shown) and a narrow row shows symbols (actionLevels). Plain requests over the page's own
// connection (remote/deviceInbox.ts): the same in Safari on an iPhone or iPad as in the Android app.
// RemoteGate (RemoteWidgets.tsx) shows this card instead of the status card when `approvalsGranted(link)`.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Bot, Check, ChevronLeft, ChevronRight, LoaderCircle, ShieldAlert, ShieldQuestionMark, TextSearch, X } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { useDemand } from "../featureHooks";
import { approvalArmMs, approvalClickAllowed } from "../approvalGuard";
import { revealHidden, secondTapMs } from "../externalApproval";
import { t } from "../i18n";
import { registerOverlay } from "../overlayStack";
import { hostRole } from "../transport";
import { APP_BACK_EVENT } from "./appBack";
import type { AgentState, Widget } from "../types";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { AgentOpen } from "../widgets/infoDirectParts";
import { agentCounts, type AgentCounts } from "./deviceData";
import { useDeviceRequests, type ApprovalChoice, type ApprovalKind, type DeviceRequest } from "./deviceInbox";
import type { LinkState } from "./remoteLink";
import { useLinkState } from "./useLink";
import "./approvals.css";

/** "KI-Freigaben" with at least "Bedienen" (the host checks both again). */
export const approvalsGranted = (state: LinkState | null) =>
  state?.agentApprovals === true && (state.tier === "control" || state.tier === "launch");

/** What an agent's card (status or approvals) needs before the direct controls take over (CSS px at --font-scale 1;
 * widgets/direct/README.md). */
export const agentsNormalSize = { width: 240, height: 170 } as const;

/** How much of a request the card shows (approvals.css), the most complete first: the text takes the room its buttons
 * and the pager leave – they never shrink – and steps down until it fits, measured again with every new size or text
 * size (review F2: on an iPhone upright the command shrank to a sliver and the buttons were cut in half). Each level
 * names what it leaves out: "short" a line of the command and of the reason; "lean" the reason and the files; "flat" the
 * agent's line above (name, project, details: the folder says where); "line" the folder and the command's second line.
 * The command keeps at least one line; what a level leaves out counts as not shown, so "Zulassen" waits for the whole
 * text (RequestCard). */
export const approvalLevels = ["full", "short", "lean", "lean flat", "lean flat line"] as const;
/** The buttons in one row, by its width: every label with its symbol; "Ganzen Text zeigen" as its symbol only; the other
 * labels without their symbols; every button as its symbol only. Each label stays its button's name (aria-label). */
export const actionLevels = ["label", "icon", "icon text", "icon bare"] as const;

/** Sets the first of `levels` (as data-fit) at which `fits()` holds, else the last one (remote/fitLevel.ts fitLevel with
 * its own measure: the card's text box, not the whole card). */
function fitTo(el: HTMLElement, levels: readonly string[], fits: () => boolean) {
  for (const level of levels) {
    el.dataset.fit = level;
    if (fits()) return;
  }
}
const overflows = (el: HTMLElement | null) => !!el && el.scrollHeight > el.clientHeight + 1;

/** The headline of a request, in the PC dialog's words. */
function action(request: DeviceRequest): string {
  const titles: Record<ApprovalKind, string> = {
    command: t("Befehl ausführen"), write: t("Datei schreiben"), edit: t("Datei ändern"), notebook: t("Notebook ändern"),
    fetch: t("Webseite abrufen"), search: t("Im Web suchen"), question: t("Der Agent braucht deine Antwort"),
    tool: t("Werkzeug „{tool_name}“ verwenden", { tool_name: request.tool ?? "?" }), files: t("Dateien ändern"), other: t("Deine Freigabe ist gefragt"),
  };
  return titles[request.kind] ?? titles.other;
}
/** What a device may allow at all (ruling R18; RemoteApprovals.AllowableKinds): the card shows the whole request. */
const allowable = new Set<ApprovalKind>(["command", "fetch", "search"]);
/** Changes of files and other tools: checked and allowed at the PC (ruling R18). */
const atThePc = new Set<ApprovalKind>(["write", "edit", "notebook", "files", "tool"]);

/** A text the card's few lines may not show whole: a line break or tab, padding (three blanks or more), or longer than
 * the card shows on a small phone. The card measures as well (what it actually cuts); this holds where nothing can be
 * measured. */
const longer = (text: string | null | undefined, max: number) => !!text && (/[\r\n\t\v\f]/.test(text) || /\s{3,}/.test(text) || text.length > max);

/** The whole text of a request in a sheet above the page (it may scroll; the card never does). The focus stays inside
 * it (Tab and Shift+Tab go round, focus that leaves comes back) and returns to `returnTo` when it closes. A modal layer
 * of the overlay stack (a dialog below never takes its Escape); the Android app's back closes it (appBack.ts), so the
 * app never quits while a request is being read. */
function WholeText({ request, onClose, returnTo }: { request: DeviceRequest; onClose: () => void; returnTo: RefObject<HTMLButtonElement | null> }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const unregister = box.current ? registerOverlay(box.current) : () => undefined;
    const appBack = (event: Event) => { if (event.defaultPrevented) return; event.preventDefault(); onClose(); };
    window.addEventListener(APP_BACK_EVENT, appBack);
    return () => { window.removeEventListener(APP_BACK_EVENT, appBack); unregister(); };
  }, [onClose]);
  useEffect(() => {
    const back = returnTo.current;
    close.current?.focus();
    const inside = () => [...(box.current?.querySelectorAll<HTMLElement>("button, [tabindex='0']") ?? [])];
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { onClose(); return; }
      if (event.key !== "Tab") return;
      const items = inside();
      if (!items.length) return;
      event.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[at < 0 ? 0 : (at + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    };
    // Focus that leaves the sheet (a screen reader, a tap behind it) comes back to it.
    const stay = (event: FocusEvent) => { if (box.current && !box.current.contains(event.target as Node)) close.current?.focus(); };
    window.addEventListener("keydown", key);
    document.addEventListener("focusin", stay);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("focusin", stay);
      back?.focus();
    };
  }, [onClose, returnTo]);
  const detail = request.detail ? revealHidden(request.detail) : null;
  const reason = request.reason ? revealHidden(request.reason) : null;
  const where = request.where ? revealHidden(request.where) : null;
  return createPortal(<div className="device-approval-sheet-backdrop">
    <div ref={box} className="device-approval-sheet" role="dialog" aria-modal="true" aria-label={t("Ganzer Text der Anfrage")}>
      <strong>{action(request)}</strong>
      {/* Focusable, so a keyboard can scroll a long text. */}
      <div className="device-approval-sheet-text" tabIndex={0}>
        {detail && <pre>{detail.text}</pre>}
        {reason && <p>{reason.text}</p>}
        {where && <small>{t("in")} {where.text}</small>}
      </div>
      <button ref={close} type="button" className="secondary-button" onClick={onClose}>{t("Schließen")}</button>
    </div>
  </div>, document.body);
}

function RequestCard({ request, onDecide }: { request: DeviceRequest; onDecide: (choice: ApprovalChoice) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  // As the PC's dialog: allowing is armed after a moment, and only a press that began on the button counts. It arms
  // again after the whole text was shown (a tap meant for "Schließen" never allows).
  const [armed, setArmed] = useState(false);
  const [round, setRound] = useState(0);
  const pressed = useRef<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [seen, setSeen] = useState(false);
  const [cut, setCut] = useState(false);
  const code = useRef<HTMLElement>(null);
  const why = useRef<HTMLParagraphElement>(null);
  const place = useRef<HTMLElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setArmed(false);
    setConfirming(false);
    pressed.current = null;
    const arm = window.setTimeout(() => setArmed(true), approvalArmMs);
    return () => window.clearTimeout(arm);
  }, [request.id, round]);
  useEffect(() => {
    if (!confirming) return;
    const reset = window.setTimeout(() => setConfirming(false), secondTapMs);
    return () => window.clearTimeout(reset);
  }, [confirming]);
  // The card's level (approvalLevels) and its buttons' (actionLevels), then what the card actually cuts or leaves out
  // (line clamping, a narrow card, a large font, a level): measured again when the card, its text or the text size
  // changes size. The same sizes always end in the same levels, so the observer settles after one round.
  const buttons = `${busy}|${armed}|${confirming}|${seen}|${cut}`;
  useLayoutEffect(() => {
    const box = text.current, root = box?.closest<HTMLElement>(".device-approvals");
    if (!box || !root) return;
    const fit = () => {
      if (row.current) fitTo(row.current, actionLevels, () => row.current!.scrollWidth <= row.current!.clientWidth + 1);
      fitTo(root, approvalLevels, () => !overflows(box) && !overflows(root));
      setCut(overflows(box) || [code.current, why.current, place.current].some((el) => !!el && (overflows(el) || getComputedStyle(el).display === "none")));
    };
    fit();
    if (typeof ResizeObserver !== "function") return () => { delete root.dataset.fit; };
    const observer = new ResizeObserver(fit);
    for (const el of [root, box, ...box.children, row.current]) if (el) observer.observe(el);
    return () => { observer.disconnect(); delete root.dataset.fit; };
  }, [request.id, request.detail, request.reason, request.where, buttons]);
  const detail = request.detail ? revealHidden(request.detail) : null;
  const reason = request.reason ? revealHidden(request.reason) : null;
  const where = request.where ? revealHidden(request.where) : null;
  const hidden = !!(detail?.hidden || reason?.hidden || where?.hidden);
  // A command, address or search that did not reach the device whole (it is kept on the PC) is never allowed.
  const blind = allowable.has(request.kind) && !detail;
  const incomplete = allowable.has(request.kind) && !blind && request.complete !== true;
  const mayAllow = allowable.has(request.kind) && !blind && !incomplete && request.kind !== "question";
  // Not all of it on the card, or invisible or direction-changing characters in it: allowing waits until the whole text
  // was opened.
  const needsWhole = mayAllow && (cut || hidden || longer(request.detail, 100) || longer(request.reason, 140) || longer(request.where, 60));
  // "Ablehnen" first, as the PC's dialog puts the focus on it.
  const choices = (["decline", "accept"] as const).filter((choice) => request.choices.includes(choice) && (choice !== "accept" || (mayAllow && (!needsWhole || seen))));
  const answer = async (choice: ApprovalChoice) => {
    if (busy) return;
    setBusy(true);
    try { await onDecide(choice); } finally { setBusy(false); }
  };
  const closeSheet = useCallback(() => { setSheet(false); setSeen(true); setRound((n) => n + 1); }, []);
  const shownFiles = request.files.slice(0, 3);
  const moreFiles = request.files.length - shownFiles.length + request.moreFiles;
  return <div className="device-approval" role="group" aria-label={t("Deine Freigabe ist gefragt")}>
    {/* The text takes the room the buttons leave and is clipped there, never scrolled (approvalLevels). */}
    <div ref={text} className="device-approval-text">
      <span className="device-approval-action"><ShieldAlert size={16} aria-hidden="true" />{action(request)}</span>
      {request.kind === "files" && request.detail
        ? <code ref={code}>{t("Schreibzugriff auf {grantRoot}", { grantRoot: request.detail })}</code>
        : detail && <code ref={code}>{detail.text}</code>}
      {shownFiles.length > 0 && <small className="device-approval-files">{shownFiles.join(" · ")}{moreFiles > 0 && ` · +${moreFiles}`}</small>}
      {reason && <p ref={why} className="device-approval-why">{reason.text}</p>}
      {where && <small ref={place} className="device-approval-where">{t("in")} {where.text}</small>}
      {hidden && <p className="device-approval-warning">{t("Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.")}</p>}
      {request.kind === "question" && <small className="device-approval-note">{t("Antworten nur am PC.")}</small>}
      {blind && <small className="device-approval-note">{t("Genaue Angaben nur am PC.")}</small>}
      {incomplete && <small className="device-approval-note">{t("Ganzer Befehl nur am PC.")}</small>}
      {atThePc.has(request.kind) && <small className="device-approval-note">{t("Prüfen und zulassen am PC.")}</small>}
    </div>
    {/* The labels in their own element: on a narrow card only the symbols show, the labels stay the names (actionLevels). */}
    {(choices.length > 0 || needsWhole) && <div ref={row} className="device-approval-actions">
      {choices.map((choice) => {
        const allow = choice === "accept";
        const label = allow ? (confirming ? t("Wirklich zulassen?") : t("Zulassen")) : t("Ablehnen");
        return <button key={choice} type="button" disabled={busy} aria-label={label}
          className={`${allow ? "primary-button" : "danger-button"}${allow ? " approval-arming" : ""}`}
          data-armed={allow ? armed : undefined} aria-disabled={allow && !armed ? true : undefined}
          onPointerDown={() => { pressed.current = choice; }}
          onClick={(event) => {
            // A click from a finger, pen or mouse reports detail > 0; keyboard activation reports 0.
            if (!approvalClickAllowed(choice, armed, pressed.current, event.detail > 0)) return;
            if (allow && request.confirm && !confirming) { setConfirming(true); return; }
            void answer(choice);
          }}>
          {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" />
            : allow ? (confirming ? <ShieldQuestionMark size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />) : <X size={16} aria-hidden="true" />}
          <span>{label}</span>
        </button>;
      })}
      {/* Stays after the text was seen: the person may read it again before allowing. */}
      {needsWhole && request.choices.includes("accept") && <button ref={opener} type="button" className="secondary-button device-approval-open"
        aria-label={t("Ganzen Text zeigen")} onClick={() => setSheet(true)}>
        <TextSearch size={16} aria-hidden="true" /><span>{t("Ganzen Text zeigen")}</span>
      </button>}
    </div>}
    {sheet && <WholeText request={request} onClose={closeSheet} returnTo={opener} />}
  </div>;
}

export function DeviceApprovals({ widget }: { widget: Widget }) {
  useDemand("agents");
  // A card of an agent EmberDeck does not know shows Codex, as the PC's card does by default.
  const provider = widget.config.agent === "claude" ? "claude" : "codex";
  const state = useSnapshot((s) => s[provider]) as (AgentState & Partial<AgentCounts>) | undefined;
  const waiting = state?.waitingCount ?? 0;
  // Only the device answers, and only with the right; the device centre's preview shows the way instead (it never
  // answers for a device).
  const device = hostRole() === "remote";
  const granted = approvalsGranted(useLinkState());
  const { requests, decide } = useDeviceRequests(device && granted, waiting);
  const [index, setIndex] = useState(0);
  const count = requests?.length ?? 0;
  const at = Math.min(index, Math.max(0, count - 1));
  const current = requests?.[at];
  // With direct controls (a phone, a small tablet card) the agent's counts and limits open with a tap
  // (widgets/infoDirect.tsx): on the head line while a request is shown, so its buttons stay free; else on the whole card.
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("agents", root, agentsNormalSize) === "direct";
  const name = provider === "claude" ? "Claude Code" : "Codex";
  const details = direct && state ? <AgentOpen provider={provider} name={name} status={state.status ? t(state.status) : ""} counts={agentCounts(state)} /> : null;
  return <div ref={root} className="device-approvals" data-waiting={count > 0 || undefined}>
    <div className="device-approvals-head">
      <Bot size={22} strokeWidth={1.5} aria-hidden="true" />
      <strong>{name}</strong>
      <span>{current?.project ?? (state?.status ? t(state.status) : "")}</span>
      {current && details}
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
    {!current && details}
  </div>;
}
