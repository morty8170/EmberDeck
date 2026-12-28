// The real widgets of a phone or tablet as still pictures: one widget (StillWidget: the shelf, the card in the hand) or a
// whole page (StillPage: the pages beside the device). They look exactly as on the device, only smaller, because the
// phone's own page drew them (stillLab.ts), with what the PC's window knows (stillAnswers.ts). A picture takes no tap and
// moves nothing; it is made when it comes near the visible part, is taken anew now and then while it can be seen, and stays
// when the widget's settings change until the new one is there.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { useDeckStatus, useInbox, useProfile, useSnapshotStore } from "../../DeckContext";
import { screenView } from "../../preview/deviceScreen";
import { deviceSizes } from "../../preview/deviceSizes";
import { newWidget } from "../../profile";
import type { DeviceLayout, Page, Profile, WidgetConfig, WidgetKind } from "../../types";
import { WidgetIcon } from "../../widgets";
import { displayOf } from "../displayOf";
import { boxesOf } from "../layout/follow";
import { boardOf, type Side, type Size } from "../layout/types";
import { everythingGranted } from "../newDeviceRights";
import type { StudioDevice } from "./contract";
import { knownAnswer } from "./stillAnswers";
import { copyAgain, renewCopy } from "./stillCopy";
import { FRESH_MS, holdLab, keepFresh, stillNow, wantStill, type Still, type StillLook, type StillOrder, type StillSource } from "./stillLab";
import "./still.css";

/* ---------- how the device draws ---------- */
const numbers = new Map<string, number>();
let given = 0;
/** A short word for a long text. No number is given twice, so after many texts the list may start anew: at most a picture
 * is made once more. */
const numberOf = (text: string) => {
  let n = numbers.get(text);
  if (n === undefined) { if (numbers.size > 300) numbers.clear(); numbers.set(text, n = ++given); }
  return n;
};
const settingsKeys = new WeakMap<object, string>();
/** The settings and shortcuts in one short word: another word, another look. */
function profileKey(profile: Profile): string {
  let key = settingsKeys.get(profile);
  if (key === undefined) settingsKeys.set(profile, key = String(numberOf(JSON.stringify([profile.settings, profile.shortcuts]))));
  return key;
}
const layoutOf = (profile: Profile, device: StudioDevice) => profile.deviceLayouts?.find((l) => l.id === device.info?.layoutId);

/** What the device shows on a side: the size of its page and the edges it keeps free, as the stage has them. */
export function screenOf(device: StudioDevice, side: Side) {
  const { width, height, form, size } = device;
  if (size) return screenView(size, side);
  const { reported, typical } = displayOf(device.info);
  return screenView({ width, height, form, look: (reported ?? deviceSizes[typical]).look }, side);
}
/** `whole`: a page as it is on this device, with its rights; otherwise a widget with everything it can show (on the shelf it
 * shows what it is, whatever this device may do). */
function lookOf(profile: Profile, device: StudioDevice, side: Side, fine: boolean, whole: boolean): StillLook {
  const { rights: held } = displayOf(device.info), own: Partial<DeviceLayout> = layoutOf(profile, device) ?? {};
  const { width, height, insets } = screenOf(device, side), design = device.info?.interfaceDesign;
  const layout: Partial<DeviceLayout> = { fontScale: own.fontScale, controlMode: own.controlMode, island: "off" };
  const { scopes, rights } = !whole ? everythingGranted : device.info && held ? { scopes: device.info.scopes, rights: held } : device.grants ?? everythingGranted;
  const screen = [device.form, side, fine, width, height, Object.values(insets)].join("|");
  const key = [screen, profileKey(profile), design ?? "", layout.fontScale, layout.controlMode, whole ? JSON.stringify([scopes, rights]) : ""].join("|");
  return { key: String(numberOf(key)), screen: String(numberOf(screen)), form: device.form, side, fine, width, height, insets, layout, scopes, rights,
    profile: design ? { ...profile, settings: { ...profile.settings, interfaceDesign: design } } : profile };
}

/** One cell of a page on this device in its own CSS px, its share of the gaps included; a card is that much less the gap
 * of 12. As measured in a picture, before the first one as the phone page lays it out. */
export const stillGap = 12;
const cells = new Map<string, Size>();
export function cellOf(device: StudioDevice, side: Side, fine = false): Size {
  const known = cells.get(cellKey(device, side, fine));
  if (known) return known;
  const { width, height, insets } = screenOf(device, side), board = boardOf({ fine }, side);
  return { w: (width - insets.left - insets.right - stillGap) / board.cols, h: (height - Math.max(insets.top, 12) - Math.max(insets.bottom, 12) - 27) / board.rows };
}
function cellKey(device: StudioDevice, side: Side, fine: boolean): string {
  const { width, height, insets } = screenOf(device, side);
  return [device.info?.id ?? "", width, height, insets.top, insets.right, insets.bottom, insets.left, side, fine].join(" ");
}
const learners = new Set<() => void>();
/** Measured in a picture that was made for this screen. */
function learnCell(key: string, { width: w, height: h }: Still["cell"]) {
  const old = cells.get(key);
  if (!w || (old && Math.abs(old.w - w) < .05 && Math.abs(old.h - h) < .05)) return;
  cells.set(key, { w, h });
  for (const tell of learners) tell();
}
const onLearn = (tell: () => void) => { learners.add(tell); return () => { learners.delete(tell); }; };
/** cellOf for a component: it is drawn again once the size is known more exactly. */
export function useCell(device: StudioDevice, side: Side, fine = false): Size {
  const key = cellKey(device, side, fine);
  useSyncExternalStore(onLearn, () => cells.get(key));
  return cellOf(device, side, fine);
}

/* ---------- a picture for a component ---------- */
/** `near`: true from the moment the element comes near the visible part of its list; `seen`: whether it can be seen now. */
function useNear(box: RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false), seen = useRef(false);
  useEffect(() => {
    const element = box.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    // Lists scroll inside the page: the margin counts for them (scrollMargin), for the page itself the other one does.
    const watch = new IntersectionObserver((entries) => { const inside = entries.at(-1)!.isIntersecting; if (near) seen.current = inside; else if (inside) setNear(true); },
      (near ? {} : { rootMargin: "260px", scrollMargin: "260px" }) as IntersectionObserverInit);
    watch.observe(element);
    return () => { watch.disconnect(); seen.current = false; };
  }, [near, box]);
  return { near, seen };
}
/** The picture of `order`. While a new one is made the one before stays, if it was made for the same screen and size. */
function useStill(order: StillOrder | null, seen: RefObject<boolean>): Still | null {
  const store = useSnapshotStore(), { version, app } = useDeckStatus(), { notifications } = useInbox();
  const [still, setStill] = useState<Still | null>(() => order && stillNow(order.key));
  const latest = useRef(order);
  latest.current = order;
  const source = useRef<StillSource>(null!);
  source.current = { snapshot: store.get, answer: (method, args) => knownAnswer(method, args, notifications), version, app };
  useEffect(() => holdLab(), []);
  useEffect(() => {
    const own = latest.current;
    if (!own) return;
    const now = stillNow(own.key);
    if (now) setStill(now);
    const leave = now && Date.now() - now.taken < FRESH_MS ? undefined : wantStill(source.current, own, setStill);
    const rest = keepFresh({ order: own, from: () => source.current, seen: () => seen.current, listener: setStill });
    return () => { leave?.(); rest(); };
  }, [order?.key, seen]);
  return !order || still?.room === order.room ? still : stillNow(order.key);
}

/** Pictures go into the page a few per frame, so a list never stands still for them. */
const tasks: (() => void)[] = [];
function step() {
  const begin = performance.now();
  do tasks.shift()?.(); while (tasks.length && performance.now() - begin < 6);
  if (tasks.length) requestAnimationFrame(step);
}
function soon(task: () => void): () => void {
  let live = true;
  if (tasks.push(() => { if (live) task(); }) === 1) requestAnimationFrame(step);
  return () => { live = false; };
}

/** The picture itself: the copied elements in a shadow root with the phone's styles. `now`: before the next frame is
 * painted (a card taken into the hand). */
export function Paper({ still, scale, now = false }: { still: Still; scale: number; now?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (now ? (task: () => void) => { task(); } : soon)(() => {
    const element = box.current;
    if (!element) return;
    const root = element.shadowRoot ?? element.attachShadow({ mode: "open" }), old = root.firstElementChild, tree = copyAgain(still.tree);
    if (root.adoptedStyleSheets.length !== still.sheets.length || still.sheets.some((sheet, i) => sheet !== root.adoptedStyleSheets[i])) root.adoptedStyleSheets = still.sheets;
    if (old) renewCopy(old, tree); else root.append(tree);
    // Its layout belongs to this turn's time.
    void element.offsetWidth;
    element.dataset.drawn = `${still.taken}`;
  }), [still, now]);
  return <div ref={box} className="still-paper" style={{ width: still.width, height: still.height, transform: scale === 1 ? undefined : `scale(${scale})` }} />;
}

export interface StillWidgetProps {
  device: StudioDevice;
  kind: WidgetKind;
  /** Its settings; without them those of a new widget. */
  config?: WidgetConfig;
  /** Its cells on this side of a page, and whether that page has the fine cells. */
  size: Size;
  side: Side;
  fine?: boolean;
  /** px of the PC window for one px of the device (the stage: how much the device is scaled down). */
  scale: number;
  className?: string;
  style?: CSSProperties;
}
/** One real widget as on the device. It takes the room of its card: size × cell − gap, times the scale. */
export function StillWidget({ device, kind, config, size, side, fine = false, scale, className = "", style }: StillWidgetProps) {
  const box = useRef<HTMLDivElement>(null), { near, seen } = useNear(box), profile = useProfile();
  const { w, h } = size, order = useMemo<StillOrder | null>(() => {
    if (!near) return null;
    const look = lookOf(profile, device, side, fine, false), widget = { ...newWidget(kind), ...(config ? { config } : {}) };
    return { key: `${look.key} ${kind} ${w}x${h} ${JSON.stringify(widget.config)}`, room: `${look.screen} ${w}x${h}`, look, widget, size: { w, h } };
  }, [near, profile, device, side, fine, kind, config, w, h]);
  const still = useStill(order, seen), cell = useCell(device, side, fine);
  useEffect(() => { if (still && still.room === order?.room) learnCell(cellKey(device, side, fine), still.cell); }, [still, order?.room, device, side, fine]);
  const width = (w * cell.w - stillGap) * scale, height = (h * cell.h - stillGap) * scale;
  // The picture of these very settings, not the one before that stays until then (editor/StudioEditor.tsx).
  const now = still && order && stillNow(order.key) === still ? `${still.taken}` : undefined;
  return <div ref={box} className={`still ${className}`} inert aria-hidden="true" data-kind={kind} data-ready={still ? "" : undefined} data-now={now} style={{ ...style, width, height, "--still": scale } as CSSProperties}>
    <span className="still-wait"><WidgetIcon kind={kind} /></span>
    {still && <Paper still={still} scale={width / still.width} />}
  </div>;
}

/** A whole page as on the device, `width` px wide. */
export function StillPage({ device, page, side, width, className = "", style }: { device: StudioDevice; page: Page; side: Side; width: number; className?: string; style?: CSSProperties }) {
  const box = useRef<HTMLDivElement>(null), { near, seen } = useNear(box), profile = useProfile();
  const order = useMemo<StillOrder | null>(() => {
    if (!near) return null;
    const look = lookOf(profile, device, side, page.fine === true, true);
    return { key: `${look.key} page ${JSON.stringify([page.widgets.map(({ kind, config, x, y, w, h, portrait }) => [kind, config, x, y, w, h, portrait]), page.follow])}`, room: look.screen, look, page };
  }, [near, profile, device, side, page]);
  const still = useStill(order, seen);
  const screen = screenOf(device, side), scale = width / screen.width, board = boardOf(page, side);
  return <div ref={box} className={`still still-page ${className}`} inert aria-hidden="true" data-ready={still ? "" : undefined}
    style={{ ...style, width, height: screen.height * scale, "--still": scale } as CSSProperties}>
    {!still && <span className="still-blocks">{boxesOf(page, side).map((b) => <i key={b.id}
      style={{ left: `${b.x / board.cols * 100}%`, top: `${b.y / board.rows * 100}%`, width: `${b.w / board.cols * 100}%`, height: `${b.h / board.rows * 100}%` }} />)}</span>}
    {still && <Paper still={still} scale={width / still.width} />}
  </div>;
}
