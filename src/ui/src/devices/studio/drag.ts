// What the hand does with a widget in the studio, one gesture at a time: from the shelf onto the device, on the device from
// place to place, onto a page in the list at the right, back to the shelf (that takes it off the device), and pulling the
// chosen card larger or smaller at its edges and corners.
//
// - Mouse and pen take something up after 5 px, a finger after a hold of 250 ms; less than that stays a click. Letting go
//   writes once. Escape, letting go beside everything, a cancelled touch and a hidden window change nothing.
// - The pointer is captured by the layer over the studio (HandLayer.tsx): what was pressed may be drawn anew or go meanwhile.
// - What is in the hand is moved directly, once per frame. React only hears when the place it would take is another one;
//   then the other cards glide there on the device (stageFrame.ts).
// - Where something can go is the layout core's answer (layout/model.ts), asked for only when another cell lies under the
//   hand.
import { flushSync } from "react-dom";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { WidgetKind } from "../../types";
import { boxesOf, placeOf } from "../layout/follow";
import { addToPage, dropMove, dropNew, moveToPage, nothingKnown, pageOf, planMove, planNew, planResize, widgetOf, type Known, type NewWidget, type Plan } from "../layout/model";
import { samePlace } from "../layout/reflow";
import { sameSize, type Box, type PageSet, type Place, type Side, type Size } from "../layout/types";
import type { StageFrame, StageGeometry } from "./stageFrame";
import type { Still } from "./stillLab";

export const HOLD_MS = 250;
/** Resting this long on a page in the list turns the stage to it. */
export const REST_MS = 400;
const MOUSE_SLOP = 5, TOUCH_SLOP = 9, GRIP_SLOP = 3;
/** A finger would cover the card: it is held a little above. */
const FINGER_LIFT = 18;
/** Another place counts once the hand stayed there this long: a quick move across the page does not shuffle every card. */
const SETTLE_MS = 55;
const LAND_MS = 210;
/** The device counts this far around its screen. */
const AROUND = 24;
/** Over a page of the list and over the shelf the card gets this small, so what lies under it can be seen; over a place
 * smaller than itself it shrinks at most this far. */
const OVER_PAGE = .36, OVER_SHELF = .6, OVER_LESS = .84;

/** A widget in the hand: from the shelf (`id` null) or a card of the device. */
export interface Hand { kind: WidgetKind; name: string; id: string | null }
/** Where it would go now. */
export type Spot =
  | { at: "stage"; page: number; /** Null: no room there. */ plan: Plan | null }
  | { at: "page"; page: number; room: boolean }
  | { at: "shelf" };
export interface Carry {
  what: "card";
  hand: Hand;
  /** With its settings, for the picture in the hand. */
  widget: NewWidget;
  /** Its cells on the side shown and its px at the device's size on the stage. */
  size: Size;
  fine: boolean;
  width: number;
  height: number;
  /** px of the window for one px of the device. */
  scale: number;
  radius: number;
  /** Where in it the hand holds it (0 to 1). */
  grab: { x: number; y: number };
  /** The card exactly as it lies on the device; null: the layer draws the widget itself. */
  picture: Still | null;
  /** In the hand, on the way to its place, or on the way back to where it came from. */
  phase: "drag" | "land" | "back";
  spot: Spot | null;
  /** The stage shows the page "Neue Seite" would add. */
  fresh: boolean;
}
/** Which edges of the card follow the hand. */
export type Grip = readonly [dx: -1 | 0 | 1, dy: -1 | 0 | 1];
/** A card pulled at its edge: the place it gets, and whether it cannot follow the hand any further. */
export interface Pull { what: "size"; id: string; page: number; grip: Grip; place: Place; limited: boolean }
export type Gesture = Carry | Pull;

/** What the studio is and does for a gesture (store.ts). */
export interface DragPorts {
  set: PageSet;
  side: Side;
  page: number;
  showPage(index: number): void;
  select(id: string | null): void;
  /** Writes new pages, as one step; false: refused, with a message. */
  write(next: PageSet, options: { page?: number; select?: string | null; message?: string }): boolean;
  /** Says that a page has no room for it. */
  refuse(name: string, page: number): void;
  /** The message that it went to another page. */
  sent(name: string, page: number): string;
  remove(id: string): void;
  /** Its size in cells on the page shown. */
  sizeOf(widget: NewWidget): Size;
}
/** The layer over the studio (HandLayer.tsx). */
export interface HandPlace { root: HTMLElement; ghost(): HTMLElement | null }
/** The stage (StageOverlay.tsx). */
export interface StagePlace {
  element: HTMLElement;
  frame: StageFrame;
  /** A picture of a card as it lies on the device. */
  picture(id: string): Still | null;
}

interface Point { x: number; y: number }
interface Edges { left: number; top: number; right: number; bottom: number }
interface Running {
  stop(): void;
  /** Ends without a change. */
  cancel(): void;
  /** It is only on its way to its place: there now. */
  finish?(): void;
}
interface Carrying extends Running {
  hand: Point;
  set: PageSet;
  /** The page it came from; -1: the shelf. */
  from: number;
  ghost: HTMLElement | null;
  /** Drawn scale now and the one it goes to; 1: as large as on the stage. */
  scale: number;
  wanted: number;
  lift: number;
  home(): (Point & { scale: number }) | null;
  known: Map<number, Known>;
  aimed: { key: string; plan: Plan | null } | null;
  rooms: Map<number, boolean>;
  rest: { page: number; since: number; done: boolean } | null;
  key: string;
  next: { key: string; since: number } | null;
  frame: number;
  last: number;
}

const mapOf = (boxes: readonly Box[]) => new Map(boxes.map(({ id, ...place }) => [id, place as Place]));
const within = (r: Edges, p: Point, grow = 0) => p.x >= r.left - grow && p.x <= r.right + grow && p.y >= r.top - grow && p.y <= r.bottom + grow;
const placeKey = (p: Place) => `${p.x},${p.y},${p.w},${p.h}`;
const keyOf = (spot: Spot | null) => !spot ? "" : spot.at === "shelf" ? "shelf" : spot.at === "page" ? `page ${spot.page} ${spot.room}`
  : `stage ${spot.page} ${spot.plan ? `${placeKey(spot.plan.place)} ${spot.plan.others.map((box) => `${box.id}:${placeKey(box)}`).join(" ")}` : "full"}`;

export type Drag = ReturnType<typeof createDrag>;
export function createDrag(ports: () => DragPorts) {
  let gesture: Gesture | null = null, layer: HandPlace | null = null, stage: StagePlace | null = null;
  let running: Running | null = null, pressed: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const put = (next: Gesture | null) => { gesture = next; for (const listener of [...listeners]) listener(); };
  const carry = () => (gesture?.what === "card" ? gesture : null);
  const calm = () => !!layer?.root.closest(".reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  /* ---------- from a press to a gesture ---------- */
  /** Waits until a press is a gesture. `hold`: a finger has to rest first; moving away before that ends it. */
  const press = (event: PointerEvent, source: HTMLElement | null, slop: number, hold: boolean, start: (at: Point, touch: boolean, from: Point) => void) => {
    if (event.button !== 0 || !event.isPrimary) return;
    // Whatever is still on its way to its place is there now: the hand never waits.
    running?.finish?.();
    if (running) return;
    pressed?.();
    const id = event.pointerId, touch = event.pointerType === "touch", rests = hold && touch, from = { x: event.clientX, y: event.clientY };
    let at = from, timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      if (source) delete source.dataset.stHold;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", over, true);
      window.removeEventListener("pointercancel", over, true);
      pressed = null;
    };
    const go = () => { stop(); start(at, touch, from); };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      at = { x: e.clientX, y: e.clientY };
      if (Math.hypot(at.x - from.x, at.y - from.y) > (rests ? TOUCH_SLOP : slop)) (rests ? stop : go)();
    };
    const over = (e: PointerEvent) => { if (e.pointerId === id) stop(); };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", over, true);
    window.addEventListener("pointercancel", over, true);
    pressed = stop;
    if (rests) { if (source) source.dataset.stHold = ""; timer = window.setTimeout(go, HOLD_MS); }
  };

  /** What every gesture hears: its pointer, Escape, a window out of sight. Gives back the end of it. */
  const listen = (pointer: number, on: { move(at: Point): void; up(): void; cancel(): void }) => {
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const last = event.getCoalescedEvents?.().at(-1) ?? event;
      on.move({ x: last.clientX || event.clientX, y: last.clientY || event.clientY });
    };
    const up = (event: PointerEvent) => { if (event.pointerId === pointer) { on.move({ x: event.clientX, y: event.clientY }); on.up(); } };
    const cancel = (event: PointerEvent) => { if (event.pointerId === pointer) on.cancel(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); on.cancel(); } };
    const hidden = () => { if (document.hidden) on.cancel(); };
    let over = false;
    // The click that ends a gesture belongs to nothing. It comes right after the button goes up, which may be long after the
    // gesture's end (Escape); the next press has a click of its own.
    const click = new AbortController(), guard = { capture: true, signal: click.signal };
    const released = (event: PointerEvent) => { if (event.pointerId === pointer) window.setTimeout(() => click.abort(), 30); };
    try { layer?.root.setPointerCapture(pointer); } catch { /* the pointer is gone already */ }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    window.addEventListener("click", (event) => { event.preventDefault(); event.stopPropagation(); }, guard);
    window.addEventListener("pointerup", released, guard);
    window.addEventListener("pointercancel", released, guard);
    window.addEventListener("pointerdown", () => { if (over) click.abort(); }, guard);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      if (over) return;
      over = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("visibilitychange", hidden);
      try { layer?.root.releasePointerCapture(pointer); } catch { /* released */ }
    };
  };

  /* ---------- a widget in the hand ---------- */
  /** Its upper left corner in the window, drawn at `scale`. */
  const cornerOf = (s: Carrying, scale = s.scale): Point => {
    const { grab, width, height } = carry()!;
    return { x: s.hand.x - grab.x * width * scale, y: s.hand.y - grab.y * height * scale - s.lift };
  };
  const draw = (s: Carrying) => {
    if (!s.ghost || !layer) return;
    const at = cornerOf(s), base = layer.root.getBoundingClientRect();
    s.ghost.style.transform = `translate3d(${(at.x - base.left).toFixed(2)}px, ${(at.y - base.top).toFixed(2)}px, 0) scale(${s.scale.toFixed(4)})`;
  };
  /** How much it shrinks to lie inside a place smaller than itself. */
  const fitIn = (g: StageGeometry, place: Place) => {
    const { width, height } = carry()!;
    return Math.min(1, (place.w * g.cell.w - g.gap) / width, (place.h * g.cell.h - g.gap) / height);
  };
  const studio = () => layer?.root.parentElement ?? document.body;
  const shelf = () => studio().querySelector(".st-left")?.getBoundingClientRect();
  /** The page of the list under the hand; the list scrolls while something is held near its upper or lower end. */
  const listed = (s: Carrying, seconds: number): number | null => {
    const entries = [...studio().querySelectorAll<HTMLElement>("[data-drop-page]")], list = entries[0]?.parentElement, box = list?.getBoundingClientRect();
    if (!list || !box || !within(box, s.hand)) return null;
    if (seconds && list.scrollHeight > list.clientHeight) {
      const near = Math.min(48, box.height / 4), up = s.hand.y - box.top - near, down = s.hand.y - box.bottom + near;
      if (up < 0 || down > 0) list.scrollTop += (up < 0 ? up : down) / near * 700 * seconds;
    }
    const entry = entries.find((one) => within(one.getBoundingClientRect(), s.hand));
    return entry ? Number(entry.dataset.dropPage) : null;
  };
  /** The device's pages changed under the hand (another device with the same layout): what was known is old. False: its own
   * card is gone. */
  const renew = (s: Carrying) => {
    const { set } = ports(), { id } = carry()!.hand;
    if (s.set === set) return true;
    s.set = set; s.known.clear(); s.rooms.clear(); s.aimed = null;
    return !id || !!widgetOf(set, id);
  };
  /** What lies under the hand. `final`: it lets go, so no page turns any more. */
  const aim = (s: Carrying, now: number, seconds: number, final = false): Spot | null => {
    const c = carry()!, { set, side, page, showPage } = ports(), { id } = c.hand;
    const entry = listed(s, final ? 0 : seconds);
    if (entry !== null) {
      s.wanted = OVER_PAGE;
      if (s.rest?.page !== entry) s.rest = { page: entry, since: now, done: false };
      else if (!final && !s.rest.done && now - s.rest.since >= REST_MS) {
        s.rest.done = true;
        const fresh = entry >= set.pages.length;
        if (fresh !== c.fresh) put({ ...c, fresh });
        if (!fresh && entry !== page) showPage(entry);
        s.key = "?";
      }
      let room = s.rooms.get(entry);
      if (room === undefined) s.rooms.set(entry, room = id ? entry === s.from || !!moveToPage(set, id, entry, side) : !!addToPage(set, entry, c.widget, side));
      return { at: "page", page: entry, room };
    }
    s.rest = null;
    s.wanted = 1;
    const column = id ? shelf() : undefined;
    if (column && within(column, s.hand)) { s.wanted = OVER_SHELF; return { at: "shelf" }; }
    const g = stage?.frame.geometry();
    if (!g || !stage) return null;
    const from = stage.element.getBoundingClientRect(), left = from.left + g.screen.x, top = from.top + g.screen.y;
    if (!within({ left, top, right: left + g.screen.width, bottom: top + g.screen.height }, s.hand, AROUND)) return null;
    const at = c.fresh ? set.pages.length : page;
    // The page is still on its way onto the stage.
    if (!c.fresh && !stage.frame.shows(set.pages[at], side)) return final || c.spot?.at !== "stage" ? null : c.spot;
    const corner = cornerOf(s, 1), raw = { x: (corner.x - from.left - g.x - g.gap / 2) / g.cell.w, y: (corner.y - from.top - g.y - g.gap / 2) / g.cell.h };
    const key = `${at} ${Math.round(raw.x * 4)} ${Math.round(raw.y * 4)}`;
    if (s.aimed?.key !== key) {
      let known = s.known.get(at);
      if (!known) s.known.set(at, known = nothingKnown());
      s.aimed = { key, plan: id ? planMove(set, id, at, side, raw, known) : planNew(set, at, c.widget, side, raw, known) };
    }
    const { plan } = s.aimed;
    // Where it only fits smaller, what is in the hand shows that.
    if (plan) s.wanted = Math.max(OVER_LESS, fitIn(g, plan.place));
    return { at: "stage", page: at, plan };
  };
  const show = (spot: Spot | null) => {
    const c = carry()!;
    put({ ...c, spot });
    stage?.frame.draft({ out: c.hand.id, empty: c.fresh, places: spot?.at === "stage" && spot.plan ? mapOf(spot.plan.others) : undefined });
  };
  const step = (s: Carrying, time: number) => {
    if (running !== s || carry()?.phase !== "drag") return;
    const seconds = Math.min(.05, s.last ? (time - s.last) / 1000 : .016), now = performance.now();
    s.last = time;
    if (!renew(s)) { s.cancel(); return; }
    const spot = aim(s, now, seconds), key = keyOf(spot);
    s.scale = calm() ? s.wanted : s.scale + (s.wanted - s.scale) * (1 - Math.exp(-seconds * 16));
    draw(s);
    if (key === s.key) s.next = null;
    else {
      if (s.next?.key !== key) s.next = { key, since: now };
      // The first place, and leaving the device, count at once.
      if (!carry()!.spot || spot?.at !== "stage" || now - s.next.since >= SETTLE_MS) { s.key = key; s.next = null; show(spot); }
    }
    s.frame = requestAnimationFrame((next) => step(s, next));
  };

  /** The way to its place, or back; then the gesture is over. `until`: the page shows what was written. */
  const glide = (s: Carrying, phase: "land" | "back", to: (Point & { scale: number; fades?: boolean }) | null, until: Promise<void> | null = null) => {
    s.stop();
    cancelAnimationFrame(s.frame);
    s.finish = s.cancel = () => {
      if (running !== s) return;
      running = null;
      stage?.frame.draft(null);
      put(null);
    };
    const c = carry()!;
    put({ ...c, phase, spot: phase === "land" ? c.spot : null });
    let there = false;
    const arrived = () => {
      if (there) return;
      there = true;
      void Promise.resolve(until).then(() => {
        const { ghost } = s;
        if (running !== s || !until || to?.fades || calm() || !ghost?.animate) { s.finish!(); return; }
        // The card itself is there now; its picture goes softly, glass and all.
        stage?.frame.draft(null);
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 110, easing: "ease", fill: "forwards" }).onfinish = () => s.finish!();
        window.setTimeout(() => s.finish!(), 240);
      });
    };
    if (calm() || !s.ghost?.animate || !layer) { arrived(); return; }
    const start = s.ghost.style.transform, base = layer.root.getBoundingClientRect();
    const way = s.ghost.animate(to ? [{ transform: start, opacity: 1 }, { transform: `translate3d(${to.x - base.left}px, ${to.y - base.top}px, 0) scale(${to.scale})`, opacity: to.fades ? 0 : 1 }]
      : [{ transform: start, opacity: 1 }, { transform: start, opacity: 0 }], { duration: to ? LAND_MS : 140, easing: "cubic-bezier(.2,.85,.25,1)", fill: "forwards" });
    way.onfinish = arrived;
    way.oncancel = arrived;
    // A window in the background runs no animation: a gesture never stays open.
    window.setTimeout(arrived, 2 * LAND_MS);
  };
  /** Nothing changes: it goes back to where it came from, and the stage to that page. */
  const back = (s: Carrying) => {
    const { hand: { id }, fresh } = carry()!, { page, showPage } = ports(), turned = id !== null && s.from >= 0 && page !== s.from;
    stage?.frame.draft({ out: turned ? null : id });
    if (turned) showPage(s.from);
    glide(s, "back", turned || fresh ? null : s.home());
  };
  const release = (s: Carrying) => {
    // The newest position counts, also when it moved faster than a place settles.
    const spot = renew(s) ? aim(s, performance.now(), 0, true) : null, c = carry()!, { set, side, page, write, refuse, sent, remove } = ports(), { id, name } = c.hand;
    if (!spot) return back(s);
    if (spot.at === "shelf") {
      const column = shelf()!;
      remove(id!);
      return glide(s, "land", { x: Math.min(column.right - 30, Math.max(column.left + 30, s.hand.x)), y: s.hand.y, scale: .08, fades: true });
    }
    if (spot.at === "page") {
      if (id && spot.page === s.from) return back(s);
      const added = id ? null : addToPage(set, spot.page, c.widget, side), next = id ? moveToPage(set, id, spot.page, side) : added?.set, card = id ?? added?.id;
      if (!spot.room || !next || !card) { refuse(name, spot.page); return back(s); }
      const fresh = spot.page >= set.pages.length, stays = !fresh && spot.page !== page, entry = studio().querySelector(`[data-drop-page="${spot.page}"]`)?.getBoundingClientRect();
      // The stage stays: the list shows where the card went. On a new page one goes on.
      if (!write(next, stays ? { select: null, message: sent(name, spot.page) } : { page: spot.page, select: card })) return back(s);
      return glide(s, "land", entry ? { x: entry.left + entry.width / 2, y: entry.top + entry.height / 2, scale: .05, fades: true } : null, stage?.frame.settle(boxesOf(next.pages[stays ? page : spot.page], side)));
    }
    const { plan } = spot;
    // On its own page nothing is refused: it stays where it was, and the stage said so while it was held.
    if (!plan || !stage) { if (stage && spot.page !== s.from) refuse(name, spot.page); return back(s); }
    if (id && spot.page === s.from) {
      // Put down where it was: nothing was arranged.
      const own = placeOf(set.pages[s.from], widgetOf(set, id)!, side), planned = mapOf(plan.others);
      if (samePlace(own, plan.place) && boxesOf(set.pages[s.from], side, id).every((box) => samePlace(box, planned.get(box.id)))) return back(s);
    }
    const added = id ? null : dropNew(set, spot.page, c.widget, side, plan), next = id ? dropMove(set, id, spot.page, side, plan) : added?.set, card = id ?? added?.id;
    if (!next || !card || !write(next, { page: spot.page, select: card })) return back(s);
    const g = stage.frame.geometry(), from = stage.element.getBoundingClientRect(), fades = !sameSize(plan.place, c.size), out = fades ? null : card;
    // The card itself stays out of sight until the one in the hand lies on its place; one that got another size is there at
    // once, and what was in the hand fades into it.
    stage.frame.draft({ out: out ?? id, empty: c.fresh, places: mapOf(plan.others) });
    put({ ...c, spot });
    glide(s, "land", g && { x: from.left + g.x + plan.place.x * g.cell.w + g.gap / 2, y: from.top + g.y + plan.place.y * g.cell.h + g.gap / 2, scale: fitIn(g, plan.place), fades },
      stage.frame.settle(boxesOf(next.pages[spot.page], side), out));
  };
  /** Takes a widget into the hand. `picture`: what it was taken from, its place and size in the window. */
  const begin = (pointer: number, hand: Hand, widget: NewWidget, at: Point, touch: boolean, picture: HTMLElement) => {
    const g = stage?.frame.geometry(), { set, side, page, select, sizeOf } = ports();
    if (!layer || !stage || !g || running) return;
    const { w, h } = hand.id ? placeOf(set.pages[page], widgetOf(set, hand.id)!, side)! : sizeOf(widget), width = w * g.cell.w - g.gap, height = h * g.cell.h - g.gap;
    const from = () => { const box = picture.isConnected ? picture.getBoundingClientRect() : null; return box && box.width > 1 ? { x: box.left, y: box.top, box, scale: Math.min(1.6, box.width / width) } : null; };
    const start = from(), share = (value: number, corner: number, length: number) => Math.min(.92, Math.max(.08, (value - corner) / length)), copy = hand.id ? stage.picture(hand.id) : null;
    const s: Carrying = {
      hand: at, set, from: hand.id ? pageOf(set, hand.id) : -1, ghost: null, scale: start?.scale ?? 1, wanted: 1, lift: touch ? FINGER_LIFT : 0, home: from,
      known: new Map(), aimed: null, rooms: new Map(), rest: null, key: "?", next: null, frame: 0, last: 0, stop: () => undefined, cancel: () => back(s),
    };
    running = s;
    s.stop = listen(pointer, { move: (to) => { s.hand = to; }, up: () => release(s), cancel: () => s.cancel() });
    // Drawn before this moment ends: it lies exactly over the card, and the card goes out of sight with it.
    flushSync(() => {
      if (hand.id) select(hand.id);
      put({ what: "card", hand, widget, size: { w, h }, fine: !!set.pages[page].fine, width, height, scale: g.scale, radius: g.radius, picture: copy, phase: "drag", spot: null, fresh: false,
        grab: start ? { x: share(at.x, start.box.left, start.box.width), y: share(at.y, start.box.top, start.box.height) } : { x: .5, y: .4 } });
    });
    s.ghost = layer.ghost();
    draw(s);
    stage.frame.draft({ out: hand.id });
    if (touch) navigator.vibrate?.(8);
    s.frame = requestAnimationFrame((time) => step(s, time));
  };

  /* ---------- pulling a card larger or smaller ---------- */
  const pull = (pointer: number, id: string, grip: Grip, from: Point) => {
    const [dx, dy] = grip;
    const g = stage?.frame.geometry(), { set, side, page } = ports(), widget = widgetOf(set, id), start = widget && placeOf(set.pages[page], widget, side);
    if (!layer || !stage || !g || !start || running) return;
    const { frame } = stage;
    let asked = "", plan: ReturnType<typeof planResize> = null;
    const end = () => { stop(); running = null; };
    const cancel = () => { end(); frame.draft(null); put(null); };
    const move = (to: Point) => {
      const raw = { w: Math.max(.6, start.w + dx * (to.x - from.x) / g.cell.w), h: Math.max(.6, start.h + dy * (to.y - from.y) / g.cell.h) };
      const w = Math.max(1, Math.round(raw.w)), h = Math.max(1, Math.round(raw.h));
      if (asked === `${w}x${h}`) return;
      asked = `${w}x${h}`;
      const next = planResize(set, id, side, { x: dx < 0 ? start.x + start.w - w : start.x, y: dy < 0 ? start.y + start.h - h : start.y, w, h });
      if (!next || (plan && samePlace(next.place, plan.place) && next.limited === plan.limited)) return;
      plan = next;
      put({ what: "size", id, page, grip, place: next.place, limited: next.limited });
      frame.draft({ places: mapOf([...next.others, { id, ...next.place }]), pulled: id });
    };
    const drop = () => {
      const now = ports(), done = plan;
      // Pages that changed meanwhile, or the size it had: nothing to write.
      const next = done && now.set === set && !samePlace(done.place, start) ? dropMove(set, id, page, side, done) : null;
      if (!next || !now.write(next, {})) return cancel();
      end();
      void frame.settle(boxesOf(next.pages[page], side));
      put(null);
    };
    const stop = listen(pointer, { move, up: drop, cancel });
    running = { stop, cancel };
    put({ what: "size", id, page, grip, place: { ...start }, limited: false });
    move(from);
  };

  return {
    get: () => gesture,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** What is in the hand, the page of the list under it, and whether that one has room (values for useSyncExternalStore). */
    hand: (): Hand | null => { const c = carry(); return c?.phase === "drag" ? c.hand : null; },
    dropPage: (): number | null => { const c = carry(); return c?.phase === "drag" && c.spot?.at === "page" ? c.spot.page : null; },
    dropRoom: (): boolean => { const c = carry(); return c?.spot?.at !== "page" || c.spot.room; },
    /** A gesture runs: a finger does not scroll now. */
    busy: () => !!running,
    /** Or a press waits to become one: the system opens no menu. */
    waits: () => !!running || !!pressed,
    mountLayer: (next: HandPlace) => { layer = next; return () => { if (layer === next) { pressed?.(); running?.cancel(); running?.finish?.(); layer = null; } }; },
    mountStage: (next: StagePlace) => { stage = next; return () => { if (stage === next) { pressed?.(); running?.cancel(); running?.finish?.(); stage = null; } }; },
    /** pointerdown on a tile of the shelf (contract.ts). */
    fromShelf: (event: ReactPointerEvent<HTMLElement>, widget: NewWidget, name: string, picture: HTMLElement) =>
      press(event.nativeEvent, event.currentTarget, MOUSE_SLOP, true, (at, touch) => begin(event.pointerId, { kind: widget.kind, name, id: null }, widget, at, touch, picture)),
    /** pointerdown on a card of the device. */
    fromStage: (event: ReactPointerEvent<HTMLElement>, id: string, name: string, card: HTMLElement) => {
      const widget = widgetOf(ports().set, id);
      if (widget) press(event.nativeEvent, card, MOUSE_SLOP, true, (at, touch) => begin(event.pointerId, { kind: widget.kind, name, id }, { kind: widget.kind, config: widget.config }, at, touch, card));
    },
    /** pointerdown on an edge or a corner of the chosen card. */
    fromGrip: (event: ReactPointerEvent<HTMLElement>, id: string, grip: Grip) => press(event.nativeEvent, null, GRIP_SLOP, false, (_at, _touch, from) => pull(event.pointerId, id, grip, from)),
  };
}
