// What a phone or tablet draws in place of a widget (WidgetGateContext in widgetContext.ts): the widget itself when it
// is live on devices and its data area is shared, otherwise a calm surface that says why – the reason it stays on the PC,
// or the way to the switch on the PC that would show it (grants.ts, R43) – never an empty or invented widget. The
// agents' widget shows status and counts, with the right "KI-Freigaben" the open requests (DeviceApprovals.tsx).
// Everything here fits its card without scrolling (A3, E8): what does not fit shows less (fitLevel.ts) or "+N", the
// whole text stays one tap away.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Bot, HeadphoneOff, LockKeyhole, MicOff, Monitor, Users } from "lucide-react";
import { useSnapshot, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { Dialog } from "../dialogs/Dialog";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { widgetCatalog } from "../profile";
import type { AgentState, DiscordVoiceMember, Widget } from "../types";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { discordNormalSize } from "../widgets/Discord";
import { DeviceLaunchContext, useRefusal } from "../widgetContext";
import { agentsNormalSize, approvalsGranted, DeviceApprovals } from "./DeviceApprovals";
import { DeviceReadOnly } from "../widgets/deviceReadOnly";
import { agentCounts, type AgentCounts } from "./deviceData";
import { DiscordIdle } from "./DiscordIdle";
import { bodyLevels, clearCutEntries, contentFits, controlCut, DOTS_HEIGHT, fitLists, hideCutEntries, MORE_HEIGHT, textCut, titleClamped, useFitLevel, type ListFit } from "./fitLevel";
import { launchGranted, wayText, widgetShown, type WidgetShown } from "./grants";
import "./grants.css";
import { useLinkState } from "./useLink";
import { AgentOpen } from "../widgets/infoDirectParts";

/** A placeholder's levels (grants.css): everything; symbol, name and reason; symbol and name; the name alone in two
 * lines, then in one (ended with "…"; the whole sentence is the button's name and tooltip). */
const placeholderLevels = ["full", "reason", "name", "tiny", "line"] as const;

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
  // Discord: the device's own buttons (DiscordControls.tsx) or its direct controls, chosen in DiscordCall.
  if (widget.kind === "discord") return <DiscordCall />;
  // Notes and lists are read on a device, never edited there (a change would only vanish with the next profile); their
  // direct controls, which edit nothing, release the box (widgets/deviceReadOnly.tsx).
  if (widget.kind === "notes" || widget.kind === "checklist") return <><DeviceReadOnly>{children}</DeviceReadOnly><DeviceLists /></>;
  return <DeviceLaunchContext.Provider value={launch}>{children}<DeviceLists /></DeviceLaunchContext.Provider>;
}

/** Lists of a live widget on a device (fitLevel.ts fitLists): whole entries only, never a scrollbar; the button at each
 * list's end turns its page – "+N weitere" (on the last page "Zum Anfang"), for the shortcut tiles dots under them. They
 * sit in an anchor of no size beside the widget's own parts, so they change nothing of their layout. When the widget's
 * own small variants still cut text off, its body steps down a level (bodyLevels: a little smaller, remote.css). */
type PagedList = { more: number; pages: number; at: number; top: number; left: number; dots: boolean };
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
      // The button belongs to the last state; it must not count as cut text of this one.
      el.hidden = true;
      let fits = false, reached = from;
      for (const [i, level] of bodyLevels.entries()) {
        if (i < from) continue;
        if (i > 0 && document.documentElement.hasAttribute("data-fit-strict")) break;
        reached = i;
        body.dataset.fit = level;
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
      el.hidden = false;
      paged = found.length > 0;
      const at = el.getBoundingClientRect();
      // Screen pixels to the anchor's own: a smaller level draws the body smaller, the anchor undoes that (remote.css), so
      // the buttons and their 44 px targets keep their size.
      const scale = (body.offsetWidth ? body.getBoundingClientRect().width / body.offsetWidth || 1 : 1) * (parseFloat(getComputedStyle(el).zoom) || 1);
      const next = found.map((f): PagedList => {
        const dots = f.list.matches(".shortcut-grid");
        return { more: f.more, pages: f.pages, at: f.at, dots, top: Math.round((f.bottom - at.top) / scale - (dots ? DOTS_HEIGHT : MORE_HEIGHT) - 2),
          left: Math.round(((dots ? (f.left + f.right) / 2 : f.right - 2) - at.left) / scale) };
      });
      setFits((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
      const lists = found.map((f) => f.list);
      turn.current = (i) => { if (lists[i]) run(lists[i]); };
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
    // The first fitting does not count: the widget's data, arriving right after it, is fitted at once.
    run();
    if (typeof ResizeObserver !== "function" || typeof MutationObserver !== "function") return;
    const resize = new ResizeObserver(schedule);
    resize.observe(body);
    // The widget's own changes (new data, a longer name, its own pages or variants); not the button's, not the place this
    // sets on a list, and no style inside a part hidden from screen readers (the visualizer's bars). Text there counts: a
    // fader's percent or a volume is seen (review K-4).
    const decoration = (node: Node) => !!(node instanceof Element ? node : node.parentElement)?.closest('[aria-hidden="true"]');
    const mutation = new MutationObserver((records) => {
      const own = records.filter((r) => !el.contains(r.target)
        && !(r.type === "attributes" && r.attributeName === "style" && ((r.target as HTMLElement).dataset?.deviceList !== undefined || decoration(r.target))));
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
  const label = (fit: PagedList) => fit.dots ? t("Weitere Kacheln: Seite {page} von {pages}", { page: fit.at + 1, pages: fit.pages })
    : fit.more ? t("Weitere Einträge ({n})", { n: fit.more }) : t("Zum Anfang");
  return <div ref={anchor} className="remote-more-anchor">
    {fits.map((fit, index) => <button key={index} type="button" className={`remote-more${fit.dots ? " dots" : ""}`} style={{ top: fit.top, left: fit.left }}
      aria-label={label(fit)} title={label(fit)} onClick={() => turn.current(index)}>
      {fit.dots ? Array.from({ length: fit.pages }, (_, i) => <i key={i} data-on={i === fit.at || undefined} aria-hidden="true" />)
        : <span aria-hidden="true">{fit.more ? t("+{n} weitere", { n: fit.more }) : t("Zum Anfang")}</span>}
    </button>)}
  </div>;
}

/** How the people of a call fit a room of `width` × `height` px: the largest avatars at which everybody fits (with names
 * under them when those fit too), else the smallest avatars in as many rows as there are and the bubble "+N" in the last
 * place. Nothing drawn when not even one avatar fits (the head line still says how many are there); everybody while the
 * room is not laid out yet (width 0). `min`: the smallest avatar (the direct controls: 44, a finger's target). */
export interface DeviceVoiceFit { avatar: number; cols: number; shown: number; more: number; names: boolean }
const VOICE_GAP_X = 8, VOICE_GAP_Y = 6, VOICE_NAME_GAP = 6, VOICE_MIN_AVATAR = 28;
export function fitDeviceVoice(width: number, height: number, count: number, fontScale = 1, min = VOICE_MIN_AVATAR): DeviceVoiceFit {
  if (!(width > 0) || count < 1) return { avatar: 48, cols: Math.max(1, count), shown: count, more: 0, names: true };
  const nameLine = (avatar: number) => Math.ceil(Math.min(14, Math.max(11, avatar * .25)) * fontScale * 1.25);
  const grid = (avatar: number, names: boolean) => {
    const tileW = names ? Math.max(avatar + 24, 64) : avatar, tileH = avatar + (names ? VOICE_NAME_GAP + nameLine(avatar) : 0);
    const cols = Math.max(0, Math.floor((width + VOICE_GAP_X) / (tileW + VOICE_GAP_X)));
    const rows = Math.max(0, Math.floor((height + VOICE_GAP_Y) / (tileH + VOICE_GAP_Y)));
    return { cols, capacity: cols * rows };
  };
  for (const names of [true, false])
    for (let avatar = names ? 64 : Math.max(48, min); avatar >= (names ? Math.max(36, min) : min); avatar -= 2) {
      const g = grid(avatar, names);
      if (g.capacity >= count) return { avatar, cols: Math.min(g.cols, count), shown: count, more: 0, names };
    }
  const g = grid(min, false);
  if (g.capacity < 1) return { avatar: min, cols: 0, shown: 0, more: 0, names: false };
  return { avatar: min, cols: g.cols, shown: g.capacity - 1, more: count - (g.capacity - 1), names: false };
}

const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";

/** The people of a call in the room left below the head line: whole avatars only, "+N" for the rest, never a scrollbar. */
function DeviceVoiceRoom({ members, speaking, self }: { members: DiscordVoiceMember[]; speaking: string[]; self?: string }) {
  const room = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0, scale: 1 });
  useLayoutEffect(() => {
    const el = room.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const sum = (a: string, b: string) => (parseFloat(a) || 0) + (parseFloat(b) || 0);
      const next = { width: el.clientWidth - sum(cs.paddingLeft, cs.paddingRight), height: el.clientHeight - sum(cs.paddingTop, cs.paddingBottom),
        scale: parseFloat(cs.getPropertyValue("--font-scale")) || 1 };
      setBox((b) => (b.width === next.width && b.height === next.height && b.scale === next.scale ? b : next));
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Stable order (you first, then by name): nobody jumps while people talk.
  const sorted = [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
  const fit = fitDeviceVoice(box.width, box.height, sorted.length, box.scale);
  const rest = sorted.slice(fit.shown);
  const style = { "--avatar": `${fit.avatar}px`, gridTemplateColumns: `repeat(${Math.max(1, fit.cols)}, ${fit.names ? Math.max(fit.avatar + 24, 64) : fit.avatar}px)` } as CSSProperties;
  return <div ref={room} className="device-voice-room">
    <ul className="device-voice" data-names={fit.names || undefined} style={style} aria-label={t("Im Sprachkanal")}>
      {sorted.slice(0, fit.shown).map((m) => {
        const name = memberName(m), talking = speaking.includes(m.user.id);
        const deaf = !!(m.voice_state?.deaf || m.voice_state?.self_deaf);
        const muted = deaf || !!(m.mute || m.voice_state?.mute || m.voice_state?.self_mute || m.voice_state?.suppress);
        return <li key={m.user.id} className={`voice-member${talking ? " speaking" : ""}${muted ? " muted" : ""}`}
          aria-label={`${name}${m.user.id === self ? t(" (du)") : ""}${talking ? t(", spricht") : ""}${deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`}>
          <span className="voice-avatar">
            {m.user.avatarData ? <img src={m.user.avatarData} alt="" draggable={false} /> : <span>{initials(name)}</span>}
            {muted && <span className="voice-badge" aria-hidden="true">{deaf ? <HeadphoneOff size={12} /> : <MicOff size={12} />}</span>}
          </span>
          <span className="voice-name" aria-hidden="true">{name}</span>
        </li>;
      })}
      {fit.more > 0 && <li className="device-voice-more" title={rest.map(memberName).join(", ")}
        aria-label={t("{count} weitere im Sprachkanal: {names}", { count: fit.more, names: rest.map(memberName).join(", ") })}>
        <span aria-hidden="true">+{fit.more}</span></li>}
    </ul>
  </div>;
}

/** The device's Discord buttons with the right "Discord bedienen" (lane L8b, R4) and the direct controls (lane L9d):
 * loaded when a card shows them, never with the page's start. */
const DeviceDiscordButtons = lazyPart(() => import("./DiscordControls").then((m) => m.DiscordControls), { frame: () => null });
const DirectCallActions = lazyPart(() => import("../widgets/DiscordCallDirect").then((m) => m.DirectCallActions), { frame: () => null });
const DirectVoiceRoom = lazyPart(() => import("../widgets/DiscordCallDirect").then((m) => m.DirectVoiceRoom), { frame: () => null });
const DiscordCallHint = lazyPart(() => import("../widgets/DiscordCallDirect").then((m) => m.DiscordCallHint), { frame: () => null });
const DirectIdleControls = lazyPart(() => import("../widgets/DiscordCallDirect").then((m) => m.DirectIdleControls), { frame: () => null });

/** Who is in the Discord call: one head line (symbol, channel, how many), the people below in as many rows as fit and
 * "+N" for the rest. Never the panel's three-row raster (it cut the card off on a phone turned in a browser, and its room
 * scrolled). Normal controls (a tablet, a roomy card): the device's own Discord buttons (DiscordControls.tsx, with the
 * right) in a row below the head, the people read-only. Direct controls (a phone, a small card; widgets/direct): the head
 * carries 🎧 and the small red leave button, the people are the switches, "+N" opens the sheet (DiscordCallDirect.tsx).
 * `controls` replaces the buttons (tests). Outside a call the calm idle state (DiscordIdle.tsx) with the buttons, or with
 * the direct controls the favourites as chips. */
export function DiscordCall({ controls }: { controls?: ReactNode } = {}) {
  useDemand("discord");
  // Before any early return (order of hooks): any element of the card for the measurement.
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("discord", root, discordNormalSize) === "direct";
  const link = useLinkState();
  const { discord, discordSpeaking } = useSnapshotOf("discord", "discordSpeaking");
  const members = discord?.voice?.voice_states ?? [];
  const inCall = !!discord?.ready && !!discord.voice?.id;
  const allowed = !!discord?.ready && link?.discordControl === true && (link.tier === "control" || link.tier === "launch");
  if (!inCall) return <DiscordIdle discord={discord} anchor={root}
    controls={controls ?? (allowed ? direct ? <DirectIdleControls discord={discord!} /> : <DeviceDiscordButtons discord={discord} /> : undefined)} />;
  const count = t("{length} im Sprachkanal", { length: members.length });
  const shownCount = <span className="remote-call-count" role="img" aria-label={count} title={count}>
    <span className="remote-call-count-full" aria-hidden="true">{count}</span>
    <span className="remote-call-count-short" aria-hidden="true"><Users size={14} />{members.length}</span>
  </span>;
  const buttons = controls ?? (allowed && !direct ? <DeviceDiscordButtons discord={discord} /> : null);
  return <div ref={root} className="remote-discord remote-call" data-direct={direct || undefined}>
    <div className="remote-call-head">
      <DiscordLogo size={18} />
      <strong className="remote-call-name" title={discord.voice!.name}>{discord.voice!.name}</strong>
      {direct ? <DiscordCallHint direct others={members.length - 1}>{shownCount}</DiscordCallHint> : shownCount}
      {direct && <DirectCallActions discord={discord} />}
    </div>
    {buttons && <div className="remote-call-controls">{buttons}</div>}
    {direct ? <DirectVoiceRoom discord={discord} speaking={discordSpeaking ?? []} count={count} />
      : <DeviceVoiceRoom members={members} speaking={discordSpeaking ?? []} self={discord.user?.id} />}
  </div>;
}

// (agentCounts lives in deviceData.ts beside the counts it reads; the approvals card uses it too.)
export { agentCounts };

// With direct controls the status card is one button: counts and usage limits in a sheet (widgets/infoDirect.tsx);
// the approvals card does the same (DeviceApprovals.tsx, agentsNormalSize).
function AgentStatus({ widget }: { widget: Widget }) {
  useDemand("agents");
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("agents", root, agentsNormalSize) === "direct";
  const provider = widget.config.agent ?? "codex";
  const state = useSnapshot((s) => s[provider]) as AgentState & Partial<AgentCounts>;
  const counts = agentCounts(state);
  const name = provider === "claude" ? "Claude Code" : "Codex";
  return <div ref={root} className="remote-agent" data-waiting={counts.waiting > 0 || undefined}>
    <Bot size={30} strokeWidth={1.4} aria-hidden="true" />
    <strong>{name}</strong>
    <span>{t(state.status)}</span>
    <dl>
      <div><dt>{t("Sitzungen")}</dt><dd>{counts.sessions}</dd></div>
      <div><dt>{t("Aktiv")}</dt><dd>{counts.active}</dd></div>
      <div><dt>{t("Warten auf dich")}</dt><dd>{counts.waiting}</dd></div>
    </dl>
    {direct && <AgentOpen provider={provider} name={name} status={t(state.status)} counts={counts} />}
  </div>;
}
