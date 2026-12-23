// Still pictures of widgets and pages exactly as a phone or tablet draws them. The PC's own dashboard draws the same widgets
// for a mouse and a large screen: the page decides about controls, text sizes and styles (transport.ts hostRole). So one
// more phone page runs out of sight, fed like the preview (preview/previewHost.ts); it shows what is asked for, and its
// cards are copied (stillCopy.ts). That page never reaches the host: what it asks is answered right here, by the PC's window
// (stillAnswers.ts) or not at all, so a picture leases, changes and sends nothing. One page serves all pictures, one batch
// after the other. New ones wait until a list that is being scrolled rests, and until what is in the hand lies in its place.
// The pictures that can be seen are taken anew now and then, while nobody drags, scrolls or types; the page goes when nobody
// shows a picture any more.
import type { AppInfo } from "../../DeckContext";
import { onAnswer } from "../../lastAnswers";
import type { DeviceLayout, Page, Profile, Snapshot, Widget } from "../../types";
import { createPreviewHost, PREVIEW_SRC, type PreviewConfig, type PreviewHost, type PreviewRights, type PreviewScope } from "../../preview/previewHost";
import { PREVIEW_MARKER } from "../../remote/pageRole";
import type { Insets } from "../../shell/useSwipes";
import { createSnapshotStore, type SnapshotStore } from "../../snapshotStore";
import { boxesOf } from "../layout/follow";
import { firstFree } from "../layout/reflow";
import { boardOf, type Form, type Place, type Side, type Size } from "../layout/types";
import { copyCard, copyScreen, type Copy } from "./stillCopy";
import { forgetSheets, sheetsRead } from "./stillSheets";
import { drawUnknown, readBy } from "./stillSketch";

/** What a picture depends on besides the widget: the screen, and how the device draws. */
export interface StillLook {
  key: string;
  /** The screen alone, without how the person has the device drawn. */
  screen: string;
  form: Form;
  side: Side;
  fine: boolean;
  /** The screen on this side, in the device's CSS px. */
  width: number;
  height: number;
  insets: Insets;
  /** The profile as the device gets it (its settings), and what its own layout says about text and controls. */
  profile: Profile;
  layout: Partial<DeviceLayout>;
  scopes: readonly PreviewScope[];
  rights: PreviewRights;
}
/** One widget in `size` cells, or a whole page. `room`: the screen and the cells it takes there. */
export type StillOrder = { key: string; room: string; look: StillLook } & ({ widget: Widget; size: Size } | { page: Page });
export interface Still extends Copy {
  taken: number;
  /** What it was made for (StillOrder.room): on another screen or in another size it would lie. */
  room?: string;
  /** It shows a shape, because the PC does not know yet what the widget asks for. */
  open?: boolean;
  /** One cell of the page's grid, with its share of the gaps. */
  cell: { width: number; height: number };
}
/** What the pictures are made from: the PC window's present data, its answers (undefined: it does not know), its version. */
export interface StillSource { snapshot(): Snapshot; answer(method: string, args: Readonly<Record<string, unknown>>): unknown; version: string; app: AppInfo | null }

/** The page counts as drawn when nothing in it changed for this long. Answers the PC is still being asked for hold a
 * picture up only for a moment; those that come later bring a new one. */
const QUIET_MS = 48, ANSWER_MS = 260, LIMIT_MS = 1600, START_MS = 10_000;
/** The page goes this long after the last picture was put away; the finished pictures stay a while longer, so the studio
 * opened again has them at once. Then they go too: this window is open day and night. */
const REST_MS = 15_000, FORGET_MS = 10 * 60_000;
const LAYOUT = "still";
const most = { batch: 8, kept: 220 };
const frame = () => new Promise<void>((next) => { requestAnimationFrame(() => next()); });
const itemOf = (page: Document, id: string) => page.querySelector<HTMLElement>(`.grid-stack-item[gs-id="${CSS.escape(id)}"] > .grid-stack-item-content`);

/* ---------- the page ---------- */
interface Lab { element: HTMLElement; frame: HTMLIFrameElement; host: PreviewHost; store: SnapshotStore; started: Promise<boolean> }
let lab: Lab | null = null;
let source: StillSource | null = null;

function configOf(from: StillSource, look: StillLook, page: Page): PreviewConfig {
  const { profile, form, fine, insets, scopes, rights } = look;
  const empty = [{ id: "still-none", name: "", widgets: [] }];
  return {
    profile: {
      ...profile,
      // The PC's own pages are not shown there.
      layouts: Object.fromEntries(Object.keys(profile.layouts).map((mode) => [mode, empty])) as unknown as Profile["layouts"],
      settings: { ...profile.settings, autoMode: false, reducedMotion: true },
      deviceLayouts: [{ ...look.layout, id: LAYOUT, name: "", form, mode: "custom", hidden: [], pages: [page], columns: fine ? 24 : 12, orientation: "auto", autoViews: false, startPage: 0 }],
    },
    layoutId: LAYOUT, scopes, rights, version: from.version, app: from.app, insets,
  };
}
/** What the page asked for and was told since its cards came: a card that was told nothing has nothing to show. */
let told = new Set<string>();
/** How many answers it still waits for, and when the last one came. */
let open = 0, answered = 0;
async function tell(method: string, args: unknown): Promise<unknown> {
  const cards = told, known = source?.answer(method, (args ?? {}) as Record<string, unknown>);
  if (known === undefined) throw new Error("A still picture asks for nothing.");
  open++;
  try {
    const answer = await known;
    cards.add(method);
    return answer;
  } finally { open--; answered = performance.now(); }
}

function openLab(from: StillSource, first: PreviewConfig): Lab {
  const element = document.createElement("div"), view = document.createElement("iframe");
  element.className = "still-lab";
  element.setAttribute("aria-hidden", "true");
  element.inert = true;
  element.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;opacity:0;pointer-events:none;z-index:-1;contain:layout style";
  // As in PreviewFrame.tsx: the page's own origin, no navigation, no windows, and the mark that makes it a preview.
  view.setAttribute("sandbox", "allow-scripts allow-same-origin");
  view.setAttribute(PREVIEW_MARKER, "");
  view.tabIndex = -1;
  view.style.cssText = "position:absolute;left:0;top:0;border:0";
  element.append(view);
  let start: (ok: boolean) => void = () => undefined;
  const started = new Promise<boolean>((resolve) => { start = resolve; });
  const timer = window.setTimeout(() => start(false), START_MS);
  const store = createSnapshotStore(from.snapshot());
  const host = createPreviewHost({ target: () => view.contentWindow, events: window, store, call: tell, onSpectrum: () => () => undefined,
    onStarted: () => { window.clearTimeout(timer); start(true); } }, first);
  document.body.append(element);
  view.src = PREVIEW_SRC;
  return { element, frame: view, host, store, started };
}
function closeLab() {
  if (!lab) return;
  const { element, host } = lab;
  lab = standing = null;
  host.dispose();
  element.remove();
}

/** A widget's part that was never shown is on its way: its styles are asked for first, and only then its content comes.
 * Until then its card is empty (lazyPart.tsx; that page tells which parts it still waits for). */
const partComes = (page: Document) => !!(page.defaultView as { partsLoading?: () => unknown } | null)?.partsLoading?.()
  || [...page.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')].some((link) => !link.sheet);
/** A card that begins, or gets something new, is fitted to its size a frame later (that page marks it: RemoteWidgets.tsx);
 * until then all in it may stand there much too small. While the PC is busy that frame comes late. */
const fitComes = (page: Document) => !!page.querySelector("[data-fit-pending]");
/** Waits until the page shows `ids` and stands still; false: it does not show them. */
function settled(page: Document, ids: readonly string[]): Promise<boolean> {
  const view = page.defaultView as (Window & typeof globalThis), begin = performance.now();
  let last = begin;
  const watch = new view.MutationObserver(() => { last = performance.now(); });
  watch.observe(page.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  const there = () => ids.length ? ids.every((id) => (itemOf(page, id)?.offsetWidth ?? 0) > 0) : !!page.querySelector(".app") && !page.querySelector(".grid-stack-item");
  return new Promise((done) => {
    const check = () => {
      const now = performance.now(), ready = there(), waits = open > 0 && now - begin < ANSWER_MS;
      if (partComes(page) || fitComes(page)) last = now;
      if ((!ready || waits || now - Math.max(last, answered) < QUIET_MS) && now - begin < LIMIT_MS) { requestAnimationFrame(check); return; }
      watch.disconnect();
      done(ready);
    };
    requestAnimationFrame(check);
  });
}

/* ---------- the pictures ---------- */
type Listener = (still: Still) => void;
/** Finished pictures, the one used last at the end. */
const kept = new Map<string, Still>();
interface Batch { key: string; orders: StillOrder[]; page: Page }
/** The cards the page shows now: asked for once more, they are only copied again. */
let standing: Batch | null = null;
interface Wish { order: StillOrder; listeners: Set<Listener> }
const wishes = new Map<string, Wish>();
let working = false, users = 0, rest = 0;
/** When a list with pictures or a card moved last, and for how long after that none is begun. A card let go still glides to
 * its place, and the device draws it there. */
let rolled = -Infinity;
const ROLL_MS = 140, LAND_MS = 260, MOVED = 8;

/** Every page and card gets a new id each time: one that is there is the new one, never the one of the batch before. */
let count = 0;
const newId = () => `still-${++count}`;
/** What is asked for: what can be seen now comes first, then the order in which it was asked for. */
function inTurn(): StillOrder[] {
  const sight = new Set([...shown].filter((one) => one.seen()).map((one) => one.order.key));
  return [...wishes.values()].map((wish) => wish.order).sort((a, b) => Number(sight.has(b.key)) - Number(sight.has(a.key)));
}
/** As many of the asked widgets as fit on one page of the first one's screen, or one whole page. */
function nextBatch(): Batch {
  const turn = inTurn(), first = turn[0];
  if ("page" in first) return standing?.key === first.key ? standing : { key: first.key, orders: [first], page: { ...first.page, id: newId(), widgets: first.page.widgets.map((w) => ({ ...w, id: newId() })) } };
  const { look } = first, board = boardOf(look, look.side), taken: Place[] = [], orders: (StillOrder & { widget: Widget; size: Size })[] = [];
  for (const order of turn) {
    if (orders.length === most.batch) break;
    if ("page" in order || order.look.key !== look.key) continue;
    // Two that ask the same are told apart by nothing: one at a time.
    if (readBy[order.widget.kind] && orders.some(({ widget }) => widget.kind === order.widget.kind)) continue;
    const place = firstFree(board, taken, order.size);
    if (!place) continue;
    taken.push(place);
    orders.push(order);
  }
  // Larger than the page: it cannot be drawn there.
  if (!orders.length) return { key: first.key, orders: [first], page: { id: newId(), name: "", widgets: [] } };
  const key = orders.map((order) => order.key).join("\n");
  if (standing?.key === key) return standing;
  const widgets = orders.map(({ widget, size }, i): Widget => {
    // The other side is not looked at; there the card only needs a valid place.
    const place = taken[i], other = { x: 0, y: 0, w: Math.min(size.w, board.rows), h: Math.min(size.h, board.cols) };
    return { ...widget, id: newId(), ...(look.side === "landscape" ? { ...place, portrait: other } : { ...other, portrait: place }) };
  });
  return { key, orders, page: { id: newId(), name: "", widgets, ...(look.fine ? { fine: true as const } : {}) } };
}
function keep(order: StillOrder, still: Still) {
  kept.delete(order.key);
  kept.set(order.key, still);
  if (kept.size > most.kept) kept.delete(kept.keys().next().value!);
  const wish = wishes.get(order.key);
  wishes.delete(order.key);
  for (const listener of wish?.listeners ?? []) listener(still);
}

/** One batch: shown on the page out of sight, then copied. A widget that page does not show has no picture; null: the page
 * does not start at all. */
async function take(from: StillSource, batch: Batch): Promise<(Still | null)[] | null> {
  const { orders, page } = batch, { look } = orders[0], again = batch === standing;
  if (!again) { standing = null; told = new Set(); }
  const config = configOf(from, look, page), fresh = !lab, now = lab ??= openLab(from, config);
  now.frame.style.width = `${look.width}px`;
  now.frame.style.height = `${look.height}px`;
  if (!await now.started) return null;
  if (!fresh) { now.store.set(from.snapshot()); if (!again) now.host.configure(config); }
  const shown = now.frame.contentDocument;
  if (!shown) return [];
  const ids = "page" in orders[0] ? boxesOf(page, look.side).map((box) => box.id) : page.widgets.map((w) => w.id), ok = await settled(shown, ids);
  const grid = shown.querySelector(".grid-stack")?.getBoundingClientRect(), board = boardOf(page, look.side);
  const cell = { width: (grid?.width ?? 0) / board.cols, height: (grid?.height ?? 0) / board.rows };
  if (ok) standing = batch;
  const pictures: (Still | null)[] = [];
  let begin = performance.now();
  for (const [i, order] of orders.entries()) {
    // Never more than a part of a frame at a time.
    if (performance.now() - begin > 6) { await frame(); begin = performance.now(); }
    const card = "page" in order || !ok ? null : itemOf(shown, ids[i]), copy = "page" in order ? copyScreen(shown, document) : card && copyCard(card, document);
    if (copy) drawUnknown(copy.tree, page.widgets, now.store.get(), told);
    const read = "widget" in order ? readBy[order.widget.kind] : undefined;
    pictures.push(copy && { ...copy, taken: Date.now(), room: order.room, cell, open: !!read && !told.has(read) });
  }
  // None is shown before its styles are read.
  return Promise.all(pictures.map(async (still) => (still && await sheetsRead(still.sheets) ? still : null)));
}

async function work() {
  if (working) return;
  working = true;
  // Everything asked for in this moment goes into the first batch.
  await frame();
  while (wishes.size && source) {
    // One picture takes the phone page longer than a frame: whatever moves under the hand comes first.
    if (pressed || performance.now() - rolled < ROLL_MS) { await frame(); continue; }
    const batch = nextBatch();
    let pictures: (Still | null)[] | null = [];
    try { pictures = await take(source, batch); } catch (error) { if (typeof reportError === "function") reportError(error); }
    if (!pictures) { closeLab(); wishes.clear(); break; }
    // What could not be drawn keeps its calm card; it is asked for again when it is shown again.
    batch.orders.forEach((order, i) => { const still = pictures[i]; if (still) keep(order, still); else wishes.delete(order.key); });
  }
  working = false;
  const news = [...late];
  late.clear();
  news.forEach(heard);
}
/** The finished picture, if there is one. */
export const stillNow = (key: string): Still | null => kept.get(key) ?? null;

/** Asks for a picture; `listener` gets it as soon as it is there (again when it is taken anew). Gives back the end of it. */
export function wantStill(from: StillSource, order: StillOrder, listener: Listener): () => void {
  source = from;
  const wish = wishes.get(order.key) ?? { order, listeners: new Set<Listener>() };
  wish.listeners.add(listener);
  wishes.set(order.key, wish);
  void work();
  return () => { wish.listeners.delete(listener); if (!wish.listeners.size && wishes.get(order.key) === wish) wishes.delete(order.key); };
}

/* ---------- fresh pictures ---------- */
/** A picture that can be seen is taken anew after this long, a whole page less often. */
export const FRESH_MS = 10_000;
const PAGE_MS = 60_000, LOOK_MS = 2500;
/** So long after the last drag, scroll or key nothing is taken: whatever the hand does comes first. */
const CALM_MS = 1200;
export interface Shown { order: StillOrder; from(): StillSource; seen(): boolean; listener: Listener }
const shown = new Set<Shown>();
let used = 0, pressed = false;
/** Keeps a picture fresh while it can be seen. */
export function keepFresh(one: Shown): () => void { shown.add(one); return () => { shown.delete(one); }; }
function renew() {
  if (working || pressed || document.hidden || performance.now() - used < CALM_MS) return;
  const age = (order: StillOrder) => { const still = kept.get(order.key); return still ? Date.now() - still.taken : 0; };
  const seen = [...shown].filter((one) => one.seen()), tiles = seen.filter(({ order }) => "widget" in order);
  // All of them at once, so the page keeps its cards from one time to the next.
  if (tiles.some(({ order }) => age(order) >= FRESH_MS)) for (const { order, from, listener } of tiles) wantStill(from(), order, listener);
  else { const page = seen.find(({ order }) => "page" in order && age(order) >= PAGE_MS); if (page) wantStill(page.from(), page.order, page.listener); }
}
/** Answers that came while pictures were made. */
const late = new Set<string>();
/** Something the PC did not know a moment ago is there now: the shapes that wait for it go. */
function heard(method: string) {
  if (working) { late.add(method); return; }
  const waiting = [...shown].filter(({ order }) => "widget" in order && readBy[order.widget.kind] === method && kept.get(order.key)?.open);
  if (!waiting.length) return;
  // A widget that got no answer does not ask again soon: it has to start anew.
  standing = null;
  for (const { order, from, listener } of waiting) wantStill(from(), order, listener);
}
/** What ends when the page goes. */
let stop: (() => void) | null = null;
function start() {
  const over = new AbortController(), on = { capture: true, passive: true, signal: over.signal } as const, busy = () => { used = performance.now(); };
  let from = { x: 0, y: 0 };
  window.addEventListener("pointerdown", ({ clientX: x, clientY: y }) => { pressed = true; from = { x, y }; }, on);
  window.addEventListener("pointerup", ({ clientX: x, clientY: y }) => { if (pressed && Math.hypot(x - from.x, y - from.y) > MOVED) rolled = performance.now() + LAND_MS; }, on);
  for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, () => { pressed = false; busy(); }, on);
  for (const name of ["scroll", "wheel", "keydown"]) window.addEventListener(name, busy, on);
  window.addEventListener("keydown", ({ key }) => { if (key?.startsWith("Arrow")) rolled = performance.now(); }, on);
  window.addEventListener("scroll", ({ target }) => { if (target instanceof Element && target.querySelector(".still")) rolled = performance.now(); }, on);
  const timer = window.setInterval(renew, LOOK_MS), deaf = onAnswer(heard);
  return () => { over.abort(); window.clearInterval(timer); deaf(); pressed = false; };
}
/** While something shows pictures the page stays; the last one gone, it goes too after a while, and later the pictures. */
export function holdLab(): () => void {
  users++;
  window.clearTimeout(rest);
  stop ??= start();
  return () => {
    if (--users) return;
    rest = window.setTimeout(() => {
      closeLab();
      stop?.();
      stop = null;
      rest = window.setTimeout(() => { kept.clear(); forgetSheets(); }, FORGET_MS);
    }, REST_MS);
  };
}
