// The right side of an editor: the real widget, lifted out of the dashboard, at its real size or as large as there is room,
// and over it one surface that takes every tap. The widget below is only a picture meanwhile (inert): a press means the
// nearest part, so small parts need no targets that lie on each other; for keyboard and screen reader every part is a button
// of its own at its place.
import "../locales/en-editors";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { WidgetGrid } from "../Grid";
import { useDashboardArea } from "../dialogs/LibraryPreview";
import { t } from "../i18n";
import { rasterSize, rasterUnit, type Raster } from "../layoutEdit";
import type { Page, Widget } from "../types";
import { SketchContext } from "../widgetContext";
import { nearest, type Box } from "./places";

const noop = () => undefined;
/** Never larger than this: a small card would look coarse. */
const MOST = 1.25;

/** How a card is drawn: `width` × `height` px as on its page. `drawn`: what stands below `root` is the card of this moment, so a
 * part that is missing there really does not show. */
export interface CardFace { width: number; height: number; draw: (scale: number) => ReactNode; drawn: (root: HTMLElement) => boolean }

/** The card as it lies on the panel: the dashboard's own grid with this one card, laid out on a stage as large as the
 * dashboard, so it gets its real size, styles and data. */
export function usePanelFace(widget: Widget, raster: Raster, gap: number, slot: () => HTMLElement | null): { width: number; height: number; drawn: CardFace["drawn"]; of: (shown: Widget) => CardFace["draw"] } {
  const area = useDashboardArea(raster), { cols, rows, scale } = rasterSize(raster);
  // Its cells as they are now; upright the page arranges itself, so they are read from its place there.
  const [cells] = useState(() => { const item = slot()?.closest(".grid-stack-item"), at = (name: string) => Number(item?.getAttribute(`gs-${name}`)); return at("w") && at("h") ? { w: at("w"), h: at("h") } : null; });
  const w = cells?.w ?? (raster.portrait && widget.portrait ? widget.portrait.w : widget.w / scale), h = cells?.h ?? (raster.portrait && widget.portrait ? widget.portrait.h : widget.h);
  const pageOf = (shown: Widget): Page => ({ id: "widget-editor", name: "", widgets: [{ ...shown, x: 0, y: 0, w: w * scale, h, portrait: raster.portrait ? { x: 0, y: 0, w, h } : undefined }], ...(rasterUnit(raster).fine ? { fine: true as const } : {}) });
  return { width: area.w / cols * w - gap, height: area.h / rows * h - gap, drawn: (root) => !!root.querySelector(".cw, .shortcut-grid"), of: (shown) => (k) => <div className="we-stage" style={{ width: area.w, height: area.h, transform: `scale(${k}) translate(${-gap / 2}px, ${-gap / 2}px)` }}>
    <WidgetGrid page={pageOf(shown)} editing={false} gap={gap} columns={raster.columns} orientation={raster.portrait ? "portrait" : "landscape"} onLayout={noop} onConfigure={noop} onOpenWidget={noop} />
  </div> };
}

/** The parts drawn below `root`, also inside the picture of a device's card, which stands in a shadow root. */
const drawnParts = (root: HTMLElement) => [root, ...[...root.querySelectorAll<HTMLElement>(".still-paper")].flatMap((paper) => paper.shadowRoot ?? [])].flatMap((tree) => [...tree.querySelectorAll<HTMLElement>("[data-block], .shortcut-button[data-id]")]);
/** The ring, bar or curve of a value, as the PC (CustomWidget.tsx) or a device (CustomDevice.tsx) draws it. */
const drawnSign = ".cw-ring > svg, .cw-dial, .cw-bar > .cw-track, .cw-graph > .net-graph, .cwd-dial, .cwd-bar, .cwd-plot";
/** The places of the parts, in px of the card as it is shown. Read after every drawing and when a part changes its size. */
function useBoxes(card: RefObject<HTMLElement | null>, width: number, height: number, drawn: CardFace["drawn"], parts: string) {
  const [view, setView] = useState<{ boxes: readonly Box[]; ready: boolean; of: string }>({ boxes: [], ready: false, of: "" }), asked = useRef({ drawn, parts });
  useLayoutEffect(() => { asked.current = { drawn, parts }; });
  const read = useCallback(() => {
    const root = card.current, own = root?.getBoundingClientRect();
    if (!root || !own?.width) return;
    // On its way out of the dashboard the card is drawn smaller: its own size counts.
    const kx = width / own.width, ky = height / own.height, seen = new Set<string>();
    const next = drawnParts(root).flatMap((part) => {
      const id = (part.dataset.block ?? part.dataset.id)!, r = part.getBoundingClientRect();
      if (seen.has(id) || !r.width) return [];
      seen.add(id);
      return [{ id, x: Math.round((r.left - own.left) * kx), y: Math.round((r.top - own.top) * ky), w: Math.round(r.width * kx), h: Math.round(r.height * ky), ...(part.querySelector(drawnSign) ? {} : { plain: true }), ...(part.dataset.id === undefined ? {} : { round: Math.round(parseFloat(getComputedStyle(part).borderTopLeftRadius) * r.width / (part.offsetWidth || r.width) * kx) || 0 }) }];
    });
    const now = { boxes: next, ready: asked.current.drawn(root), of: asked.current.parts };
    setView((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now));
  }, [card, width, height]);
  useLayoutEffect(read);
  useLayoutEffect(() => {
    const root = card.current;
    if (!root) return;
    const size = new ResizeObserver(read), watch = () => { size.disconnect(); size.observe(root); for (const part of drawnParts(root)) size.observe(part); };
    // Parts come and go with the values (a rule that hides one). A device's picture is drawn into its shadow root a moment later.
    const inside = { childList: true, subtree: true, attributes: true, attributeFilter: ["data-drawn", "data-now", "data-block", "data-id"] };
    const parts = new MutationObserver(() => { look(); read(); }), look = () => { watch(); for (const paper of root.querySelectorAll(".still-paper")) if (paper.shadowRoot) parts.observe(paper.shadowRoot, inside); };
    look();
    parts.observe(root, inside);
    return () => { size.disconnect(); parts.disconnect(); };
  }, [card, read]);
  // Read before the last change it says nothing about the parts of now.
  return { boxes: view.boxes, ready: view.ready && view.of === parts };
}

export interface BenchPart { id: string; name: string }
export interface BenchProps {
  face: CardFace;
  parts: readonly BenchPart[];
  /** The one open at the left, the one just added, and the place that is open for what is in the hand. */
  selected: string | null;
  fresh: string | null;
  guest: string | null;
  /** Where something lands on a card that cannot make room for it at once, in px of the card. */
  line?: Omit<Box, "id"> | null;
  /** Also gives the places away, for dragging. */
  boxesRef: RefObject<{ boxes: readonly Box[]; card: HTMLElement | null }>;
  onTap: (id: string) => void;
  onLift: (event: PointerEvent, id: string, surface: HTMLElement, tap: () => void) => void;
  onMove: (id: string, by: number) => void;
  onRemove: (id: string) => void;
  /** The parts that show without their ring, bar or curve, once the card is drawn as it is now. */
  onPlain: (ids: readonly string[]) => void;
  /** Why some parts have no place on the card now ("Gerade ausgeblendet"). */
  hiddenTitle: string;
  above?: ReactNode;
  below?: ReactNode;
  /** Lies over an empty card. */
  empty?: ReactNode;
}
export function Bench({ face, parts, selected, fresh, guest, line, boxesRef, onTap, onLift, onMove, onRemove, onPlain, hiddenTitle, above, below, empty }: BenchProps) {
  const room = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), [space, setSpace] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = room.current!;
    const measure = () => setSpace((old) => (old.w === element.clientWidth && old.h === element.clientHeight ? old : { w: element.clientWidth, h: element.clientHeight }));
    measure();
    const size = new ResizeObserver(measure);
    size.observe(element);
    return () => size.disconnect();
  }, []);
  const scale = space.w && space.h ? Math.min(MOST, space.w / face.width, space.h / face.height) : 0, width = Math.round(face.width * scale), height = Math.round(face.height * scale);
  const { boxes, ready } = useBoxes(card, width, height, face.drawn, parts.map(({ id }) => id).join(" ")), row = useRef<readonly string[]>([]);
  useLayoutEffect(() => { boxesRef.current = { boxes, card: card.current }; });
  const plain = ready ? boxes.flatMap((box) => (box.plain ? [box.id] : [])).join(" ") : null, tell = useEffectEvent(onPlain);
  useEffect(() => { if (plain !== null) tell(plain ? plain.split(" ") : []); }, [plain]);
  // Every part is on the card or in the row below it. Until the card is drawn as it is now, the row stays as it was.
  const shown = parts.filter((part) => boxes.some((box) => box.id === part.id)), hidden = parts.filter((part) => part.id !== guest && (ready ? !shown.includes(part) : row.current.includes(part.id)));
  useLayoutEffect(() => { row.current = hidden.map(({ id }) => id); });
  const [stop, setStop] = useState<string | null>(null), tabStop = shown.find((part) => part.id === (stop ?? selected))?.id ?? shown[0]?.id;
  const at = (event: { clientX: number; clientY: number }) => { const own = card.current!.getBoundingClientRect(); return nearest(boxes, { x: event.clientX - own.left, y: event.clientY - own.top })?.id; };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>, id: string) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key], list = [...(event.currentTarget.closest(".we-right") ?? document).querySelectorAll<HTMLElement>("[data-part]")];
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); onRemove(id); return; }
    if (!by || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (event.shiftKey) { onMove(id, by); return; }
    list[Math.max(0, Math.min(list.length - 1, list.indexOf(event.currentTarget) + by))]?.focus();
  };
  const partButton = (part: BenchPart, i: number, box?: Box) => <button key={part.id} type="button" data-part={part.id} className={box ? "we-part" : "we-chip"} aria-label={t("{name}, Teil {n} von {all}", { name: part.name, n: i + 1, all: parts.length })}
    aria-pressed={part.id === selected} data-fresh={part.id === fresh || undefined} data-guest={part.id === guest || undefined} tabIndex={!box || part.id === tabStop ? 0 : -1}
    style={box ? { left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: box.round } as CSSProperties : undefined} onFocus={() => setStop(part.id)} onKeyDown={(event) => onKeyDown(event, part.id)}
    onClick={(event) => { event.stopPropagation(); onTap(part.id); }}>{box ? null : part.name}</button>;
  return <div className="we-plate">
    {above}
    {/* As high as the card at the width there is, less where the window has less: the plate lies close around it. */}
    <div ref={room} className="we-room" style={{ height: Math.round(face.height * Math.min(MOST, (space.w || face.width) / face.width)) }}>
      {scale > 0 && <div ref={card} className="we-card" style={{ width, height }}>
        <div className="we-picture" inert aria-hidden="true"><SketchContext.Provider value={true}>{face.draw(scale)}</SketchContext.Provider></div>
        <div className="we-hits" onPointerDown={(event) => { const id = at(event), surface = event.currentTarget; if (id) onLift(event.nativeEvent, id, surface, () => onTap(id)); }}
          onClick={(event) => { const id = at(event); if (id) onTap(id); }}>
          {parts.map((part, i) => { const box = boxes.find((one) => one.id === part.id); return box && partButton(part, i, box); })}
          {line && <i className="we-line" style={{ left: line.x, top: line.y, width: line.w, height: line.h }} />}
        </div>
        {empty}
      </div>}
    </div>
    {hidden.length > 0 && <div className="we-hidden"><span>{hiddenTitle}</span>{hidden.map((part) => partButton(part, parts.indexOf(part)))}</div>}
    {below}
  </div>;
}
