import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { GridStack, type GridStackNode } from "gridstack";
import { Settings2 } from "lucide-react";
import "gridstack/dist/gridstack.min.css";
import { lazyPart } from "./lazyPart";
import { notOnPhone } from "./notOnPhone";
import { minSize, widgetCatalog } from "./profile";
import type { Orientation, Page, Widget } from "./types";
import { pageSize } from "./pageSize";
import { portraitLayout, resolveOrientation, type Placement } from "./portrait";
import { collisionFreePlaces } from "./gridPlaces";
import { pushNeighbours, roomToTheRight, type PushEngine } from "./gridPush";
import { invalidNodes, rasterSize } from "./layoutEdit";
import { pageColumns, unitOf, type Columns } from "./gridUnit";
import { GlassSurface } from "./GlassSurface";
import { newerAction } from "./custom";
import { cardRun } from "./actions/actionsOf";
import { useActionRunner } from "./CustomWidget";
import { DiscordServerIcon, WidgetContent, WidgetIcon } from "./widgets";
import { MixerHead } from "./widgets/MixerHead";
import { MediaAppIcon } from "./NowPlaying";
import { WidgetBoundary } from "./ErrorBoundary";
import { t } from "./i18n";
import { hostRole } from "./transport";
import { WidgetFrame } from "./widgetContext";
import { editorKind, editWidget, showsPencil } from "./editor/entrances";
import { CardMenu, CardPencil, CardPlus, type MenuAt } from "./editor/lazyEditor";

// The editor's tools come with the first edit: a phone or tablet never edits a layout.
const CardTools = lazyPart(notOnPhone("CardTools.tsx", () => import("./CardTools").then((m) => m.CardTools)), {
  frame: (content, state) => (state === "failed" ? <div className="grid-portrait-note">{content}</div> : null),
});
/** What can be done here, for a moment when the editor opens. */
const EditHint = lazyPart(notOnPhone("CardTools.tsx", () => import("./CardTools").then((m) => m.EditHint)), { frame: () => null });
/** The editor's parts and styles, ahead of its first use (the way there leads through the settings). */
export const preloadEditor = () => { CardTools.preload(); CardPencil.preload(); };
/** What a card in the hand does to the others; until it is there GridStack pushes them down where there is room. */
const DropMark = lazyPart(notOnPhone("CardTools.tsx", () => import("./CardTools").then((m) => m.DropMark)), { frame: () => null });

/** GridStack's own way to put back the card in the hand and end the drag. Not bubbling: only its listener on document gets it,
 * not the window handler that ends edit mode. */
const putBack = () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: false })); };

const orientationNow = (setting: Orientation | undefined) => { const { width, height } = pageSize(); return resolveOrientation(setting, width, height); };
/** Landscape or portrait raster for Home pages: follows the window shape unless the setting forces one. */
export function useOrientation(setting: Orientation | undefined) {
  const [orientation, setOrientation] = useState(() => orientationNow(setting));
  useEffect(() => {
    const update = () => setOrientation(orientationNow(setting));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [setting]);
  return orientation;
}

export function WidgetGrid({
  page,
  editing,
  gap,
  columns,
  orientation = "landscape",
  onLayout,
  onConfigure,
  onAskRemove,
  onOpenWidget,
  lifted,
  quiet = false,
}: {
  page: Page;
  editing: boolean;
  gap: number;
  /** Raster setting; a fine page is always shown in 24 × 12, a coarse page in 6 or 12 columns (gridUnit.ts). */
  columns: Columns;
  /** Portrait: own 6 × 12 raster with the widgets' portrait places (portrait.ts). */
  orientation?: "landscape" | "portrait";
  onLayout: (widgets: Widget[]) => void;
  onConfigure: (id: string) => void;
  onAskRemove?: (widget: Widget) => void;
  onOpenWidget: (widget: Widget) => void;
  /** This card is in its editor (editor/): its place stays, empty, so it is drawn only once. */
  lifted?: string;
  /** Only to look at (the Standby view): no menu on a long press. */
  quiet?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const role = hostRole(), device = role !== "panel";
  /** Every card's smallest size in the raster shown, as drawn (for GridStack's nodes, below). */
  const minCells = useRef(new Map<string, { minW: number; minH: number }>());
  const layoutCallback = useRef(onLayout);
  layoutCallback.current = onLayout;
  const pageRef = useRef(page);
  pageRef.current = page;
  const syncing = useRef(false);
  const portrait = orientation === "portrait";
  const unit = unitOf(page);
  const shownColumns = pageColumns(page, columns);
  const { cols, rows, scale } = rasterSize({ portrait, columns: shownColumns });
  // Upright portrait.ts's places, turned the widgets' own; either way never a collision for GridStack (gridPlaces.ts).
  const places = useMemo(() => collisionFreePlaces(page.widgets.map((w) => w.id), portrait ? portraitLayout(page.widgets, unit)
    : new Map(page.widgets.map((w) => [w.id, { x: w.x / scale, y: w.y, w: w.w / scale, h: w.h }])), cols, rows), [portrait, page.widgets, unit, scale, cols, rows]);
  /** Place of a widget in the raster shown (raster units), or null when it does not fit (portrait, or no room left). */
  const geometry = (widget: Widget): Placement | null => places.get(widget.id) ?? null;
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;
  const [invalid, setInvalid] = useState<string[]>([]);
  const shown = page.widgets.filter((widget) => geometry(widget));
  const hidden = page.widgets.filter((widget) => !geometry(widget));
  const labelOf = (widget: Widget) => widget.config.title || (widget.kind === "agents"
    ? (widget.config.agent === "claude" ? "Claude Code" : "Codex") : widgetCatalog[widget.kind].name);
  const structure = shown.map((x) => x.id).join(",");
  // The editor's tools stand beside one card, so every card shows its real content. A press or the keyboard focus picks
  // the card. The first one has them from the start (undefined: nothing picked yet), a card just added gets them.
  const [picked, setPicked] = useState<string | null>();
  const [seen, setSeen] = useState(structure);
  if (seen !== structure) {
    const before = new Set(seen.split(","));
    const added = shown.filter((w) => !before.has(w.id));
    setSeen(structure);
    if (added.length === 1) setPicked(added[0].id);
  }
  if (!editing && picked !== undefined) setPicked(undefined);
  const selected = editing ? (picked === undefined ? shown[0]?.id : picked) : null;
  useLayoutEffect(() => {
    if (!root.current) return;
    // GridStack reads the cards' places from their gs-* attributes. When the page keeps its id but gets other cards (the
    // preview switching from a phone to a tablet, a card added on the PC while the automatic layout moves the others),
    // React keeps the elements of the cards that stay and writes their new places – and then the old GridStack, destroyed
    // without its DOM, writes its OLD places back into them (and drops their minimums). Read as they were, cards overlap,
    // and on a full page GridStack recursed until the stack ran out (lane FX7). So every card gets its place as drawn here.
    for (const el of root.current.querySelectorAll<HTMLElement>(":scope > .grid-stack-item")) {
      const id = el.getAttribute("gs-id") ?? "";
      const widget = pageRef.current.widgets.find((w) => w.id === id);
      const place = widget && geometryRef.current(widget), min = minCells.current.get(id);
      if (!place || !min) continue;
      const attrs = { x: place.x, y: place.y, w: place.w, h: place.h, "min-w": min.minW, "min-h": min.minH, "max-w": cols, "max-h": rows };
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(`gs-${key}`, String(value));
    }
    const instance = GridStack.init(
      {
        column: cols,
        maxRow: rows,
        minRow: rows,
        margin: gap / 2,
        cellHeight: root.current.clientHeight / rows,
        // Free placement: "top" gravity pulls every widget back up, so a shrunken
        // widget could never be moved into the free space below it.
        mode: "float",
        animate: false,
        // The whole card is the drag surface (its content is inert while editing), never the buttons of its tools.
        handle: ".grid-stack-item",
        draggable: { scroll: false },
        resizable: { handles: "se" },
        alwaysShowResizeHandle: true,
        disableDrag: !editing,
        disableResize: !editing,
      },
      root.current,
    );
    if (!instance) return;
    grid.current = instance;
    instance.on("change", () => {
      if (syncing.current) return;
      const positions = new Map(
        instance.engine.nodes.map((node: GridStackNode) => [String(node.id), node]),
      );
      // GridStack can push other widgets past the edge while one is dragged. Such a layout is never saved: the grid
      // goes back to the last valid one and the widgets concerned are marked red with a reason (instead of only the
      // profile check's "invalid widget position or size").
      const bad = invalidNodes(pageRef.current.widgets, positions, cols, rows, scale, unit);
      if (bad.length) {
        setInvalid(bad);
        window.setTimeout(() => setInvalid([]), 2200);
        syncing.current = true;
        try { instance.load(pageRef.current.widgets.flatMap((w) => { const g = geometryRef.current(w); return g ? [{ id: w.id, ...g }] : []; }), false); }
        finally { syncing.current = false; }
        return;
      }
      const updated = pageRef.current.widgets.map((widget) => {
        const node = positions.get(widget.id);
        if (!node) return widget;
        // Arranging in portrait stores portrait places only; the landscape layout stays as it is. Every widget
        // shown gets its place, so the page keeps its arrangement from now on.
        if (portrait)
          return { ...widget, portrait: { x: node.x ?? 0, y: node.y ?? 0, w: node.w ?? 1, h: node.h ?? 1 } };
        return {
          ...widget,
          x: (node.x ?? 0) * scale,
          y: node.y ?? 0,
          w: (node.w ?? widget.w / scale) * scale,
          h: node.h ?? widget.h,
        };
      });
      layoutCallback.current(updated);
    });
    // While a corner is dragged, GridStack lets the item follow the pointer freely but only snaps its placeholder to
    // sizes that fit. The card itself follows the placeholder every frame, so its content already shows the variant it
    // will have after release; a frame that runs past the snapped size (no room there) turns red with a short reason.
    let frame = 0;
    const blockedText = t("Kein Platz");
    const follow = (item: HTMLElement) => {
      const content = item.querySelector<HTMLElement>(":scope > .grid-stack-item-content");
      const holder = root.current?.querySelector<HTMLElement>(":scope > .grid-stack-placeholder");
      const target = holder?.querySelector<HTMLElement>(".placeholder-content") ?? holder;
      if (content && holder && target && root.current) {
        const snapped = target.getBoundingClientRect();
        content.style.width = `${snapped.width}px`;
        content.style.height = `${snapped.height}px`;
        content.style.right = "auto";
        content.style.bottom = "auto";
        const pointer = item.getBoundingClientRect(), place = holder.getBoundingClientRect();
        const cellW = root.current.clientWidth / cols, cellH = root.current.clientHeight / rows;
        // Widened into a neighbour: move it aside to the right if there is room, then let GridStack try again.
        const node = (item as HTMLElement & { gridstackNode?: GridStackNode }).gridstackNode;
        if (node?.id && pointer.width - place.width > cellW * 0.6) {
          const boxes = instance.engine.nodes.filter((n) => n.id).map((n) => ({ id: String(n.id), x: n.x ?? 0, y: n.y ?? 0, w: n.w ?? 1, h: n.h ?? 1 }));
          const card = boxes.find((b) => b.id === String(node.id));
          const moves = card ? roomToTheRight(boxes, card, Math.round(pointer.width / cellW), cols) : null;
          if (moves) {
            // Moved inside the running gesture the way GridStack pushes cards itself (engine move + notify, which
            // writes the positions). grid.update() must not be used here: it ends the update of whichever card comes
            // first in the engine, which can be the one being resized, and the size then jumps back on release.
            pushNeighbours(instance.engine as unknown as PushEngine, moves);
            delete (node as GridStackNode & { _lastTried?: unknown })._lastTried;
          }
        }
        if (pointer.width - place.width > cellW * 0.6 || pointer.height - place.height > cellH * 0.6) item.setAttribute("data-blocked", blockedText);
        else item.removeAttribute("data-blocked");
      }
      frame = requestAnimationFrame(() => follow(item));
    };
    instance.on("resizestart", (_event: Event, item: unknown) => { cancelAnimationFrame(frame); follow(item as HTMLElement); });
    instance.on("resizestop", (_event: Event, item: unknown) => {
      cancelAnimationFrame(frame);
      const element = item as HTMLElement;
      element.removeAttribute("data-blocked");
      const content = element.querySelector<HTMLElement>(":scope > .grid-stack-item-content");
      if (content) for (const key of ["width", "height", "right", "bottom"] as const) content.style[key] = "";
    });
    const observer = new ResizeObserver(() => {
      if (root.current) instance.cellHeight(root.current.clientHeight / rows);
    });
    observer.observe(root.current);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      // A page that goes away with a card in the hand: once destroyed, GridStack can no longer end the drag and fails.
      if (instance.el.classList.contains("grid-stack-dragging")) putBack();
      instance.destroy(false);
      grid.current = null;
    };
    // Widget identities and raster changes require fresh drag/resize bindings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id, structure, shownColumns, gap, portrait]);
  useLayoutEffect(() => {
    grid.current?.enableMove(editing);
    grid.current?.enableResize(editing);
  }, [editing, structure]);
  // GridStack reads gs-min-w/-h once, when a card is added. A phone or tablet gets the same cards at new places while it is
  // arranged on the PC: every card's smallest size as drawn now goes to its node first, so none is grown into a neighbour.
  useLayoutEffect(() => { if (device) for (const node of grid.current?.engine.nodes ?? []) Object.assign(node, minCells.current.get(node.id!)); });
  // Who holds a card or its corner while the page is arranged. GridStack takes every mouse event for its own, whatever
  // device it comes from, and drops the card at the next release: only the device that took it counts until it lets go.
  // Touch: GridStack waits for a 300 ms motionless press before a touch drag starts (meant for scrollable pages) and drops
  // the gesture when the finger moves earlier, so a natural drag on the panel did nothing. The deck never scrolls, so card
  // and resize grip start at once: their touches are taken before GridStack's delayed handler and replayed as mouse events.
  useEffect(() => {
    const el = root.current;
    if (!el || !editing) return;
    // The finger that holds the card, or the pointer (mouse, pen) whose mouse events do; never both.
    let finger: number | null = null, pointer: number | null = null;
    // The pointer heard last: a device's mouse event comes right after its pointer event.
    let heard = 0, replay: Event | null = null;
    const takes = (target: Element | null) => !!target?.closest?.(".grid-stack-item") && el.contains(target) && !target.closest("button");
    const holding = (touches: TouchList) => (finger === null ? undefined : [...touches].find((touch) => touch.identifier === finger));
    /** The card goes back as with Escape; the release ends a press that has not moved yet. */
    const giveUp = () => {
      finger = pointer = null;
      putBack();
      document.dispatchEvent(new MouseEvent("mouseup"));
    };
    const hear = (event: PointerEvent) => { heard = event.pointerId; };
    const guard = (event: MouseEvent & { sourceCapabilities?: { firesTouchEvents: boolean } | null }) => {
      if (event === replay) return;
      // Another device, or the click the browser makes of a tap beside the page. Windows also sends the place of a resting
      // cursor when the window repaints, for example while a finger resizes: the card would jump there.
      if (finger !== null || (pointer !== null && (heard !== pointer || event.sourceCapabilities?.firesTouchEvents))) return event.stopImmediatePropagation();
      const down = event.type === "mousedown";
      // No button on a move, or pressed anew: it was let go where nobody heard it (outside the window). Not a drop.
      if (pointer !== null && (down ? event.button === 0 : event.type === "mousemove" && event.buttons === 0)) giveUp();
      if (down && takes(event.target as Element)) pointer = heard;
      else if (event.type === "mouseup") pointer = null;
    };
    // Another program comes to the front: the release may go there. A finger's always arrives here.
    const away = () => { if (pointer !== null) giveUp(); };
    const send = (type: string, point: Touch, target: EventTarget) =>
      target.dispatchEvent(replay = new MouseEvent(type, {
        bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1,
        clientX: point.clientX, clientY: point.clientY, screenX: point.screenX, screenY: point.screenY,
      }));
    const start = (event: TouchEvent) => {
      const other = pointer !== null || (finger !== null && event.touches.length > 1);
      if (!other && (event.touches.length !== 1 || !takes(event.target as Element))) return;
      event.stopPropagation();
      if (event.cancelable) event.preventDefault();
      if (other) return;
      if (finger !== null) giveUp();
      finger = event.touches[0].identifier;
      send("mousedown", event.touches[0], event.target!);
    };
    const move = (event: TouchEvent) => {
      if (!holding(event.touches)) return;
      if (event.cancelable) event.preventDefault();
      const touch = holding(event.changedTouches);
      if (touch) send("mousemove", touch, document);
    };
    const end = (event: TouchEvent) => {
      const touch = holding(event.changedTouches);
      if (!touch) return;
      finger = null;
      send("mouseup", touch, document);
    };
    // Windows can cancel a touch (palm rejection, a system gesture). That is not a drop.
    const cancel = (event: TouchEvent) => { if (holding(event.changedTouches)) giveUp(); };
    const over = new AbortController(), { signal } = over, first = { capture: true, signal };
    for (const type of ["pointerdown", "pointermove", "pointerup"] as const) window.addEventListener(type, hear, first);
    for (const type of ["mousedown", "mousemove", "mouseup"] as const) window.addEventListener(type, guard, first);
    window.addEventListener("blur", away, { signal });
    el.addEventListener("touchstart", start, { capture: true, passive: false, signal });
    document.addEventListener("touchmove", move, { passive: false, signal });
    document.addEventListener("touchend", end, { signal });
    document.addEventListener("touchcancel", cancel, { signal });
    return () => over.abort();
  }, [editing, structure]);
  useLayoutEffect(() => {
    const instance = grid.current;
    if (!instance) return;
    const nodes = new Map(instance.engine.nodes.map((n) => [n.id, n]));
    const wanted = page.widgets.flatMap((w) => { const g = geometry(w); return g ? [{ id: w.id, ...g }] : []; });
    if (wanted.every((g) => { const n = nodes.get(g.id); return n && n.x === g.x && n.y === g.y && n.w === g.w && n.h === g.h; }))
      return;
    syncing.current = true;
    try {
      instance.load(wanted, false);
    } finally {
      syncing.current = false;
    }
    // geometry() only reads page.widgets, places and scale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.widgets, scale, places]);
  // Long press on a card runs its configured action (widget setting "Lang drücken auf die Karte").
  const execute = useActionRunner();
  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancelHold = () => { if (hold.current) window.clearTimeout(hold.current.timer); };
  // A card with an editor of its own has a small menu there instead, unless the person gave its long press something to do.
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const menuFor = (target: EventTarget, at: { x: number; y: number }): MenuAt | null => {
    const id = (target as Element).closest?.(".grid-stack-item")?.getAttribute("gs-id"), widget = page.widgets.find((w) => w.id === id);
    return widget && !device && !editing && !quiet && editorKind(widget.kind) && !widget.config.longPress && !(target as Element).closest("[data-hold]") ? { id: widget.id, kind: editorKind(widget.kind)!, name: labelOf(widget), ...at } : null;
  };
  // The menu stands beside the grid, not in it: what is tapped there is no press on a card.
  return (<>
    {menu && <CardMenu at={menu} onClose={() => setMenu(null)} onEdit={() => editWidget({ id: menu.id })} onSettings={() => onConfigure(menu.id)} />}
    <div
      ref={root}
      className={`grid-stack ${editing ? "editing" : ""} ${portrait ? "portrait" : ""}`}
      style={editing ? { "--edit-cols": cols, "--edit-rows": rows } as CSSProperties : undefined}
      data-testid="widget-grid"
      data-orientation={orientation}
      data-raster={`${cols}x${rows}`}
      onPointerDown={(event) => {
        cancelHold();
        // A new press: nothing of a long one before it swallows its click any more.
        hold.current = null;
        const id = (event.target as Element).closest?.(".grid-stack-item")?.getAttribute("gs-id");
        // On the press, not on a click: a touch in the editor is replayed as mouse events and never clicks.
        if (editing) { setPicked(id ?? null); return; }
        const card = page.widgets.find((w) => w.id === id), own = card?.config.longPress, action = newerAction(own) ? undefined : own, wanted = event.button ? null : menuFor(event.target, { x: event.clientX, y: event.clientY });
        if (!action && !wanted) return;
        const state = { x: event.clientX, y: event.clientY, fired: false, timer: 0 };
        state.timer = window.setTimeout(() => { state.fired = true; navigator.vibrate?.(15); if (action) execute(action, cardRun(card!.id), labelOf(card!)); else setMenu(wanted); }, 600);
        hold.current = state;
      }}
      onPointerMove={(event) => { const h = hold.current; if (h && Math.hypot(event.clientX - h.x, event.clientY - h.y) > 12) cancelHold(); }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onClickCapture={(event) => { if (hold.current?.fired) { event.stopPropagation(); event.preventDefault(); hold.current = null; } }}
      onContextMenu={(event) => {
        // The right mouse button and the menu key; a finger's long press comes here too, a moment before its own timer.
        const wanted = (event.nativeEvent as PointerEvent).pointerType === "touch" ? null : menuFor(event.target, { x: event.clientX, y: event.clientY });
        if (wanted) setMenu(wanted);
        if (editing || hold.current || wanted) event.preventDefault();
      }}
    >
      {invalid.length > 0 && <p className="grid-portrait-note invalid" role="alert">
        {t("Dort ist kein Platz: Das Widget würde über den Rand oder unter seine Mindestgröße geschoben. Erst ein anderes Widget verkleinern oder verschieben.")}
      </p>}
      {/* A phone or tablet never hides a widget silently: what does not fit its raster is arranged on the PC. There, in the
          studio, a note beside the page names it (studio/Notes.tsx). */}
      {role === "remote" && hidden.length > 0 && <p className="grid-device-note" role="status">
        {hidden.length === 1 ? t("Ein Widget passt auf diesem Gerät nicht – am PC anordnen.") : t("{count} Widgets passen auf diesem Gerät nicht – am PC anordnen.", { count: hidden.length })}</p>}
      {editing && hidden.length > 0 && <div className="grid-portrait-note" role="status">
        {/* Turned only a page GridStack could not lay out as stored hides a card (gridPlaces.ts): no word of portrait there. */}
        <p>{portrait ? t("Im Hochformat passen {count} Widgets nicht auf diese Seite. Ein Widget verkleinern oder entfernen.", { count: hidden.length })
          : t("{count} Widgets passen nicht auf diese Seite. Ein Widget verkleinern oder entfernen.", { count: hidden.length })}</p>
        {/* The hidden widgets have no card here: their settings (remove, move to another page) stay reachable. */}
        <ul className="grid-hidden-list">
          {hidden.map((widget) => <li key={widget.id}>
            <span>{labelOf(widget)}</span>
            <button className="secondary-button small" aria-label={`${labelOf(widget)}: ${t("Einstellen")}`} onClick={() => onConfigure(widget.id)}>
              <Settings2 size={15} />{t("Einstellen")}</button>
          </li>)}
        </ul>
      </div>}
      {shown.map((widget) => {
        const spec = widgetCatalog[widget.kind];
        const place = geometry(widget)!;
        const own = minSize(widget.kind, unit);
        // Never above the card's place as drawn, on every page: a card stored below its minimum (a device's profile is the
        // host's projection, never repaired there) would be grown by GridStack into a neighbour in a full row, and with no
        // room left (maxRow) GridStack's _fixCollisions and moveNode recurse until the stack runs out (CWEB finding F1).
        const min = { minW: Math.min(cols, place.w, Math.ceil(own.w / scale)), minH: Math.min(rows, place.h, own.h) };
        minCells.current.set(widget.id, min);
        const label = labelOf(widget);
        return (
          <div
            className="grid-stack-item"
            key={widget.id}
            gs-id={widget.id}
            gs-x={place.x}
            gs-y={place.y}
            gs-w={place.w}
            gs-h={place.h}
            gs-min-w={min.minW}
            gs-min-h={min.minH}
            gs-max-w={cols}
            gs-max-h={rows}
            data-widget-kind={widget.kind}
            data-own-hold={widget.config.longPress ? "" : undefined}
            data-invalid={invalid.includes(widget.id) || undefined}
            onFocus={editing ? () => setPicked(widget.id) : undefined}
          >
            {widget.id === lifted ? <div className="grid-stack-item-content widget-lifted" aria-hidden="true" /> : <GlassSurface className={`grid-stack-item-content widget ${widget.config.hideTitle ? "no-title" : ""}`} role="article" aria-label={label} tabIndex={editing ? 0 : undefined}
              data-card={widget.config.cardStyle} style={widget.config.accent ? { "--accent": widget.config.accent } as CSSProperties : undefined}>
              <header className="widget-title-bar widget-drag-handle" inert={editing}>
                {/* A phone or the preview has no large panels to open (they belong to the PC): a plain title there. */}
                {!device && widget.kind === "mixer" ? <MixerHead widget={widget} label={label} onOpen={onOpenWidget} />
                : !device && ["media", "discord", "agents", "notifications", "limits", "network"].includes(widget.kind) ? (
                  <button className="widget-heading widget-open" aria-label={widget.kind === "discord" ? t("Discord-Fenster öffnen") : t("{name} öffnen", { name: label })} onClick={() => onOpenWidget(widget)}>
                    {widget.kind === "media" ? <MediaAppIcon size={18} /> : widget.kind === "discord" ? <DiscordServerIcon size={18} /> : <WidgetIcon kind={widget.kind} />}<span className="widget-heading-text">{label}</span>
                  </button>
                ) : <span className="widget-heading" title={widget.config.title || spec.name}><WidgetIcon kind={widget.kind} /><span className="widget-heading-text">{widget.config.title || spec.name}</span></span>}
                {(device || widget.kind !== "mixer") && <span className="widget-indicator" />}
              </header>
              <div className="widget-body" inert={editing}>
                <WidgetBoundary><WidgetFrame widget={widget}><WidgetContent widget={widget} onOpen={()=>onOpenWidget(widget)} /></WidgetFrame></WidgetBoundary>
              </div>
            </GlassSurface>}
            {showsPencil({ kind: widget.kind, role, editing }) && widget.id !== lifted && <>{widget.kind === "shortcuts" && <CardPlus label={label} onEdit={() => editWidget({ id: widget.id })} />}<CardPencil label={label} onEdit={() => editWidget({ id: widget.id })} /></>}
            {widget.id === selected && <CardTools place={place} others={[...places].flatMap(([id, p]) => id === widget.id ? [] : [p])}
              cols={cols} rows={rows} gap={gap} label={label} onConfigure={() => onConfigure(widget.id)} onRemove={onAskRemove ? () => onAskRemove(widget) : undefined} />}
          </div>
        );
      })}
      {/* Anew with every new GridStack, see its effect: upright, 6 and 12 columns are the same cells but not the same one. */}
      {editing && <DropMark key={`${page.id} ${structure} ${shownColumns} ${gap} ${portrait}`} grid={grid} places={places} cols={cols} rows={rows} factor={unit.factor} least={minCells.current} />}
      {editing && shown.length > 0 && <EditHint />}
    </div>
  </>);
}
