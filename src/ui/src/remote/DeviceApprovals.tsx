// The agents' card on a phone or tablet that holds the right "KI-Freigaben" (Android app plan E10, lane L8c): the agent's
// status and, one at a time, its open requests with the summary the PC's approval dialog shows first (what, the command,
// file or address, why, where) and "Ablehnen" / "Erlauben". Like the PC's dialog, allowing counts only after a moment
// and only for a press that began on the button, and a Claude session started outside EmberDeck asks a second time for
// tools that change something; invisible and direction-changing characters are shown as markers.
// Only what the person sees completely can be allowed (review L8c): a command, web page or search the host sent whole
// ("complete"), and – when the card cannot show all of it (lines, padding, length, a narrow card: measured) – only after
// the whole text was opened in its own sheet (a modal sheet may scroll; the card never does). File changes and other
// tools (their content or preview is the PC's, ruling R18), questions and "for this session" stay on the PC; the host
// refuses all of that as well. Several requests are paged ("1 von 3"), never scrolled. The card fits whatever size it
// gets (review F2): its buttons never shrink below a finger, the request's text gets smaller, then shows less
// (approvalLevels, what a level leaves out counts as not shown) and takes the room that is left (growTexts), a narrow row
// says less (actionLevels), and the pager stands on the first line, so it costs no height. Without a request, and below one
// on a card with room for both, it shows how the agent is doing and its limits (AgentOverview.tsx). Plain requests over the page's own connection (remote/deviceInbox.ts):
// the same in Safari on an iPhone or iPad as in the Android app.
// RemoteGate (RemoteWidgets.tsx) shows this card instead of the status card when `approvalsGranted(link)`.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, LoaderCircle, ShieldAlert, ShieldQuestionMark, TextSearch, X } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { useDemand, useElementSize, useOnce } from "../featureHooks";
import { approvalArmMs, approvalClickAllowed } from "../approvalGuard";
import { useShape } from "../armed";
import { agentIcon } from "../development/icons";
import { shortName } from "../development/now";
import { revealHidden, secondTapMs } from "../externalApproval";
import { t } from "../i18n";
import { registerOverlay } from "../overlayStack";
import { hostRole } from "../transport";
import { APP_BACK_EVENT } from "./appBack";
import type { Widget } from "../types";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { AgentOpen } from "../widgets/infoDirectParts";
import { AgentOverview, agentUnset, AgentUnset, notesFit, overviewLevels, type AgentOnDevice } from "./AgentOverview";
import { agentCounts } from "./deviceData";
import { useDeviceRequests, type ApprovalChoice, type ApprovalKind, type DeviceRequest } from "./deviceInbox";
import { fitContent, lettersOf, tooWide, watchFit } from "./fitLevel";
import type { LinkState } from "./remoteLink";
import { useLinkState } from "./useLink";
import "../locales/en-development";
import "./approvals.css";

/** "KI-Freigaben" with at least "Bedienen" (the host checks both again). */
export const approvalsGranted = (state: LinkState | null) =>
  state?.agentApprovals === true && (state.tier === "control" || state.tier === "launch");

/** What an agent's card (status or approvals) needs before the direct controls take over (CSS px at --font-scale 1;
 * widgets/direct/README.md). */
export const agentsNormalSize = { width: 240, height: 170 } as const;

/** How much of a request the card shows (approvals.css), the most complete first: the text takes the room its buttons
 * leave – they never shrink – and steps down until it fits, measured again with every new size or text size (review F2:
 * on an iPhone upright the command shrank to a sliver and the buttons were cut in half). Each level names what it leaves
 * out: "flat" the agent's line above (name, project, details: the card's title and the folder say as much); "short" a
 * line of the command and of the reason; "lean" the reason and the files; "line" the folder and the command's second
 * line. The command keeps at least one line; what a level leaves out counts as not shown, so "Erlauben" waits for the
 * whole text (RequestCard). */
export const approvalLevels = ["full", "flat", "flat short", "flat lean", "flat lean line"] as const;
/** What the card shows, the most complete first (fitLevel.ts fitContent: with the smallest letters if need be, then with
 * the largest that fit): the `whole` request with the agent's limits below it ("rich", `below`: how much of them), the whole request with the agent's line and without it, then as much of the request as has room. `loose`: a text
 * that has room on one line may take two for larger letters. */
interface CardLook { level: string; whole?: boolean; below?: string; loose?: boolean }
const wholeLooks: readonly CardLook[] = [{ level: "full", whole: true }, { level: "flat", whole: true }];
const richLooks: readonly CardLook[] = overviewLevels.slice(1, 4).map((below) => ({ level: "full rich", whole: true, below }));
const cutLooks: readonly CardLook[] = approvalLevels.map((level) => ({ level }));
/** Each of them on a wide card with the answers "beside" the request as well as below it, what suits its shape first (a
 * note without a button is one line below it); and where the agent has no line of its own, with its name ("named":
 * `nameFits`) in the headline's. */
function approvalLooks({ clientWidth: width, clientHeight: height }: HTMLElement, rich: boolean, buttons: boolean, nameFits: (way: string) => boolean): CardLook[][] {
  const ways = (width < 380 || !buttons ? [""] : height < 160 || width > 2.35 * height ? [" beside", ""] : ["", " beside"])
    .map((way) => ({ way, name: nameFits(way) ? " named" : "" }));
  return [...(rich ? richLooks : []), ...wholeLooks, ...cutLooks]
    .map((look) => [false, true].flatMap((loose) => ways.map(({ way, name }) => ({ ...look, loose, level: look.level + (look.level.startsWith("flat") ? name : "") + way }))));
}
/** The buttons in one row, by its width: every label with its symbol; "Ganzen Text zeigen" in one word; the answers
 * without their symbols; the request's text itself as the button that opens it, beside it the answers with and without
 * their symbols; every button as its symbol only. Each label stays its button's name (aria-label). */
export const actionLevels = ["label", "brief", "brief text", "icon", "icon text", "icon bare"] as const;
/** With a note in the place of "Erlauben": "Ablehnen" with and without its symbol. */
const noteLevels = ["label", "brief text"] as const;

/** Sets the first of `levels` (as data-fit) at which `fits()` holds, else the last one (remote/fitLevel.ts fitLevel with
 * its own measure: the row of buttons, not the whole card). Returns its place in the list, the list's length for none. */
function fitTo(el: HTMLElement, levels: readonly string[], fits: () => boolean): number {
  const at = levels.findIndex((level) => { el.dataset.fit = level; return fits(); });
  return at < 0 ? levels.length : at;
}
const overflows = (el: HTMLElement | null) => !!el && el.scrollHeight > el.clientHeight + 1;
/** Whether the card ends a text early: below its last line, or beside a word that does not break (unbroken). */
const shortened = (el: HTMLElement | null) => overflows(el) || tooWide(el);
/** Gives the whole lines the card still has room for to the texts its level shortened, in the order of `texts`: a large
 * card shows the whole command instead of three lines above an empty half. */
function growTexts(box: HTMLElement, texts: readonly (HTMLElement | null)[]) {
  for (const el of texts) {
    if (!el || !overflows(el)) continue;
    const style = getComputedStyle(el), lines = Number(style.getPropertyValue("-webkit-line-clamp")) || 1;
    // (The text stands in the middle of its box: what is left lies above and below it.)
    const parts = ([...box.children] as HTMLElement[]).filter((child) => child.offsetHeight > 0);
    const used = Math.max(...parts.map((child) => child.offsetTop + child.offsetHeight)) - Math.min(...parts.map((child) => child.offsetTop));
    // Rounding may count one line too many: only what then fits stays.
    for (let more = Math.floor((box.clientHeight - used) / parseFloat(style.lineHeight)); more > 0; more--) {
      el.style.setProperty("-webkit-line-clamp", String(lines + more));
      if (box.scrollHeight <= box.clientHeight) break;
      el.style.removeProperty("-webkit-line-clamp");
    }
  }
}

/** A command, address or path whose short parts never break: an option taken apart behind its dashes ("--" at the end of
 * one line, "prefix" on the next) reads like another command. Longer ones than the narrowest card has room for on one line
 * still break where it ends. (A space that never breaks belongs to its part.) */
const unbroken = (text: string) => text.split(/([^\S\u00a0]+)/).map((part, i) =>
  (part.length <= 24 && /[^\s\p{L}\p{N}]/u.test(part) ? <span key={i} className="device-approval-part">{part}</span> : part));

/** The headline of a request, in the PC dialog's words. */
function action(request: DeviceRequest): string {
  const titles: Record<ApprovalKind, string> = {
    command: t("Befehl ausführen"), write: t("Datei schreiben"), edit: t("Datei ändern"), notebook: t("Notebook ändern"),
    fetch: t("Webseite abrufen"), search: t("Im Web suchen"), question: t("Der Agent braucht deine Antwort"),
    tool: t("Werkzeug „{tool_name}“ verwenden", { tool_name: request.tool ?? "?" }), files: t("Dateien ändern"), other: t("Deine Freigabe ist gefragt"),
  };
  return titles[request.kind] ?? titles.other;
}
/** The same as the question the PC's page asks, where the card has room for it: with the agent's name in it. Null: the headline above. */
function question(request: DeviceRequest, agent: string): string | null {
  switch (request.kind) {
    case "command": return t("Darf {agent} das ausführen?", { agent });
    case "write": case "edit": case "notebook": case "files": return t("Darf {agent} das ändern?", { agent });
    case "fetch": return t("Darf {agent} das im Internet abrufen?", { agent });
    case "search": return t("Darf {agent} das im Internet suchen?", { agent });
    case "question": return t("{agent} hat eine Frage an dich", { agent });
    default: return null;
  }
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

/** `agent`: its name, for a card without room for the agent's line. `plain`: the first line has no room for the headline's
 * symbol (a narrow card with several requests). `roomy`: a card with room for the whole question. */
function RequestCard({ request, agent, plain, roomy, onDecide }: { request: DeviceRequest; agent: string; plain: boolean; roomy: boolean; onDecide: (choice: ApprovalChoice) => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  // As the PC's dialog: allowing is armed after a moment, and only a press that began on the button counts. It arms
  // again after the whole text was shown (a tap meant for "Schließen" never allows) and when the device was turned (armed.ts).
  const [armed, setArmed] = useState(false), shape = useShape();
  const [round, setRound] = useState(0);
  const pressed = useRef<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [seen, setSeen] = useState(false);
  const [cut, setCut] = useState(false);
  const code = useRef<HTMLElement>(null);
  const list = useRef<HTMLElement>(null);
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
  }, [request.id, round, shape]);
  useEffect(() => {
    if (!confirming) return;
    const reset = window.setTimeout(() => setConfirming(false), secondTapMs);
    return () => window.clearTimeout(reset);
  }, [confirming]);
  // The card's level (approvalLevels) and its buttons' (actionLevels), the lines that still have room, then what the card
  // actually cuts or leaves out (line clamping, a narrow card, a large font, a level): measured again when the card, its
  // text or the text size changes size. The same sizes always end in the same levels, so the observer settles after one
  // round.
  const buttons = `${busy}|${armed}|${confirming}|${seen}|${cut}`;
  useLayoutEffect(() => {
    const box = text.current, root = box?.closest<HTMLElement>(".device-approvals");
    if (!box || !root) return;
    const fit = () => {
      const texts = [code.current, list.current, why.current, place.current], actions = row.current;
      const part = root.querySelector<HTMLElement>(":scope > .agent-overview"), note = actions?.querySelector(".device-approval-note"), levels = note ? noteLevels : actionLevels;
      const head = root.querySelector<HTMLElement>(":scope > .device-approvals-head"), project = head?.querySelector<HTMLElement>(":scope > span") ?? null;
      delete head?.dataset.tight;
      const fitRow = () => {
        if (!actions) return 0;
        // A note beside its button may wrap, but never makes the row higher than that: those lines belong to the request.
        const high = getComputedStyle(actions).flexDirection === "column" ? Infinity : (actions.querySelector("button")?.offsetHeight ?? Infinity) + 1;
        return fitTo(actions, levels, () => {
          // At these levels the request itself opens its whole text (approvals.css).
          box.parentElement!.toggleAttribute("data-opens", !!opener.current && /^icon( text)?$/.test(actions.dataset.fit!));
          return !tooWide(actions) && !(actions.offsetHeight > high);
        });
      };
      // WebKit rounds both heights. Even one pixel of overflow can clip a command at a larger text size.
      const textFits = () => box.scrollHeight <= box.clientHeight;
      /** Whether a text stands on one line (approvals.css: a line of any of them is at most 1.6 times as high as the card's
       * letters, two are at least 2.1 times). */
      const oneLine = (el: Element | null) => !el || (!tooWide(el) && !(el.scrollHeight > 1.85 * lettersOf(root)));
      const draw = (level: string, size: number) => { root.dataset.fit = level; root.style.setProperty("--size", `${size}`); return lettersOf(root); };
      // The agent's name never takes a line of the headline: beside the request it has the corner above the answers. (Where
      // several requests wait, the pager stands there.)
      const headline = box.firstElementChild as HTMLElement, several = !!root.querySelector(":scope > .device-approvals-pager");
      const nameFits = (way: string) => { if (several || way) return !several; draw("flat named", 0); return oneLine(headline); };
      // Whether the answers have room for their words at all: the limits below, whose letters stay larger, never
      // cost them (a symbol alone does not say what a tap allows).
      const symbols = actionLevels.indexOf("icon bare");
      let worded = false;
      if (part) { draw("flat", 0); worded = fitRow() < symbols; }
      // What the row of buttons gives up with the smallest letters, and the texts that then stand on one line. Larger ones may
      // take the symbols beside the buttons' words, never the words themselves.
      let given = 0, single: (HTMLElement | null)[] = [];
      fitContent(approvalLooks(root, !!part, !!actions?.querySelector("button"), nameFits), ({ level }, size) => draw(level, size), ({ level, whole, below, loose }, size) => {
        for (const el of texts) el?.style.removeProperty("-webkit-line-clamp");
        if (part && below) { part.dataset.fit = below; if (!notesFit(part)) return false; }
        const now = fitRow();
        if (below && worded && now >= symbols) return false;
        if (!size) { given = Math.max(now, (levels as readonly string[]).indexOf("brief text")); single = [headline, ...texts].filter(oneLine); }
        else if (now > given || texts.some(tooWide) || (!loose && !single.every(oneLine))) return false;
        if (!textFits() || overflows(root) || overflows(box.parentElement) || (level.endsWith("named") && !oneLine(headline))) return false;
        growTexts(box, texts);
        return !whole || !texts.some(shortened);
      });
      // The agent's line gets smaller before it ends the project's name early.
      if (shortened(project)) head!.dataset.tight = "";
      setCut(!textFits() || [code.current, why.current, place.current].some((el) => !!el && (shortened(el) || getComputedStyle(el).display === "none")));
    };
    const leave = () => { delete root.dataset.fit; root.style.removeProperty("--size"); box.parentElement!.removeAttribute("data-opens"); };
    fit();
    const stop = watchFit(fit, root, [root, box, ...box.children, row.current]);
    return () => { stop(); leave(); };
    // (The whole question is longer than the headline: what is cut off is measured anew with it.)
  }, [request.id, request.detail, request.reason, request.where, roomy, buttons]);
  const asked = roomy ? question(request, agent) : null;
  const detail = request.detail ? revealHidden(request.detail) : null;
  const reason = request.reason ? revealHidden(request.reason) : null;
  const where = request.where ? revealHidden(request.where) : null;
  const files = request.files.length ? revealHidden(request.files.slice(0, 3).join(", ")) : null;
  const moreFiles = request.files.length - Math.min(3, request.files.length) + request.moreFiles;
  // (How many more stays with the last name.)
  const fileList = files && files.text + (moreFiles > 0 ? `\u00a0+${moreFiles}` : "");
  const hidden = !!(detail?.hidden || reason?.hidden || where?.hidden || files?.hidden);
  // What the request is about: the command, address or path; a change of files names the folder it may write to, or its
  // files where there is none.
  const main = request.kind === "files" && detail ? t("Schreibzugriff auf {grantRoot}", { grantRoot: detail.text }) : detail ? detail.text : fileList;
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
  // Why there is no "Erlauben" here: beside "Ablehnen", in its place.
  const note = request.kind === "question" ? t("Antworten nur am PC.")
    : blind ? t("Genaue Angaben nur am PC.")
    : incomplete ? t("Ganzer Befehl nur am PC.")
    : atThePc.has(request.kind) ? t("Prüfen und erlauben am PC.") : null;
  return <div className="device-approval" data-plain={plain || undefined} role="group" aria-label={t("Deine Freigabe ist gefragt")}>
    {/* The text takes the room the buttons leave and is clipped there, never scrolled (approvalLevels). */}
    <div ref={text} className="device-approval-text">
      <span className="device-approval-action" data-agent={asked ? "" : agent}>{!plain && <ShieldAlert size={16} aria-hidden="true" />}{asked ?? action(request)}</span>
      {/* (A question is words, no code.) */}
      {main && <code ref={code} title={main} data-words={request.kind === "question" || undefined}>{unbroken(main)}</code>}
      {fileList && main !== fileList && <small ref={list} className="device-approval-files" title={fileList}>{unbroken(fileList)}</small>}
      {reason && <p ref={why} className="device-approval-why" title={reason.text}>{reason.text}</p>}
      {where && <small ref={place} className="device-approval-where" title={`${t("in")} ${where.text}`}>{t("in")} {unbroken(where.text)}</small>}
      {/* Where the whole sentence has no room, the card draws one of the shorter ones (approvals.css). */}
      {hidden && <p className="device-approval-warning" data-short={t("Versteckte Zeichen – im Zweifel ablehnen.")} data-brief={t("Versteckte Zeichen!")}>
        {t("Enthält unsichtbare oder richtungsändernde Zeichen; sie sind als ⟦U+…⟧ markiert. Im Zweifel ablehnen.")}</p>}
    </div>
    {/* The labels in their own element: on a narrow card only the symbols show, the labels stay the names (actionLevels). */}
    {(choices.length > 0 || needsWhole || note) && <div ref={row} className="device-approval-actions" data-note={!!note || undefined}>
      {choices.map((choice) => {
        const allow = choice === "accept";
        const label = allow ? (confirming ? t("Wirklich erlauben?") : t("Erlauben")) : t("Ablehnen");
        return <button key={choice} type="button" disabled={busy} aria-label={label} data-asking={(allow && confirming) || undefined}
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
        <TextSearch size={16} aria-hidden="true" /><span data-short={t("Lesen")}>{t("Ganzen Text zeigen")}</span>
      </button>}
      {note && <small className="device-approval-note">{note}</small>}
    </div>}
    {sheet && <WholeText request={request} onClose={closeSheet} returnTo={opener} />}
  </div>;
}

export function DeviceApprovals({ widget }: { widget: Widget }) {
  useDemand("agents");
  // A card of an agent EmberDeck does not know shows Codex, as the PC's card does by default.
  const provider = widget.config.agent === "claude" ? "claude" : "codex";
  const state = useSnapshot((s) => s[provider]) as AgentOnDevice | undefined;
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
  // With direct controls (a phone, a small tablet card) the agent's sessions and limits open with a tap
  // (widgets/infoDirect.tsx): on the head line while a request is shown, so its buttons stay free; else on the whole card.
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("agents", root, agentsNormalSize) === "direct", opens = useOnce(direct);
  // The pager shares the first line with the headline: on a narrow card it is one arrow, which goes round.
  const { width, height } = useElementSize(root);
  const narrow = width > 0 && width < 268, plain = narrow && count > 1;
  const name = shortName[provider], Icon = agentIcon[provider];
  const details = opens && state ? <AgentOpen here={direct} provider={provider} name={provider === "claude" ? "Claude Code" : name} status={state.status ? t(state.status) : ""} counts={agentCounts(state)} /> : null;
  const agent: AgentOnDevice = state ?? { status: "", sessions: [] };
  if (!current && agentUnset(provider, agent)) return <div ref={root} className="device-approvals device-agent"><AgentUnset provider={provider} state={agent} /></div>;
  // (Requests are asked for with the right only, so an open one is always this device's to answer.)
  return <div ref={root} className="device-approvals device-agent" data-waiting={count > 0 || undefined}>
    {!current ? <>
      {/* (It waits without a request a device could answer: a question in a terminal, or one for the PC alone.) */}
      <AgentOverview provider={provider} state={agent} card={widget.id} busy={device && granted && requests === null}
        say={!device ? t("Freigaben beantwortest du auf dem Gerät.") : !granted ? t("Für dieses Gerät nicht freigegeben.")
          : requests === null ? t("Freigaben werden geladen …") : waiting > 0 ? t("Antworten nur am PC.") : undefined} />
      {details}
    </>
      : <>
        <div className="device-approvals-head agent-line">
          {!plain && <Icon aria-hidden="true" />}
          <strong>{name}</strong>
          {current.project && <span title={current.project}>{current.project}</span>}
          {details}
        </div>
        <RequestCard key={current.id} request={current} agent={name} plain={plain} roomy={width >= 300 && height >= 220} onDecide={(choice) => decide(current.id, choice)} />
        {count > 1 && <div className="device-approvals-pager" data-narrow={narrow || undefined}>
          {!narrow && <button type="button" aria-label={t("Vorherige Anfrage")} onClick={() => setIndex((at + count - 1) % count)}><ChevronLeft size={16} aria-hidden="true" /></button>}
          <span data-short={`${at + 1}/${count}`}>{t("{n} von {count}", { n: at + 1, count })}</span>
          <button type="button" aria-label={t("Nächste Anfrage")} onClick={() => setIndex((at + 1) % count)}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>}
        {height >= 150 && <AgentOverview provider={provider} state={agent} alone />}
      </>}
  </div>;
}
