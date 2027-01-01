// A request that waits after its dialog was put off: one tap away until it is answered, and nothing on the screen moves for it.
//  - "KI-Center" in the menu bar becomes the request, in a bar without it "Meldungen", whose list has the requests as well
//    (Dock.tsx): same button, same place, same width.
//  - With a window above the bar, the notice stands in the free room of the window's head line, or below a small window.
//  - Only where neither is there (the layout editor, a bar without both, a head line that is full) it gets a row of its own at
//    the lower end (styles/panel-only.css). That row makes the page lower, so it comes and goes only while no finger is down.
// While everything that waits already stands there with its own button – an agent's card, the Development page, the KI-Center's
// dock – there is no notice at all. Whether it does is looked up on the screen itself (agents/open.ts marks the buttons,
// showsRequest), not worked out: a card may be on another page, too small for its button, under a window or in the layout
// editor. Only a button that can really be pressed counts; whatever is in doubt leaves the notice. The PC's alone (bundleBudget.ts).
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { describeRequest } from "../AgentDialogs";
import { revealHidden } from "../externalApproval";
import { t } from "../i18n";
import { emWidth, linesOf } from "../textWidth";
import { dockLabels, type PendingRequest } from "../types";

/** How often it is looked up again: a card that slides away or changes its size tells nobody. */
const lookMs = 400;
/** How long after the last touch the page may get another height. */
export const calmMs = 600;
/** A finger nothing is heard of for so long is no finger any more (its end was lost with what it stood on). */
const lostMs = 10_000;
/** Large enough for a finger (44 px, a little less for a card on a small panel). */
const least = 36;
/** The notice in a window's head line, and the space around it. */
const headHeight = 44, headSpace = 8;
/** What the notice takes at the lower end (--pill-row, styles/panel-only.css). */
const rowHeight = 60;

/* ---------------- what the screen shows ---------------- */

const shown = (element: Element) => !(element as HTMLElement).checkVisibility || (element as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true });
/** Whether a person can press `button` now: whole on the screen, visible, and nothing above it (what `passing` names aside). */
export function pressable(button: HTMLElement, passing = ".pending-float"): boolean {
  if (!button.isConnected || button.closest("[inert]") || button.matches(":disabled, [aria-disabled=true]") || typeof document.elementsFromPoint !== "function" || !shown(button)) return false;
  const { left, top, right, bottom, width, height } = button.getBoundingClientRect();
  if (width < least || height < least || left < 0 || top < 0 || right > window.innerWidth || bottom > window.innerHeight) return false;
  return [.12, .5, .88].every((share) => {
    const above = document.elementsFromPoint(left + width * share, top + height / 2).find((one) => !one.closest(passing));
    return !!above && button.contains(above);
  });
}
/** Those of `requests` that nothing on the screen offers. */
export function notShown<T extends Pick<PendingRequest, "key">>(requests: readonly T[]): T[] {
  const buttons = [...document.querySelectorAll<HTMLElement>("[data-shows-request]")];
  return requests.filter(({ key }) => !buttons.some((button) => button.dataset.showsRequest === key && pressable(button)));
}

/** The entries of the menu bar that can stand for a request, the first one the bar has. */
const entryItems = ["agents", "notifications"] as const;
type EntryItem = typeof entryItems[number];
const placeOf = (item: EntryItem) => `.deck-dock > [data-dock=${item}]`, entryPlace = entryItems.map(placeOf).join();
const entryNow = () => { for (const item of entryItems) { const button = document.querySelector<HTMLElement>(placeOf(item)); if (button) return { item, button }; } };
/** What lies over the menu bar for a moment only, or is a small panel somebody has just opened: no reason to go elsewhere. */
const passing = ".pending-float, .toast-stack, .banner-layer, .studio-popover, .mixer-apps-layer";

const solid = "button, a, input, select, textarea, svg, img, video, canvas";
/** The stretches of free room, from the right, between `left` and `right` with these parts taken. */
export function freeStretches(taken: readonly (readonly [number, number])[], left: number, right: number): [number, number][] {
  const free: [number, number][] = [];
  let from = left;
  for (const [start, end] of [...taken].sort((a, b) => a[0] - b[0])) { if (start > from) free.push([from, Math.min(start, right)]); from = Math.max(from, end); }
  if (right > from) free.push([from, right]);
  return free.reverse();
}
/** Free room for the notice in the head line of a window, beside its close button: whole, else short; null: there is none. */
function headRoom(frame: HTMLElement, whole: number, short: number): Room | null {
  const close = [...frame.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === t("Schließen") && button.getBoundingClientRect().height);
  if (!close) return null;
  const box = frame.getBoundingClientRect(), x = close.getBoundingClientRect(), top = Math.round(x.top + (x.height - headHeight) / 2), bottom = top + headHeight;
  const crosses = (r: DOMRect) => r.width > 2 && r.height > 2 && r.bottom > top && r.top < bottom;
  const taken: [number, number][] = [];
  for (const one of frame.querySelectorAll("*")) {
    if (one === close || close.contains(one) || !crosses(one.getBoundingClientRect())) continue;
    const words = [...one.childNodes].filter((node) => node.nodeType === 3 && node.textContent!.trim());
    const rects = one.matches(solid) ? [one.getBoundingClientRect()] : words.flatMap((node) => { const range = document.createRange(); range.selectNodeContents(node); return [...range.getClientRects()]; }).filter(crosses);
    if (!rects.length || !shown(one)) continue;
    // (A page that scrolls ends at its own edge, not under the head.)
    let up = one.parentElement;
    while (up && up !== frame && (getComputedStyle(up).overflowY === "visible" || crosses(up.getBoundingClientRect()))) up = up.parentElement;
    if (up === frame) for (const r of rects) taken.push([r.left, r.right]);
  }
  const free = freeStretches(taken, box.left + 4, x.left), fits = (width: number) => free.find(([from, to]) => to - from >= width + 2 * headSpace);
  const place = fits(whole) ?? fits(short);
  return place ? { top, right: Math.round(window.innerWidth - place[1] + headSpace), most: Math.floor(place[1] - place[0] - 2 * headSpace), short: !fits(whole) } : null;
}

/* ---------------- fingers ---------------- */

/** Which fingers (or a mouse button) are down and since when none is. `after`: runs once it has been calm for a moment. */
function useHands(after: () => void) {
  const hands = useRef({ down: new Map<number, { heard: number; on: EventTarget | null }>(), last: -Infinity });
  useEffect(() => {
    const { current } = hands, options = { capture: true, passive: true };
    let timer = 0;
    const down = (event: PointerEvent) => { current.down.set(event.pointerId, { heard: performance.now(), on: event.target }); };
    const up = (event: PointerEvent) => {
      if (!current.down.delete(event.pointerId)) return;
      current.last = performance.now();
      window.clearTimeout(timer);
      timer = window.setTimeout(after, calmMs + 5);
    };
    const move = (event: PointerEvent) => {
      const finger = current.down.get(event.pointerId);
      if (!finger) return;
      if (event.pointerType === "mouse" && !event.buttons) up(event); else finger.heard = performance.now();
    };
    window.addEventListener("pointerdown", down, options);
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", up, options);
    window.addEventListener("pointercancel", up, options);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", down, options);
      window.removeEventListener("pointermove", move, options);
      window.removeEventListener("pointerup", up, options);
      window.removeEventListener("pointercancel", up, options);
    };
  }, [after]);
  return useRef({
    /** No finger down, and none for a moment. */
    calm: () => {
      const { down, last } = hands.current, now = performance.now();
      for (const [id, { heard }] of down) if (now - heard > lostMs) down.delete(id);
      return !down.size && now - last >= calmMs;
    },
    on: (place: string) => [...hands.current.down.values()].some(({ on }) => on instanceof Element && !!on.closest(place)),
  }).current;
}

/* ---------------- the notice ---------------- */

interface Room { top: number; right: number; most: number; short: boolean }
/** `keys`: the requests it stands for, the one a tap opens first. `frame`: the window it belongs to, in its head line or below it. */
interface Notice { at: "none" | "entry" | "head" | "below" | "row"; keys: string; item?: EntryItem; room?: Room; frame?: Element }
const nothing: Notice = { at: "none", keys: "" };
const same = (a: Notice, b: Notice) => a.at === b.at && a.keys === b.keys && a.item === b.item && a.frame === b.frame && a.room?.top === b.room?.top && a.room?.right === b.room?.right && a.room?.most === b.room?.most && a.room?.short === b.room?.short;

/** The menu bar's entry `item` while it stands for a request. */
export interface DockAsks { item: EntryItem; spoken: string; face: ReactNode; open: () => void }

/** What the entry shows: the shield with the words where they have room without anything growing, else with the number. */
function EntryFace({ item, label, count }: { item: EntryItem; label: string; count: number }) {
  const word = useRef<HTMLElement>(null), [fits, setFits] = useState(false);
  useLayoutEffect(() => {
    const button = word.current?.closest("button");
    if (!button) return;
    const measure = () => {
      const style = getComputedStyle(button), size = parseFloat(style.fontSize) || 16, sign = button.querySelector("svg")?.getBoundingClientRect().width ?? 0, px = (value: string) => parseFloat(value) || 0;
      const room = button.clientWidth - sign - px(style.columnGap) - px(style.paddingLeft) - px(style.paddingRight) - 2, height = button.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
      setFits(linesOf(label, room / size, emWidth(Number(style.fontWeight) || 600, 20)) <= Math.min(2, Math.floor(height / (size * 1.15))));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(button);
    return () => watch.disconnect();
  }, [label]);
  // (The first span is the entry's own name: the bar goes on measuring that one, dockFit.ts, so the others keep their names.)
  return <><ShieldAlert size={23} aria-hidden="true" /><span className="dock-asks-name">{dockLabels[item]}</span><b ref={word} className="dock-asks-word" hidden={!fits}>{label}</b><b className="dock-asks-count">{count}</b></>;
}

export function RequestNotice({ requests, quiet, onOpen, onEntry }: {
  requests: readonly PendingRequest[];
  /** "open": the dialog of a request is there. "standby": Standby says itself who waits. */
  quiet: "open" | "standby" | "";
  onOpen: (key: string) => void;
  /** The menu bar's entry becomes the request, or is itself again (null). */
  onEntry: (asks: DockAsks | null) => void;
}) {
  const [notice, setNotice] = useState(nothing), now = useRef(nothing), props = useRef({ requests, quiet, onOpen, onEntry });
  const open = useCallback(() => {
    const waiting = props.current.requests.filter((one) => !one.stale), key = now.current.keys.split("\n").find((one) => waiting.some((request) => request.key === one));
    if (key) props.current.onOpen(key);
  }, []);
  const wanted = useCallback((): Notice => {
    // The row keeps its place below the dialog: that must not move either.
    if (props.current.quiet === "open" && now.current.at === "row") return now.current;
    const waiting = props.current.quiet ? [] : notShown(props.current.requests.filter((one) => !one.stale));
    if (!waiting.length) return nothing;
    const keys = waiting.map(({ key }) => key).join("\n"), entry = entryNow();
    if (entry && pressable(entry.button, passing)) return { at: "entry", keys, item: entry.item };
    const frame = [...document.querySelectorAll<HTMLElement>(".dialog-backdrop > *")].at(-1);
    if (frame) {
      const size = Math.min(21, Math.max(14, 16 * (parseFloat(getComputedStyle(frame).getPropertyValue("--font-scale")) || 1)));
      const room = headRoom(frame, emWidth(600, 20)(labelOf(waiting.length)) * size + 64, 76);
      if (room) return { at: "head", keys, room, frame };
      if (frame.getBoundingClientRect().bottom <= window.innerHeight - rowHeight) return { at: "below", keys, frame };
    }
    return { at: "row", keys };
  }, []);
  const hands = useRef<ReturnType<typeof useHands>>(null!);
  const look = useCallback((turned = false) => {
    const next = wanted(), before = now.current;
    if (same(before, next)) return;
    const take = (one: Notice) => { now.current = one; setNotice(one); };
    // The row changes the page's height, and a notice at a window must not appear under a finger either: both wait for calm
    // (but a page that was turned, and Standby, is another one anyway). The entry waits only for the finger on it.
    const row = (before.at === "row") !== (next.at === "row"), waits = !turned && props.current.quiet !== "standby" && (row || next.frame ? !hands.current.calm() : hands.current.on(entryPlace));
    if (!waits) take(next);
    // Its window is gone: so is the notice.
    else if (before.frame && !before.frame.isConnected) take(nothing);
  }, [wanted]);
  hands.current = useHands(look);
  const waits = !quiet && requests.some((one) => !one.stale);
  // Before the picture, so neither a notice nobody needs nor a window without it flashes up: whenever the page is drawn anew, and
  // when a window opens or closes (it hangs in the app's root).
  useLayoutEffect(() => { props.current = { requests, quiet, onOpen, onEntry }; look(); });
  useEffect(() => {
    if (!waits) return;
    const again = () => look(), turned = () => look(true);
    const timer = window.setInterval(again, lookMs), windows = new MutationObserver(again), root = document.querySelector(".app");
    if (root) windows.observe(root, { childList: true });
    window.addEventListener("resize", turned);
    return () => { window.clearInterval(timer); windows.disconnect(); window.removeEventListener("resize", turned); };
  }, [look, waits]);

  const keys = notice.keys.split("\n"), standsFor = requests.filter(({ key }) => keys.includes(key)), first = standsFor[0], label = labelOf(Math.max(1, keys.length)), spoken = first ? `${label}: ${spokenOf(first)}` : label;
  const entry = notice.at === "entry" ? notice.item : undefined;
  useLayoutEffect(() => {
    if (entry) props.current.onEntry({ item: entry, spoken, open, face: <EntryFace item={entry} label={label} count={keys.length} /> });
    else props.current.onEntry(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the number stands in the words
  }, [entry, spoken, label, open]);
  useEffect(() => () => props.current.onEntry(null), []);

  if (notice.at === "none" || entry) return null;
  const { room } = notice;
  return <button type="button" className="pending-float" data-in={notice.at} inert={!!quiet || undefined} aria-label={spoken} onClick={open}
    style={room ? { top: room.top, right: room.right, maxWidth: room.most } : undefined}>
    <ShieldAlert size={22} aria-hidden="true" />
    <span>{room?.short ? <strong>{keys.length}</strong> : <strong>{label}</strong>}
      {!room && <small>{[...new Set(standsFor.map((request) => request.agent))].join(" · ")} {" "}{t("· Tippen zum Öffnen")}</small>}</span>
  </button>;
}

const labelOf = (count: number) => (count === 1 ? t("Freigabe wartet") : t("{pending} Freigaben warten", { pending: count }));
/** Who asks for what, in a sentence's length: "Claude Code, Befehl ausführen: npm test". */
function spokenOf(request: PendingRequest): string {
  const says = describeRequest(request), detail = says?.detail ? revealHidden(says.detail).text.slice(0, 160) : "";
  return [request.agent, says ? [says.title, detail].filter(Boolean).join(": ") : t("Der Agent braucht deine Antwort")].join(", ");
}
