// What a still picture shows where a widget has nothing to show yet: what it asks for is not known in the PC's window
// (weather, news, dates … before anything has asked for them), what it shows is not there (Discord, a disk) or a new one is
// still empty (notes, a list, switches). Then its shape stands in the card, drawn without any values, as in the widget
// library (dialogs/CatalogSketch.tsx). A card that knows its content is always the real one.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { CatalogSketch, drawsSketch } from "../../dialogs/CatalogSketch";
import type { Snapshot, Widget, WidgetKind } from "../../types";

/** The command a widget's card gets its content from; the others live from the state the page has anyway. */
export const readBy: Readonly<Partial<Record<WidgetKind, string>>> = {
  weather: "weather.read", calendar: "ha.events", news: "feeds.read", markets: "markets.quotes", github: "github.repos", photos: "photos.list", friends: "steam.friends",
  windows: "windows.list", game: "games.library", notifications: "notifications.list", oled: "display.list", hdr: "display.list",
};

const ink = (d: string, o = .3) => `<path d="${d}" fill="currentColor" opacity="${o}"/>`;
const bar = (x: number, y: number, w: number, h: number, o = .3, accent = false) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(h / 2, 6)}" fill="${accent ? "var(--accent)" : "currentColor"}" opacity="${o}"/>`;
/** Widgets the library shows by themselves, because there they are filled or ask the host. */
const own: Partial<Record<WidgetKind, () => string>> = {
  notes: () => [[8, 6, 96, 7, .5], [8, 23, 140, 5], [8, 36, 126, 5], [8, 49, 134, 5], [8, 62, 72, 5]].map(([x, y, w, h, o]) => bar(x, y, w, h, o)).join(""),
  checklist: () => [8, 32, 56].map((y, i) => bar(8, y, 16, 16, i ? .28 : .9, !i) + (i ? "" : `<path d="M12.5 16.2l3 3 5-6" fill="none" stroke="var(--u-base,#222)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`)
    + bar(34, y + 5, [92, 108, 70][i], 6, i ? .45 : .25)).join(""),
  homecontrols: () => [[6, 4], [84, 4], [6, 42], [84, 42]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="70" height="32" rx="9" fill="${i % 3 ? "currentColor" : "var(--accent)"}" opacity="${i % 3 ? .14 : .32}"/>`
    + `<circle cx="${x + 15}" cy="${y + 16}" r="6" fill="${i % 3 ? "currentColor" : "var(--accent)"}" opacity="${i % 3 ? .4 : .95}"/>` + bar(x + 28, y + 9, 32, 5, .55) + bar(x + 28, y + 19, 20, 4)).join(""),
  notifications: () => [8, 33, 58].map((y, i) => `<rect x="6" y="${y - 2}" width="18" height="18" rx="6" fill="${i ? "currentColor" : "var(--accent)"}" opacity="${i ? .3 : .9}"/>`
    + bar(34, y, [70, 84, 58][i], 6, .5) + bar(34, y + 10, [112, 96, 104][i], 4)).join("") + ink("M150 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", .5),
};
/** Whether these have something to show. */
const filled: Partial<Record<WidgetKind, (widget: Widget, snapshot: Snapshot) => unknown>> = {
  notes: (w) => w.config.notes?.some((note) => note.text?.trim()),
  checklist: (w) => w.config.lists?.some((list) => list.items?.length),
  homecontrols: (w) => w.config.haEntities?.length,
  discord: (_, s) => s.discord?.ready,
};
/** `told`: what the page asked for and got. */
function hasContent(widget: Widget, snapshot: Snapshot, told: ReadonlySet<string>) {
  const { kind } = widget, read = readBy[kind], own = filled[kind];
  if (read) return told.has(read) || (kind === "game" && !!snapshot.game);
  return own ? !!own(widget, snapshot) : !drawsSketch(kind, snapshot);
}
const known = new Map<WidgetKind, SVGElement | null>();
function shapeOf(kind: WidgetKind): SVGElement | null {
  let shape = known.get(kind);
  if (shape !== undefined) return shape;
  const box = document.createElement("div");
  if (own[kind]) box.innerHTML = `<svg viewBox="0 0 160 78">${own[kind]()}</svg>`;
  else { const root = createRoot(box); flushSync(() => root.render(<CatalogSketch kind={kind} label="" />)); }
  shape = box.querySelector<SVGElement>(".library-sketch > svg, :scope > svg");
  shape = shape?.cloneNode(true) as SVGElement | undefined ?? null;
  if (shape) shape.style.cssText = "display:block;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0;box-sizing:border-box;padding:2px 6px 6px";
  known.set(kind, shape);
  return shape;
}

/** Puts the shapes into the cards of a copy that have nothing to show. */
export function drawUnknown(copy: HTMLElement, widgets: readonly Widget[], snapshot: Snapshot, told: ReadonlySet<string>) {
  for (const widget of widgets) {
    if (hasContent(widget, snapshot, told)) continue;
    const body = copy.querySelector(`[gs-id="${CSS.escape(widget.id)}"] .widget-body`);
    // A card that stays on the PC says so already: a shape there would promise what the device never shows.
    if (body?.querySelector('.remote-placeholder[data-kind="pc-only"]')) continue;
    const shape = body && shapeOf(widget.kind);
    if (shape) body.replaceChildren(shape.cloneNode(true));
  }
}
