// A card in the hand on a page of the PC. GridStack moves it with the pointer, writes the places and reports the change;
// what happens to the others is decided by what lies under the pointer (gridDrop.ts), shown while the card is in the hand
// and saved as it was shown. GridStack's own way, pushing the others down, is switched off meanwhile: a full page has no room
// for it. Loaded with the editor's tools (CardTools.tsx); until then GridStack moves cards as before.
import type { GridStack, GridStackNode } from "gridstack";
import { samePlace } from "./devices/layout/reflow";
import type { Board, Box, Place, Size } from "./devices/layout/types";
import { aimAt, planAt, type Aim, type Plan, type Point, type Start } from "./gridDrop";
import { pushNeighbours, type PushEngine } from "./gridPush";

/** The raster shown and every card's smallest size in it, read when a drag begins. */
export interface Raster { board: Board; least: (id: string) => Size }
/** What the page says while a card is in the hand: the card it changes places with, or why nothing is possible. */
export interface Mark {
  kind: "swap" | "small" | "full";
  /** Where the other card goes, or what was aimed at. */
  place: Place;
  /** The card that would get too small. */
  name: string;
  /** Where the pointer is, in px from the corner of the page. */
  pointer: Point;
}
export interface GridDrag {
  /** The page as saved has changed while a card is in the hand. */
  update: (places: ReadonlyMap<string, Place>) => void;
  end: () => void;
}

/** The hand rests this long (ms) before other cards move: crossing the page does not stir it up. */
const REST = 100;
const GLIDE = 180;
/** A reason stays readable for a moment after the card was let go. */
const READ = 2200;

type Node = GridStackNode & { _dirty?: boolean };
/** Internal parts of GridStack's engine (pinned version; gridDrag.test.tsx runs against the real one). */
interface Engine { nodes: Node[]; moveNodeCheck?: (node: Node, to: { resizing?: boolean }) => boolean }

const placeOf = ({ x = 0, y = 0, w = 1, h = 1 }: GridStackNode): Place => ({ x, y, w, h });
const samePlaces = (a: readonly Box[], b: readonly Box[]) => a.every((box, i) => samePlace(box, b[i]));
const samePlan = (a: Plan, b: Plan) => a.kind === b.kind && a.id === b.id && samePlace(a.card, b.card) && samePlace(a.target, b.target) && samePlaces(a.others, b.others);
const calm = (el: Element) => !!el.closest(".reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

const running = new WeakMap<Element, Animation>();
/** Called before cards get new places; the answer, called after it, lets them glide there from where they were seen. Only
 * their position moves: a new size is there at once, as every size costs a card (and its glass) a new layout. */
function glideFrom(cards: readonly HTMLElement[], root: HTMLElement): () => void {
  const from = cards.map((card) => card.getBoundingClientRect());
  return () => {
    for (const card of cards) running.get(card)?.finish();
    if (!cards.length || calm(root)) return;
    const to = cards.map((card) => card.getBoundingClientRect());
    cards.forEach((card, i) => {
      const x = from[i].left + from[i].width / 2 - to[i].left - to[i].width / 2, y = from[i].top + from[i].height / 2 - to[i].top - to[i].height / 2;
      if (Math.abs(x) + Math.abs(y) < 1) return;
      const glide = card.animate?.([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], { duration: GLIDE, easing: "cubic-bezier(.2,.8,.2,1)" });
      if (glide) running.set(card, glide);
    });
  };
}

interface Held {
  start: Start;
  item: HTMLElement;
  /** The other cards on screen, and every card's name. */
  cards: Map<string, HTMLElement>;
  names: Map<string, string>;
  /** From the pointer to the corner of the card, px. */
  grab: Point;
  pointer: Point;
  aim: Aim | null;
  shown: Plan;
  /** What shows as soon as the hand rests. */
  next: { plan: Plan; timer: number } | null;
  /** Lets the card glide from the hand to its place. */
  land: (() => void) | null;
}

export function dragByAim(grid: GridStack, raster: () => Raster, onMark: (mark: Mark | null) => void): GridDrag {
  const root: HTMLElement = grid.el, engine = grid.engine as unknown as Engine, push = engine.moveNodeCheck!;
  let held: Held | null = null, reading = 0, gliding = 0;

  /** What letting go here would do. */
  const look = (own: Held): Plan => {
    const area = root.getBoundingClientRect(), { board } = own.start, cell: Size = { w: area.width / board.cols, h: area.height / board.rows };
    const point = { x: (own.pointer.x - area.left) / cell.w, y: (own.pointer.y - area.top) / cell.h };
    own.aim = aimAt(own.start, cell, point, own.aim);
    return planAt(own.start, own.aim, point, { x: point.x + own.grab.x / cell.w, y: point.y + own.grab.y / cell.h });
  };
  /** Every card at its planned place, in GridStack and on screen. */
  const put = (own: Held, { card, others }: Pick<Plan, "card" | "others">) => {
    const to = new Map<string, Place>([[own.start.card.id, card], ...others.map((box) => [box.id, box] as const)]);
    const moved = engine.nodes.filter((node) => { const place = to.get(String(node.id)); return !!place && !samePlace(place, placeOf(node)); });
    if (!moved.length) return;
    const glide = glideFrom(moved.flatMap((node) => own.cards.get(String(node.id)) ?? []), root);
    for (const node of moved) { const { x, y, w, h } = to.get(String(node.id))!; Object.assign(node, { x, y, w, h, _dirty: true }); }
    // Writes the places of all of them, the empty frame of the card in the hand included.
    pushNeighbours(engine as unknown as PushEngine, []);
    glide();
  };
  const forget = (own: Held) => { window.clearTimeout(own.next?.timer); own.next = null; };
  const show = (own: Held, plan: Plan) => {
    forget(own);
    own.shown = plan;
    put(own, plan);
    const area = root.getBoundingClientRect(), pointer = { x: own.pointer.x - area.left, y: own.pointer.y - area.top };
    onMark(plan.kind === "swap" || plan.kind === "small" || plan.kind === "full"
      ? { kind: plan.kind, place: plan.kind === "swap" ? own.start.card : plan.target, name: own.names.get(plan.id ?? "") ?? "", pointer } : null);
  };
  const startAgain = ({ start: { card, others } }: Held): Plan => ({ kind: "stay", card, others, target: card });
  /** GridStack's own way back: it puts the card back and ends the drag. Not bubbling: only it and `key` below get this one. */
  const back = () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: false })); };

  // On the window and first (capture): the plan is made before GridStack, on the document, moves or ends anything.
  const move = (event: MouseEvent) => {
    const own = held;
    if (!own) return;
    own.pointer = { x: event.clientX, y: event.clientY };
    const plan = look(own);
    if (own.next && samePlan(plan, own.next.plan)) return;
    forget(own);
    if (samePlan(plan, own.shown)) return;
    if ((plan.kind === "stay" || plan.kind === "move") && samePlaces(plan.others, own.shown.others)) show(own, plan);
    else own.next = { plan, timer: window.setTimeout(() => show(own, plan), REST) };
  };
  const release = (event: MouseEvent) => {
    const own = held;
    if (!own) return;
    // What counts is under the pointer now, rested or not.
    own.pointer = { x: event.clientX, y: event.clientY };
    const plan = look(own);
    if (own.next || !samePlan(plan, own.shown)) show(own, plan);
    own.land = glideFrom([own.item], root);
  };
  const key = (event: KeyboardEvent) => {
    const own = held;
    if (!own) return;
    if (!event.bubbles) { show(own, startAgain(own)); own.land = glideFrom([own.item], root); return; }
    // Keys belong to the card in the hand: Escape puts it back and does not end editing, Undo waits, R turns nothing.
    event.stopImmediatePropagation();
    if (event.key === "Escape") { event.preventDefault(); back(); }
  };
  const listen = (on: boolean) => {
    const change = on ? "addEventListener" : "removeEventListener";
    window[change]("mousemove", move as EventListener, true);
    window[change]("mouseup", release as EventListener, true);
    window[change]("keydown", key as EventListener, true);
  };

  const begin = (event: Event, item: HTMLElement) => {
    const { clientX: x, clientY: y } = event as MouseEvent, { board, least } = raster(), own = item.getBoundingClientRect();
    const boxes = engine.nodes.map((node): Box => ({ id: String(node.id), ...placeOf(node) }));
    const card = boxes.find((box) => box.id === item.getAttribute("gs-id"));
    if (!card) return;
    const start: Start = { board, card, others: boxes.filter((box) => box !== card), least }, cards = new Map<string, HTMLElement>(), names = new Map<string, string>();
    for (const { id, el } of engine.nodes) if (el) {
      if (el !== item) cards.set(String(id), el);
      names.set(String(id), el.querySelector("[role=article]")?.getAttribute("aria-label") ?? "");
    }
    held = { start, item, cards, names, grab: { x: own.left - x, y: own.top - y }, pointer: { x, y }, aim: null, shown: { kind: "stay", card, others: start.others, target: card }, next: null, land: null };
    window.clearTimeout(reading);
    onMark(null);
    listen(true);
  };
  const finish = () => {
    const own = held;
    if (!own) return;
    held = null;
    forget(own);
    listen(false);
    // The glass of the cards stays plain until they lie still (cardTools.css).
    root.dataset.gliding = "";
    window.clearTimeout(gliding);
    gliding = window.setTimeout(() => { delete root.dataset.gliding; }, GLIDE + 20);
    own.land?.();
    if (own.shown.kind === "small" || own.shown.kind === "full") reading = window.setTimeout(() => onMark(null), READ);
    else onMark(null);
  };

  engine.moveNodeCheck = (node, to) => (held && !to.resizing ? false : push.call(engine, node, to));
  grid.on("dragstart", begin).on("dragstop", finish);
  return {
    update(places) {
      const own = held;
      if (!own) return;
      const boxes = [own.start.card, ...own.start.others];
      if (places.size !== boxes.length || boxes.some((box) => !samePlace(places.get(box.id), box))) return back();
      // The same page, written anew: Grid.tsx compares it with GridStack's places right now and has nothing to do.
      for (const node of engine.nodes) { const box = boxes.find(({ id }) => id === String(node.id)); if (box) Object.assign(node, placeOf(box)); }
      queueMicrotask(() => { if (held === own) put(own, own.shown); });
    },
    end() {
      if (held && grid.el) back();
      finish();
      window.clearTimeout(reading);
      window.clearTimeout(gliding);
      delete root.dataset.gliding;
      grid.off("dragstart").off("dragstop");
      delete engine.moveNodeCheck;
    },
  };
}
