// The phone page on the stage, seen from the panel's document: where its raster lies, which cards it shows, and how they
// make room while something is in the hand. The page is of the panel's own origin and only shows (preview/PreviewFrame.tsx);
// nothing is sent to it here and nothing in it is operated. A gesture marks its cards and gives each a shift and a size;
// the few rules below draw that. Once the page itself shows the pages as they are saved, the marks go in the same moment.
import type { Page } from "../../types";
import { boxesOf } from "../layout/follow";
import { samePlace } from "../layout/reflow";
import { boardOf, type Box, type Place, type Side, type Size } from "../layout/types";

export interface Rect { x: number; y: number; width: number; height: number }
/** All in px of the window, from the corner of the stage. */
export interface StageGeometry {
  /** The corner of the page's raster. */
  x: number;
  y: number;
  /** One cell with its share of the gaps; a card is `gap` less each way. */
  cell: Size;
  gap: number;
  radius: number;
  cols: number;
  rows: number;
  /** The device's drawn screen, and px of the window for one px of the device. */
  screen: Rect;
  scale: number;
}
/** How the page would look after the gesture. */
export interface Draft {
  /** Where cards would lie; those not named stay where they are. */
  places?: ReadonlyMap<string, Place>;
  /** The card in the hand: out of sight. */
  out?: string | null;
  /** The card that is being pulled larger or smaller. */
  pulled?: string;
  /** An empty new page is shown: every card is out of sight. */
  empty?: boolean;
}
export interface StageFrame {
  document: Document;
  geometry(): StageGeometry | null;
  /** The page is drawn, on this side: every card there is one of its own. */
  shows(page: Page | undefined, side: Side): boolean;
  /** Null: as the page itself shows it, at once. */
  draft(next: Draft | null): void;
  /** What was planned is written: the cards keep their planned places until the page shows `boxes` itself. `out` stays out
   * of sight until the draft ends. */
  settle(boxes: readonly Box[], out?: string | null): Promise<void>;
  /** The drawn card of a widget. */
  card(id: string): HTMLElement | null;
  dispose(): void;
}

export const GLIDE_MS = 200;
/** A page that never shows what was written (the profile check changed it) keeps the plan at most this long. */
const SETTLE_LIMIT_MS = 900;
const ease = "cubic-bezier(.2,.8,.2,1)";
// Glass cards bend the light at their rim (GlassSurface.tsx), reckoned anew for all of them with every movement above: half
// the frames were lost to it. While something is held they get a plain blur of the same strength, which looks the same here.
// The dots mark the corners of the cells, below the cards.
const rules = `
.grid-stack::before{content:"";position:absolute;inset:-3px;pointer-events:none;opacity:0;transition:opacity 160ms ease;background:radial-gradient(circle,var(--u-ink,#fff) 1.8px,transparent 2.8px) calc(3px - var(--hand-cell-w) / 2) calc(3px - var(--hand-cell-h) / 2) / var(--hand-cell-w) var(--hand-cell-h)}
.grid-stack[data-hand-cells]::before{opacity:.5}
.grid-stack-item[data-hand]{translate:var(--hand-x,0px) var(--hand-y,0px);width:var(--hand-w)!important;height:var(--hand-h)!important;transition:translate ${GLIDE_MS}ms ${ease},width ${GLIDE_MS}ms ${ease},height ${GLIDE_MS}ms ${ease},opacity 140ms ease}
.grid-stack-item[data-hand]>[data-material=refractive-glass]{backdrop-filter:blur(3px) var(--pane-light,)!important}
.grid-stack-item[data-hand=out]{visibility:hidden}
.grid-stack-item[data-hand=away]{opacity:0}
.grid-stack-item[data-hand=pulled]{z-index:3;transition-duration:130ms}
.grid-stack-item[data-hand=jump],.reduce-motion .grid-stack-item[data-hand]{transition:none}
@media (prefers-reduced-motion:reduce){.grid-stack-item[data-hand]{transition:none}}`;

const number = (item: Element, name: string, otherwise: number) => { const value = Number(item.getAttribute(name) ?? otherwise); return Number.isFinite(value) ? value : otherwise; };
/** The grid leaves a width or height of one cell out. */
const placeOn = (item: Element): Place => ({ x: number(item, "gs-x", 0), y: number(item, "gs-y", 0), w: number(item, "gs-w", 1), h: number(item, "gs-h", 1) });
const idOf = (item: Element) => item.getAttribute("gs-id")!;
/** From the corner of the frame's page, whatever a page that is just sliding in does to it. */
function cornerOf(element: HTMLElement) {
  let x = element.offsetLeft, y = element.offsetTop;
  for (let up = element.offsetParent as HTMLElement | null; up; up = up.offsetParent as HTMLElement | null) { x += up.offsetLeft + up.clientLeft; y += up.offsetTop + up.clientTop; }
  return { x, y };
}

/** `changed`: the raster or the cards are other ones, or lie elsewhere in the window. */
export function watchStage(stage: HTMLElement, frame: HTMLIFrameElement, changed: () => void): StageFrame | null {
  const doc = frame.contentDocument, view = frame.contentWindow as (Window & typeof globalThis) | null;
  if (!doc || !view) return null;
  let sheet: CSSStyleSheet | null = null;
  try {
    // The sheet has to be one of the frame's own document.
    sheet = new view.CSSStyleSheet();
    sheet.replaceSync(rules);
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  } catch { sheet = null; }

  let grid: HTMLElement | null = null, key = "", shown: ReadonlyMap<string, Place> = new Map();
  let now: Draft | null = null, resting = 0;
  let waiting: { boxes: readonly Box[]; out: string | null; done: () => void } | null = null;
  const itemsOf = (element: HTMLElement | null) => (element ? [...element.querySelectorAll<HTMLElement>(":scope > .grid-stack-item[gs-id]")] : []);
  const cols = () => Number(grid?.dataset.raster?.split("x")[0]) || 12, rows = () => Number(grid?.dataset.raster?.split("x")[1]) || 6;

  const mark = (item: HTMLElement, own: Place, to: Place, as: string) => {
    const { width, height } = grid!.getBoundingClientRect();
    item.style.setProperty("--hand-x", `${(to.x - own.x) * width / cols()}px`);
    item.style.setProperty("--hand-y", `${(to.y - own.y) * height / rows()}px`);
    // The grid's own lengths: a card that keeps its size keeps it to the pixel.
    item.style.setProperty("--hand-w", `calc(${to.w} * var(--gs-column-width))`);
    item.style.setProperty("--hand-h", `calc(${to.h} * var(--gs-cell-height))`);
    item.dataset.hand = as;
  };
  const unmark = (item: HTMLElement) => {
    if (item.dataset.hand === undefined) return;
    delete item.dataset.hand;
    for (const name of ["x", "y", "w", "h"]) item.style.removeProperty(`--hand-${name}`);
  };
  const paint = () => {
    window.clearTimeout(resting);
    grid?.toggleAttribute("data-hand-cells", !!now);
    if (grid && now) for (const [name, length] of [["w", grid.clientWidth / cols()], ["h", grid.clientHeight / rows()]] as const) grid.style.setProperty(`--hand-cell-${name}`, `${length}px`);
    for (const item of itemsOf(grid)) {
      const id = idOf(item), own = placeOn(item);
      if (now) mark(item, own, now.places?.get(id) ?? own, id === now.out ? "out" : now.empty ? "away" : id === now.pulled ? "pulled" : "");
      else unmark(item);
    }
  };
  /** Cards that got another place without a gesture (a size button, undo, the keyboard) glide there. */
  const glide = (before: ReadonlyMap<string, Place>) => {
    const moved = itemsOf(grid).filter((item) => { const was = before.get(idOf(item)); return was && !samePlace(was, shown.get(idOf(item))); });
    if (!moved.length || !sheet) return;
    for (const item of moved) mark(item, placeOn(item), before.get(idOf(item))!, "jump");
    void grid!.offsetWidth;
    for (const item of moved) mark(item, placeOn(item), placeOn(item), "");
    window.clearTimeout(resting);
    resting = window.setTimeout(() => { if (!now) paint(); }, GLIDE_MS + 40);
  };

  const boxesShown = (boxes: readonly Box[]) => boxes.length === shown.size && boxes.every((box) => samePlace(box, shown.get(box.id)));
  const settled = () => {
    if (!waiting) return;
    const { out, done } = waiting;
    waiting = null;
    now = out ? { out } : null;
    paint();
    done();
  };
  const look = () => {
    const next = doc.querySelector<HTMLElement>(".grid-stack[data-raster]"), places = new Map(itemsOf(next).map((item) => [idOf(item), placeOn(item)]));
    const nextKey = `${next?.dataset.raster} ${next?.dataset.orientation} ${JSON.stringify([...places])}`;
    if (next === grid && nextKey === key) return;
    const before = next === grid ? shown : null;
    if (next !== grid) { sizes.disconnect(); if (next) sizes.observe(next); }
    grid = next; key = nextKey; shown = places;
    if (waiting && boxesShown(waiting.boxes)) settled();
    else if (now) paint();
    else if (before) glide(before);
    changed();
  };
  // The frame's own observer: it is the frame that lays the raster out.
  const sizes = new (view.ResizeObserver ?? ResizeObserver)(changed), around = new ResizeObserver(changed), watch = new MutationObserver(look);
  watch.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["gs-x", "gs-y", "gs-w", "gs-h", "data-raster", "data-orientation"] });
  around.observe(stage);
  const drawn = frame.closest(".preview-device");
  if (drawn) around.observe(drawn);
  look();

  return {
    document: doc,
    geometry() {
      if (!grid?.isConnected || !frame.offsetWidth || !grid.clientWidth || !stage.offsetWidth) return null;
      // A window that is just opening is scaled for a moment: everything counts from the stage's own px.
      const from = stage.getBoundingClientRect(), k = from.width / stage.offsetWidth || 1, box = frame.getBoundingClientRect();
      const scale = box.width / k / frame.offsetWidth, corner = cornerOf(grid), style = view.getComputedStyle(grid);
      const card = grid.querySelector(":scope > .grid-stack-item > .grid-stack-item-content");
      const screen = { x: (box.left - from.left) / k, y: (box.top - from.top) / k, width: box.width / k, height: box.height / k };
      return {
        x: screen.x + corner.x * scale, y: screen.y + corner.y * scale, screen, scale, cols: cols(), rows: rows(),
        cell: { w: grid.clientWidth / cols() * scale, h: grid.clientHeight / rows() * scale },
        gap: 2 * (Number.parseFloat(style.getPropertyValue("--gs-item-margin-left")) || 6) * scale,
        radius: (Number.parseFloat(card ? view.getComputedStyle(card).borderTopLeftRadius : style.getPropertyValue("--card-radius")) || 22) * scale,
      };
    },
    shows(page, side) {
      if (!page || !grid || grid.dataset.orientation !== side) return false;
      const board = boardOf(page, side), ids = new Set(boxesOf(page, side).map((box) => box.id));
      return cols() === board.cols && rows() === board.rows && (shown.size > 0 || !ids.size) && [...shown.keys()].every((id) => ids.has(id));
    },
    draft(next) {
      const done = waiting?.done;
      waiting = null;
      now = next;
      paint();
      done?.();
    },
    settle: (boxes, out = null) => new Promise<void>((done) => {
      const mine = waiting = { boxes, out, done };
      if (boxesShown(boxes)) settled();
      else window.setTimeout(() => { if (waiting === mine) settled(); }, SETTLE_LIMIT_MS);
    }),
    card: (id) => itemsOf(grid).find((item) => idOf(item) === id)?.querySelector<HTMLElement>(":scope > .grid-stack-item-content") ?? null,
    dispose() {
      window.clearTimeout(resting);
      watch.disconnect(); sizes.disconnect(); around.disconnect();
      const done = waiting?.done;
      waiting = now = null;
      try { paint(); if (sheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((other) => other !== sheet); } catch { /* the frame is gone */ }
      done?.();
    },
  };
}
