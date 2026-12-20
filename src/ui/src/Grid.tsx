import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { GridStack, type GridStackNode } from "gridstack";
import { GripHorizontal, Settings2 } from "lucide-react";
import "gridstack/dist/gridstack.min.css";
import { minSize, widgetCatalog } from "./profile";
import { deviceMinSize, shownLayoutForm } from "./deviceLayouts";
import { useProfile } from "./DeckContext";
import type { Orientation, Page, Widget } from "./types";
import { portraitLayout, resolveOrientation, type Placement } from "./portrait";
import { collisionFreePlaces } from "./gridPlaces";
import { pushNeighbours, roomToTheRight, type PushEngine } from "./gridPush";
import { invalidNodes, rasterSize } from "./layoutEdit";
import { unitOf, type Columns } from "./gridUnit";
import { GlassSurface } from "./GlassSurface";
import { useActionRunner } from "./CustomWidget";
import { DiscordServerIcon, WidgetContent, WidgetIcon } from "./widgets";
import { MediaAppIcon } from "./NowPlaying";
import { WidgetBoundary } from "./ErrorBoundary";
import { t } from "./i18n";
import { hostRole } from "./transport";
import { WidgetFrame } from "./widgetContext";

/** Landscape or portrait raster for Home pages: follows the window shape unless the setting forces one. */
export function useOrientation(setting: Orientation | undefined) {
  const [orientation, setOrientation] = useState(() => resolveOrientation(setting, window.innerWidth, window.innerHeight));
  useEffect(() => {
    const update = () => setOrientation(resolveOrientation(setting, window.innerWidth, window.innerHeight));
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
  onOpenWidget,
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
  onOpenWidget: (widget: Widget) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const grid = useRef<GridStack | null>(null);
  const device = hostRole() !== "panel";
  // The form of the layout shown (phone or tablet), as the editor's refusal reads it.
  const form = shownLayoutForm(useProfile());
  /** Every card's smallest size in the raster shown, as drawn (for GridStack's nodes, below). */
  const minCells = useRef(new Map<string, { minW: number; minH: number }>());
  const layoutCallback = useRef(onLayout);
  layoutCallback.current = onLayout;
  const pageRef = useRef(page);
  pageRef.current = page;
  const syncing = useRef(false);
  const portrait = orientation === "portrait";
  const unit = unitOf(page);
  const shownColumns: Columns = unit.fine ? 24 : columns === 24 ? 12 : columns;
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
        handle: ".widget-drag-handle",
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
    // A mouse move without a pressed button cannot belong to a drag or resize. Windows sends such moves with the
    // position of the resting cursor when the window repaints, for example while a finger resizes on the touch panel
    // and the cursor rests elsewhere. GridStack would take one as the new corner and the card would jump on release.
    let pressed = false;
    const press = (event: MouseEvent) => {
      pressed = !!(event.target as Element | null)?.closest?.(".ui-resizable-handle, .widget-drag-handle") && !!root.current?.contains(event.target as Node);
    };
    const release = () => { pressed = false; };
    const strayMove = (event: MouseEvent) => {
      if (pressed && event.buttons === 0) event.stopImmediatePropagation();
    };
    window.addEventListener("mousedown", press, true);
    window.addEventListener("mouseup", release, true);
    window.addEventListener("mousemove", strayMove, true);
    const observer = new ResizeObserver(() => {
      if (root.current) instance.cellHeight(root.current.clientHeight / rows);
    });
    observer.observe(root.current);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("mousedown", press, true);
      window.removeEventListener("mouseup", release, true);
      window.removeEventListener("mousemove", strayMove, true);
      observer.disconnect();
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
  // GridStack reads gs-min-w/-h once, when a card is added, and the grid is built before the editor turns on: on a phone
  // or tablet the smallest size of every card as drawn (minCells, deviceMinSize while editing) goes to its node.
  useLayoutEffect(() => { if (device) for (const node of grid.current?.engine.nodes ?? []) Object.assign(node, minCells.current.get(node.id!)); });
  // Touch in edit mode: GridStack waits for a 300 ms motionless press before a touch drag starts
  // (meant for scrollable pages) and drops the gesture when the finger moves earlier, so a natural
  // drag on the panel did nothing. The deck never scrolls, so header and resize grip start at once:
  // their touches are taken before GridStack's delayed handler and replayed as mouse events.
  useEffect(() => {
    const el = root.current;
    if (!el || !editing) return;
    let active = false;
    const send = (type: string, point: Touch, target: EventTarget) =>
      target.dispatchEvent(new MouseEvent(type, {
        bubbles: true, cancelable: true, view: window, button: 0, buttons: type === "mouseup" ? 0 : 1,
        clientX: point.clientX, clientY: point.clientY, screenX: point.screenX, screenY: point.screenY,
      }));
    const start = (event: TouchEvent) => {
      const target = event.target as Element | null;
      if (event.touches.length !== 1 || !target?.closest(".widget-drag-handle, .ui-resizable-handle") || target.closest("button")) return;
      event.stopPropagation();
      if (event.cancelable) event.preventDefault();
      active = true;
      send("mousedown", event.touches[0], target);
    };
    const move = (event: TouchEvent) => {
      if (!active) return;
      if (event.cancelable) event.preventDefault();
      send("mousemove", event.touches[0], document);
    };
    const end = (event: TouchEvent) => {
      if (!active) return;
      active = false;
      send("mouseup", event.changedTouches[0], document);
    };
    // Windows can cancel a touch (palm rejection, a system gesture). That is not a drop: Escape is GridStack's own
    // way to cancel a move and put the card back; a resize has no cancel there and ends like a release (Undo helps).
    const cancel = (event: TouchEvent) => {
      if (!active) return;
      // Not bubbling: only GridStack's listener on document gets it, not the window handler that ends edit mode.
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: false }));
      end(event);
    };
    el.addEventListener("touchstart", start, { capture: true, passive: false });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", cancel);
    return () => {
      el.removeEventListener("touchstart", start, { capture: true });
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", cancel);
    };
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
  const { execute, dialog } = useActionRunner();
  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const cancelHold = () => { if (hold.current) window.clearTimeout(hold.current.timer); };
  return (
    <div
      ref={root}
      className={`grid-stack ${editing ? "editing" : ""} ${portrait ? "portrait" : ""}`}
      data-testid="widget-grid"
      data-orientation={orientation}
      data-raster={`${cols}x${rows}`}
      onPointerDown={(event) => {
        cancelHold();
        if (editing) return;
        const id = (event.target as Element).closest?.(".grid-stack-item")?.getAttribute("gs-id");
        const action = page.widgets.find((w) => w.id === id)?.config.longPress;
        if (!action) { hold.current = null; return; }
        const state = { x: event.clientX, y: event.clientY, fired: false, timer: 0 };
        state.timer = window.setTimeout(() => { state.fired = true; navigator.vibrate?.(15); execute(action); }, 600);
        hold.current = state;
      }}
      onPointerMove={(event) => { const h = hold.current; if (h && Math.hypot(event.clientX - h.x, event.clientY - h.y) > 12) cancelHold(); }}
      onPointerUp={cancelHold}
      onPointerCancel={cancelHold}
      onClickCapture={(event) => { if (hold.current?.fired) { event.stopPropagation(); event.preventDefault(); hold.current = null; } }}
      onContextMenu={(event) => { if (hold.current) event.preventDefault(); }}
    >
      {dialog}
      {invalid.length > 0 && <p className="grid-portrait-note invalid" role="alert">
        {t("Dort ist kein Platz: Das Widget würde über den Rand oder unter seine Mindestgröße geschoben. Erst ein anderes Widget verkleinern oder verschieben.")}
      </p>}
      {/* A phone or tablet never hides a widget silently: what does not fit its raster is arranged on the PC. */}
      {device && !editing && hidden.length > 0 && <p className="grid-device-note" role="status">
        {hidden.length === 1 ? t("Ein Widget passt auf diesem Gerät nicht – am PC anordnen.") : t("{count} Widgets passen auf diesem Gerät nicht – am PC anordnen.", { count: hidden.length })}</p>}
      {editing && hidden.length > 0 && <div className="grid-portrait-note" role="status">
        {/* Turned only a page GridStack could not lay out as stored hides a card (gridPlaces.ts): no word of portrait there. */}
        <p>{portrait ? t("Im Hochformat passen {count} Widgets nicht auf diese Seite. Ein Widget verkleinern oder entfernen.", { count: hidden.length })
          : t("{count} Widgets passen nicht auf diese Seite. Ein Widget verkleinern oder entfernen.", { count: hidden.length })}</p>
        {/* The hidden widgets have no card here: their settings (remove, move to another page) stay reachable. */}
        <ul className="grid-hidden-list">
          {hidden.map((widget) => <li key={widget.id}>
            <span>{labelOf(widget)}</span>
            <button className="secondary-button small" aria-label={t("{name} konfigurieren", { name: labelOf(widget) })} onClick={() => onConfigure(widget.id)}>
              <Settings2 size={15} />{t("Einstellen")}</button>
          </li>)}
        </ul>
      </div>}
      {shown.map((widget) => {
        const spec = widgetCatalog[widget.kind];
        const place = geometry(widget)!;
        // On a phone or tablet a resize stops at the size the widget fits there (deviceLayouts.ts phoneMinSize), or at
        // its own size when it is smaller already (an own layout from before): GridStack never grows a card by itself.
        const own = device && editing ? deviceMinSize(widget.kind, unit, portrait, { w: place.w * scale, h: place.h }, form) : minSize(widget.kind, unit);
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
            data-invalid={invalid.includes(widget.id) || undefined}
          >
            <GlassSurface className={`grid-stack-item-content widget ${widget.config.hideTitle ? "no-title" : ""}`} role="article" aria-label={label}
              data-card={widget.config.cardStyle} style={widget.config.accent ? { "--accent": widget.config.accent } as CSSProperties : undefined}>
              <header className="widget-drag-handle" onContextMenu={event => event.preventDefault()}>
                {/* A phone or the preview has no large panels to open (they belong to the PC): a plain title there. */}
                {!editing && !device && ["media", "mixer", "discord", "agents", "notifications", "limits", "network"].includes(widget.kind) ? (
                  <button className="widget-heading widget-open" aria-label={widget.kind === "discord" ? t("Discord-Fenster öffnen") : t("{name} öffnen", { name: label })} onClick={() => onOpenWidget(widget)}>
                    {widget.kind === "media" ? <MediaAppIcon size={18}/> : widget.kind === "discord" ? <DiscordServerIcon size={18}/> : <WidgetIcon kind={widget.kind}/>}<span className="widget-heading-text">{label}</span>
                  </button>
                ) : <span className="widget-heading" title={widget.config.title || spec.name}><WidgetIcon kind={widget.kind}/><span className="widget-heading-text">{widget.config.title || spec.name}</span></span>}
                {editing ? (
                  <>
                    <GripHorizontal size={17} className="drag-grip" />
                    <button
                      className="icon-button small"
                      aria-label={t("{name} konfigurieren", { name: label })}
                      data-tour="widget-config"
                      onClick={() => onConfigure(widget.id)}
                    >
                      <Settings2 size={17} />
                    </button>
                  </>
                ) : widget.kind === "mixer" && !device ? (
                  // Options right on the card (the apps in the mixer), without a trip into the settings.
                  <button className="icon-button small widget-options" aria-label={t("Apps im Mixer wählen")}
                    onClick={() => window.dispatchEvent(new CustomEvent("emberdeck:widget-options", { detail: widget.id }))}><Settings2 size={17} /></button>
                ) : (
                  <span className="widget-indicator" />
                )}
              </header>
              <div className="widget-body">
                <WidgetBoundary><WidgetFrame widget={widget}><WidgetContent widget={widget} onOpen={()=>onOpenWidget(widget)} /></WidgetFrame></WidgetBoundary>
              </div>
            </GlassSurface>
          </div>
        );
      })}
    </div>
  );
}
