// What a phone or tablet draws in place of a widget (WidgetGateContext in widgetContext.ts): the widget itself when it
// is live on devices and its data area is shared, otherwise a calm surface that says why – the reason it stays on the PC,
// or the way to the switch on the PC that would show it (grants.ts, R43) – never an empty or invented widget. The
// agents' widget shows status and counts, with the right "KI-Freigaben" the open requests (DeviceApprovals.tsx).
// Everything here fits its card without scrolling (A3, E8): what does not fit shows less (fitLevel.ts) or "+N", the
// whole text stays one tap away.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ListChecks, LockKeyhole, Monitor, StickyNote } from "lucide-react";
import { useSnapshot } from "../DeckContext";
import { Nothing } from "../widgets/Nothing";
import { Dialog } from "../dialogs/Dialog";
import { useDemand, useOnce } from "../featureHooks";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { widgetCatalog } from "../profile";
import type { Widget } from "../types";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { DeviceLaunchContext, useRefusal } from "../widgetContext";
import { AgentOverview, agentUnset, AgentUnset, type AgentOnDevice } from "./AgentOverview";
import { agentsNormalSize, approvalsGranted, DeviceApprovals } from "./DeviceApprovals";
import { agentCounts } from "./deviceData";
import { bodyLevels, clearCutEntries, contentFits, controlCut, fitLists, fitParts, fitsItself, hideCutEntries, MORE_HEIGHT, textCut, titleClamped, unplaced, useFitLevel, type ListFit } from "./fitLevel";
import { canControl, launchGranted, wayText, widgetShown, type WidgetShown } from "./grants";
import "../locales/en-phonefit";
import "../locales/en-rights";
import "./grants.css";
import "./photoCard.css";
import { useLinkState } from "./useLink";
import { AgentOpen } from "../widgets/infoDirectParts";

/** The device's own Discord card, loaded when a page shows it. */
const DiscordCard = lazyPart(() => import("./DiscordCard").then((m) => m.DiscordCard), inCard);
/** Its notes and checklists with what it may write there, loaded the same way. */
const NotesOnDevice = lazyPart(() => import("../widgets/NotesDirect").then((m) => m.NotesOnDevice), inCard);

/** A placeholder's levels (grants.css): everything; symbol, name and reason; on a low card the symbol beside the name and the reason in
 * two words; symbol and name; the two beside each other, the name in two lines, then in one (ended with "…"; the whole sentence is
 * the button's name and tooltip). The symbol is always there: a name alone looks like a card that is broken. */
const placeholderLevels = ["full", "reason", "row", "name", "tiny", "line"] as const;

/** The calm surface for a widget that is not shown: it names the widget (its catalogue name), says why and, when a right
 * of the device would show it, where on the PC that right is switched on. It shows as much of that as its card holds
 * (large: everything; medium: symbol, name and reason; small: symbol and name) and is one button whose name is the whole
 * sentence: a tap shows all of it in a small sheet, so no text is ever cut off. */
export function RemotePlaceholder({ shown, widget }: { shown: Exclude<WidgetShown, { kind: "live" }>; widget: Widget }) {
  const link = useLinkState();
  const box = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const Icon = shown.kind === "pc-only" ? Monitor : LockKeyhole;
  const name = widgetCatalog[widget.kind]?.name;
  const reason = shown.kind === "pc-only" ? t("Auf dem PC verfügbar") : t("Für dieses Gerät nicht freigegeben");
  const detail = shown.kind === "pc-only" ? shown.reason : wayText(link, shown.way);
  const said = t("{reason}. {detail}", { reason, detail });
  const whole = name ? t("{widget} – {reason}", { widget: t(name), reason: said }) : said;
  useFitLevel(box, placeholderLevels, whole);
  return <>
    <button type="button" ref={box} className="remote-placeholder" data-kind={shown.kind} aria-label={whole} title={whole} onClick={() => setOpen(true)}>
      <Icon size={26} strokeWidth={1.4} aria-hidden="true" />
      {name && <strong className="remote-placeholder-name">{t(name)}</strong>}
      <span className="remote-placeholder-reason">{reason}</span>
      <small className="remote-placeholder-way">{detail}</small>
      <small className="remote-placeholder-short">{shown.kind === "pc-only" ? t("Nur am PC") : t("Nicht freigegeben")}</small>
    </button>
    {open && <Dialog icon={<Icon size={22} />} title={name ? t(name) : reason} subtitle={name ? reason : undefined} onClose={() => setOpen(false)}
      className="remote-placeholder-sheet">
      <p className="remote-placeholder-sheet-text">{detail}</p>
    </Dialog>}
  </>;
}

/** The gate for every widget on the phone page. Shortcut and game tiles start with the tier "Programme starten" (over USB
 * and Wi-Fi, R44), the PC actions with the grant "PC-Aktionen" (R42). */
export function RemoteGate({ widget, children }: { widget: Widget; children: ReactNode }) {
  const link = useLinkState();
  const refusal = useRefusal(widget.id);
  const shown = widgetShown(widget, link, refusal);
  if (shown.kind !== "live") return <RemotePlaceholder shown={shown} widget={widget} />;
  const launch = launchGranted(link);
  // With "KI-Freigaben" (and at least "Bedienen") the card with the open requests (DeviceApprovals.tsx), else the status.
  if (widget.kind === "agents") return approvalsGranted(link) ? <DeviceApprovals widget={widget} /> : <><AgentStatus widget={widget} /><DeviceLists /></>;
  if (widget.kind === "discord") return <DiscordCard />;
  // Notes and lists: read on every device that may see them, new entries and ticks with "Bedienen" (widgets/NotesDirect.tsx);
  // everything else about them stays on the PC.
  if (widget.kind === "notes" || widget.kind === "checklist") {
    const entries = widget.kind === "notes" ? widget.config.notes : widget.config.lists;
    const says = widget.kind === "notes" ? { icon: StickyNote, title: t("Noch keine Notizen") } : { icon: ListChecks, title: t("Noch keine Aufgaben") };
    if (!entries?.length && !canControl(link)) return <Nothing {...says} detail={t("Am PC einrichten.")} />;
    return <><NotesOnDevice widget={widget}>{children}</NotesOnDevice><DeviceLists /></>;
  }
  return <DeviceLaunchContext.Provider value={launch}>{children}<DeviceLists /></DeviceLaunchContext.Provider>;
}

/** Lists of a live widget on a device (fitLevel.ts fitLists): whole entries only, never a scrollbar; the button at each
 * list's end turns its page – "+N weitere" (on the last page "Zum Anfang"). They sit in an anchor of no size beside the
 * widget's own parts, so they change nothing of their layout. When the widget's own small variants still cut text off,
 * its body steps down a level (bodyLevels: a little smaller, remote.css) – never around the shared list
 * (widgets/direct/FitList.tsx) and a built widget (widgets/CustomDevice.tsx): they draw themselves for the body's own
 * size a moment after the card's changes, and a level tried with what they showed before would stay. Nor around a picture,
 * which fills its card at every size (PhotoFrame.tsx). */
type PagedList = { more: number; top: number; left: number };
function DeviceLists() {
  const anchor = useRef<HTMLDivElement>(null);
  const turn = useRef<((i: number) => void)>(() => undefined);
  const [fits, setFits] = useState<PagedList[]>([]);
  useLayoutEffect(() => {
    const el = anchor.current, body = el?.parentElement;
    if (!el || !body) return;
    let frame = 0, timer = 0, last = 0, styleOnly = true, paged = false;
    // A widget that picks its variant by its own size sees more room on a smaller level and may pick one that no longer
    // fits on the larger level: the levels would switch back and forth. When they switch quickly for the same card and
    // text size, the body keeps the smallest level it reached until the card or the text size changes.
    let held = { key: "", level: 0, last: -1, flips: 0, at: 0 };
    /** The body's size after the last fitting. */
    let made = "";
    const size = () => `${body.clientWidth}x${body.clientHeight}`;
    /** Nothing to do: the body at its own size, no list on a page, nothing hidden, and still nothing runs out. */
    const calm = () => {
      if (paged || body.dataset.fit !== "full" || body.querySelector("[data-device-cut]")) return false;
      const card = body.closest<HTMLElement>(".grid-stack-item-content") ?? body;
      const lists = [...body.querySelectorAll<HTMLElement>("[data-device-list]")];
      return contentFits(body) && contentFits(card) && lists.every((l) => l.scrollHeight <= l.clientHeight + 1 && l.scrollWidth <= l.clientWidth + 1) && !textCut(body) && !controlCut(body);
    };
    const run = (step?: HTMLElement) => {
      // Whole entries first; when the body still cuts text off, it steps down a level and its lists are fitted again.
      let found: ListFit[] = [];
      const card = body.closest<HTMLElement>(".grid-stack-item-content") ?? body;
      const key = `${card.clientWidth}x${card.clientHeight} ${getComputedStyle(body).getPropertyValue("--font-scale")}`;
      if (held.key !== key) held = { key, level: 0, last: -1, flips: 0, at: 0 };
      const from = held.flips >= 3 ? held.level : 0;
      clearCutEntries(body);
      // The button belongs to the last state; it must not count as cut text of this one. (Hiding nothing would only make
      // the browser lay the card out again.)
      if (el.firstElementChild) el.hidden = true;
      let fits = false, reached = from;
      for (const [i, level] of bodyLevels.entries()) {
        if (i < from) continue;
        if (i > 0 && (document.documentElement.hasAttribute("data-fit-strict") || body.querySelector(".fit-box, .photo-frame, .cw-device, .level-cells, .quota-card, .device-empty, .hdr-card"))) break;
        reached = i;
        body.dataset.fit = level;
        fitParts(body);
        found = fitLists(body, el, i === 0 ? step : undefined);
        fits = contentFits(body) && contentFits(card) && !textCut(body) && !controlCut(body);
        if (fits) break;
      }
      const now = performance.now();
      if (held.last >= 0 && reached !== held.last) { held.flips = now - held.at < 1000 ? held.flips + 1 : 1; held.at = now; }
      held.last = reached; held.level = Math.max(held.level, reached);
      // Still cut at the smallest level: what is cut goes whole.
      if (!fits) hideCutEntries(body);
      titleClamped(body);
      if (el.hidden) el.hidden = false;
      paged = found.length > 0;
      made = size();
      const lists = found.map((f) => f.list);
      turn.current = (i) => { if (lists[i]) run(lists[i]); };
      if (!paged) { setFits((before) => (before.length ? [] : before)); return; }
      const at = el.getBoundingClientRect();
      // Screen pixels to the anchor's own: a smaller level draws the body smaller, the anchor undoes that (remote.css), so
      // the buttons and their 44 px targets keep their size.
      const scale = (body.offsetWidth ? body.getBoundingClientRect().width / body.offsetWidth || 1 : 1) * (parseFloat(getComputedStyle(el).zoom) || 1);
      const next = found.map((f): PagedList => ({ more: f.more, top: Math.round((f.bottom - at.top) / scale - MORE_HEIGHT - 2), left: Math.round((f.right - 2 - at.left) / scale) }));
      setFits((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    };
    // A fitting still to come marks the body (data-fit-pending), so the phone fit test measures only fitted cards.
    const go = () => {
      frame = 0; last = performance.now();
      body.removeAttribute("data-fit-pending");
      const quick = styleOnly;
      styleOnly = true;
      if (quick && calm()) return;
      run();
    };
    // A new size (the card, the window, the text size): fitted in the next frame.
    const schedule = () => {
      window.clearTimeout(timer); timer = 0; styleOnly = false; cancelAnimationFrame(frame);
      body.setAttribute("data-fit-pending", ""); frame = requestAnimationFrame(go);
    };
    // The widget's own changes: at most four times a second, the last one always – a playing visualizer writes its bars'
    // styles about twenty times a second. Only styles changed: a quick look first, a full fitting only if something runs out.
    const later = (onlyStyles: boolean) => {
      if (!onlyStyles) styleOnly = false;
      if (frame || timer) return;
      body.setAttribute("data-fit-pending", "");
      const wait = last + 250 - performance.now();
      if (wait > 0) timer = window.setTimeout(() => { timer = 0; frame = requestAnimationFrame(go); }, wait);
      else frame = requestAnimationFrame(go);
    };
    // The first fitting does not count: the widget's data, arriving right after it, is fitted at once. (A card the grid has
    // not placed yet is fitted with the size it begins with, below.)
    if (!unplaced(body)) run();
    if (typeof ResizeObserver !== "function" || typeof MutationObserver !== "function") return;
    // It also reports the size a card begins with, and the one its own level just gave the body: fitted already, a quick
    // look is enough. (Paging through a device's pages fitted every card twice.)
    const resize = new ResizeObserver(() => { if (size() === made) later(true); else schedule(); });
    resize.observe(body);
    // The widget's own changes (new data, a longer name, its own pages or variants); not the button's, not the place this
    // sets on a list or a part on itself (useFitLevel), and no style inside a part hidden from screen readers (the
    // visualizer's bars) or of a time line, which runs many times a second and only fills (widgets/Basics.tsx Slider). Text there counts:
    // a fader's percent or a volume is seen (review K-4).
    const decoration = (node: Node) => !!(node instanceof Element ? node : node.parentElement)?.closest('[aria-hidden="true"], input[type="range"]');
    const mutation = new MutationObserver((records) => {
      const own = records.filter((r) => !el.contains(r.target)
        && !(r.type === "attributes" && r.attributeName === "style" && ((r.target as HTMLElement).dataset?.deviceList !== undefined || fitsItself(r.target) || decoration(r.target))));
      if (own.length) later(own.every((r) => r.type === "attributes" && r.attributeName === "style"));
    });
    mutation.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "data-paged"] });
    // The text size (--font-scale on the page's root element, from the layout and the window) changes the content
    // without changing the card's size.
    const app = body.closest(".app");
    const scale = new MutationObserver(schedule);
    if (app) scale.observe(app, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame); window.clearTimeout(timer); body.removeAttribute("data-fit-pending");
      resize.disconnect(); mutation.disconnect(); scale.disconnect(); window.removeEventListener("resize", schedule);
    };
  }, []);
  const label = (fit: PagedList) => fit.more ? t("Weitere Einträge ({n})", { n: fit.more }) : t("Zum Anfang");
  return <div ref={anchor} className="remote-more-anchor">
    {fits.map((fit, index) => <button key={index} type="button" className="remote-more" style={{ top: fit.top, left: fit.left }}
      aria-label={label(fit)} title={label(fit)} onClick={() => turn.current(index)}>
      <span aria-hidden="true">{fit.more ? t("+{n} weitere", { n: fit.more }) : t("Zum Anfang")}</span>
    </button>)}
  </div>;
}

// (agentCounts lives in deviceData.ts beside the counts it reads; the approvals card uses it too.)
export { agentCounts };

// With direct controls the status card is one button: the sessions as numbers and the usage limits in a sheet (widgets/infoDirect.tsx);
// the approvals card does the same (DeviceApprovals.tsx, agentsNormalSize).
function AgentStatus({ widget }: { widget: Widget }) {
  useDemand("agents");
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("agents", root, agentsNormalSize) === "direct", opens = useOnce(direct);
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]) as AgentOnDevice;
  if (agentUnset(provider, state)) return <div ref={root} className="remote-agent device-agent"><AgentUnset provider={provider} state={state} /></div>;
  return <div ref={root} className="remote-agent device-agent">
    <AgentOverview provider={provider} state={state} card={widget.id} />
    {opens && <AgentOpen here={direct} provider={provider} name={provider === "claude" ? "Claude Code" : "Codex"} status={t(state.status)} counts={agentCounts(state)} />}
  </div>;
}
