// What one does on the stage, in a layer over the drawn device and in the panel's own document: choosing a card, taking it
// into the hand, pulling it larger or smaller at its edges, and all of it with the keyboard. The page below only shows.
// Everything here has the window's own px, so targets stay large however small the device is drawn.
import "../../locales/en-studio";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";
import { t } from "../../i18n";
import { oriented } from "../../preview/deviceSizes";
import type { Widget } from "../../types";
import { widgetName } from "../HiddenWidgets";
import { boxesOf, orderOf, placeOf } from "../layout/follow";
import { dropMove, moveBy, planResize, widgetOf } from "../layout/model";
import { presetAt, presetNames } from "../layout/sizes";
import { boardOf, sameSize, type Place, type Size } from "../layout/types";
import type { Grip } from "./drag";
import { useGesture } from "./HandLayer";
import { watchStage, type Rect, type StageFrame, type StageGeometry } from "./stageFrame";
import { copyCard } from "./stillCopy";
import { sheetsOf } from "./stillSheets";
import { useStudioRoomContext } from "./store";
import "./stage.css";

const arrows: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const grips: readonly Grip[] = [[0, -1], [1, 0], [0, 1], [-1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
/** How near to an edge a press takes it, and from which length a side has a place for a finger in its middle. */
const REACH = { mouse: 9, corner: 15, finger: 22 }, SIDE_FOR_FINGER = 118, SMALL = 88;

/** The edge or corner of the chosen card a press takes: all along the edges with the mouse, with a finger its corners and
 * the middle of a long edge; on a small card only the last corner, so the finger still finds the card itself. */
export function gripAt(r: Rect, x: number, y: number, finger: boolean): Grip | null {
  const corner = finger ? REACH.finger : REACH.corner, near = (value: number, start: number, length: number, reach: number) => {
    const first = Math.abs(value - start), last = Math.abs(value - start - length);
    return Math.min(first, last) > reach ? 0 : last <= first ? 1 as const : -1 as const;
  };
  const dx = near(x, r.x, r.width, corner), dy = near(y, r.y, r.height, corner);
  if (dx && dy) return finger && Math.min(r.width, r.height) < SMALL && (dx < 0 || dy < 0) ? null : [dx, dy];
  const inX = x > r.x && x < r.x + r.width, inY = y > r.y && y < r.y + r.height;
  const middle = (value: number, start: number, length: number) => !finger || (length >= SIDE_FOR_FINGER && Math.abs(value - start - length / 2) <= REACH.finger);
  const edge = finger ? REACH.finger : REACH.mouse, side = near(x, r.x, r.width, edge), end = near(y, r.y, r.height, edge);
  if (side && inY && middle(y, r.y, r.height)) return [side, 0];
  if (end && inX && middle(x, r.x, r.width)) return [0, end];
  return null;
}
const rectOf = (g: StageGeometry, p: Place): Rect => ({ x: p.x * g.cell.w + g.gap / 2, y: p.y * g.cell.h + g.gap / 2, width: p.w * g.cell.w - g.gap, height: p.h * g.cell.h - g.gap });
const at = ({ x, y, width, height }: Rect): CSSProperties => ({ transform: `translate(${x}px, ${y}px)`, width, height });

export function StageOverlay({ frame }: { frame: HTMLIFrameElement | null }) {
  const { studio, drag, apply, size } = useStudioRoomContext(), { set, page: index, side, selected, device } = studio, page = set.pages[index];
  const gesture = useGesture(drag);
  const root = useRef<HTMLDivElement>(null), hint = useId();

  /* ---------- the page below ---------- */
  const [view, setView] = useState<StageFrame | null>(null), [geometry, setGeometry] = useState<StageGeometry | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    const element = root.current!.parentElement!;
    let watched: StageFrame | null = null, measured = "";
    const measure = () => {
      const next = watched?.geometry() ?? null, key = JSON.stringify(next);
      if (key !== measured) { measured = key; setGeometry(next); }
      redraw();
    };
    watched = frame && watchStage(element, frame, measure);
    setView(watched);
    if (!watched) return;
    measure();
    const own = watched, leave = drag.mountStage({
      element, frame: own,
      picture: (id) => {
        const card = own.card(id), g = own.geometry();
        return card && g ? { ...copyCard(card, document), taken: Date.now(), cell: { width: g.cell.w / g.scale, height: g.cell.h / g.scale } } : null;
      },
    });
    return () => { leave(); own.dispose(); setView(null); setGeometry(null); };
  }, [frame, drag]);
  // What is taken up looks in the hand as it does on the device, from the first moment: the page's styles are read ahead for
  // each screen, and those a widget brings along when it is first shown as soon as it does.
  const { width, height } = oriented(size, side);
  useEffect(() => {
    if (!view) return;
    const read = () => { sheetsOf(view.document); }, timer = window.setTimeout(read, 120), more = new MutationObserver(read);
    more.observe(view.document.head, { childList: true });
    return () => { window.clearTimeout(timer); more.disconnect(); };
  }, [view, width, height]);

  /* ---------- what lies where ---------- */
  const carry = gesture?.what === "card" ? gesture : null, pull = gesture?.what === "size" ? gesture : null, holding = carry?.phase === "drag";
  const cards = useMemo(() => {
    if (!page) return [];
    const boxes = new Map(boxesOf(page, side).map((box) => [box.id, box]));
    return orderOf([...boxes.values()]).map(({ id }) => ({ widget: page.widgets.find((w) => w.id === id)!, place: boxes.get(id)! as Place }));
  }, [page, side]);
  const board = boardOf(page, side), fits = geometry?.cols === board.cols && geometry.rows === board.rows;
  const state = !geometry || !fits ? "off" : view?.shows(page, side) ? "ready" : "soon";
  const chosen = cards.find(({ widget }) => widget.id === selected), ring = pull?.id === selected ? pull.place : chosen?.place;
  const spot = carry && carry.phase !== "back" && carry.spot?.at === "stage" ? carry.spot : null;
  const sizeName = (widget: Widget, { w, h }: Size) => {
    const preset = presetAt(widget.kind, device.form, side, { w, h }, !!page.fine);
    return preset ? t(presetNames[preset]) : t("{w} × {h}", { w, h });
  };

  /* ---------- by keyboard ---------- */
  const [said, setSaid] = useState("");
  // The same words once more are read again.
  const say = useCallback((text: string) => setSaid((last) => (last === text ? `${text}\u00a0` : text)), []);
  /** Takes a card away or to another page. The focus goes to the first of these cards that is there then: refused, it stays. */
  const thenFocus = (act: () => void, ...ids: (string | undefined)[]) => {
    flushSync(act);
    const there = [...root.current!.querySelectorAll<HTMLElement>("[data-card]")];
    ids.map((id) => there.find((card) => card.dataset.card === id)).find(Boolean)?.focus({ preventScroll: true });
  };
  const keys = (event: KeyboardEvent<HTMLElement>, widget: Widget, place: Place) => {
    if (event.altKey || event.ctrlKey || event.metaKey || drag.busy()) return;
    const { id } = widget, name = widgetName(widget), step = arrows[event.key];
    if (step) {
      event.preventDefault();
      const [dx, dy] = step;
      if (event.shiftKey) {
        const next = { w: place.w + dx, h: place.h + dy };
        // At the end of the page it grows towards the other side.
        const plan = [{ x: place.x, y: place.y }, { x: place.x - Math.max(0, dx), y: place.y - Math.max(0, dy) }].map((corner) => planResize(set, id, side, { ...corner, ...next })).find((found) => found && !sameSize(found.place, place));
        if (plan && apply(dropMove(set, id, index, side, plan), { select: id })) say(t("{name}: {size}", { name, size: t("{w} mal {h} Felder", { w: plan.place.w, h: plan.place.h }) }));
        else say(dx + dy > 0 ? t("„{name}“ kann hier nicht größer werden.", { name }) : t("„{name}“ kann nicht kleiner werden.", { name }));
        return;
      }
      const moved = moveBy(set, id, side, dx, dy), now = moved && placeOf(moved.pages[index], widgetOf(moved, id)!, side);
      if (moved && now && apply(moved, { select: id })) say(t("{name}: Spalte {x}, Zeile {y}", { name, x: now.x + 1, y: now.y + 1 }));
      else say(t("Dort ist kein Platz."));
      return;
    }
    if (event.key === "Enter") { event.preventDefault(); studio.configure(id); }
    else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      const i = cards.findIndex((card) => card.widget.id === id);
      thenFocus(() => studio.remove(id), id, (cards[i + 1] ?? cards[i - 1])?.widget.id);
    } else if (event.key === "PageDown" || event.key === "PageUp") {
      event.preventDefault();
      const to = index + (event.key === "PageDown" ? 1 : -1);
      if (to >= 0 && to < set.pages.length) thenFocus(() => studio.moveToPage(id, to), id);
    } else if (event.key === "Escape" && selected) { event.preventDefault(); event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); studio.select(null); }
  };

  /* ---------- by hand ---------- */
  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const finger = event.pointerType === "touch", box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.dataset.finger = String(finger);
    if (!geometry || state === "off") return;
    const grip = ring && selected ? gripAt(rectOf(geometry, ring), event.clientX - box.left, event.clientY - box.top, finger) : null;
    if (grip) { drag.fromGrip(event, selected!, grip); return; }
    const card = (event.target as Element).closest<HTMLElement>("[data-card]"), widget = card && widgetOf(set, card.dataset.card!);
    if (widget) drag.fromStage(event, widget.id, widgetName(widget), card);
  };
  const small = ring && geometry ? (([w, h]) => ({ x: w >= SIDE_FOR_FINGER, y: h >= SIDE_FOR_FINGER }))([ring.w * geometry.cell.w - geometry.gap, ring.h * geometry.cell.h - geometry.gap]) : null;

  return <div ref={root} className="st-over" data-state={state} data-busy={(holding || pull) ? "" : undefined} onPointerDown={press}
    onPointerMove={(event) => { event.currentTarget.dataset.finger = String(event.pointerType === "touch"); }}
    style={geometry ? { left: geometry.x, top: geometry.y, width: geometry.cols * geometry.cell.w, height: geometry.rows * geometry.cell.h, "--st-r": `${geometry.radius}px`, "--st-gap": `${geometry.gap}px` } as CSSProperties : undefined}>
    <p id={hint} className="st-read">{t("Pfeiltasten verschieben, Umschalt und Pfeiltasten ändern die Größe, Eingabe öffnet die Einstellungen, Entf entfernt.")}</p>
    {geometry && spot?.plan && <span className="st-slot" aria-hidden="true" style={at(rectOf(geometry, spot.plan.place))} />}
    {geometry && !carry?.fresh && cards.map(({ widget, place }, i) => {
      const name = widgetName(widget);
      return <button key={widget.id} type="button" className="st-box" data-card={widget.id} style={at(rectOf(geometry, place))} aria-pressed={widget.id === selected} aria-describedby={hint}
        aria-label={t("{name}, {size}, Platz {v} von {count}", { name, size: sizeName(widget, place), v: i + 1, count: cards.length })}
        onClick={() => studio.select(widget.id)} onDoubleClick={() => studio.configure(widget.id)} onKeyDown={(event) => keys(event, widget, place)} />;
    })}
    {geometry && chosen && ring && !carry && <div key={chosen.widget.id} className="st-ring" aria-hidden="true" data-pull={pull ? "" : undefined} style={at(rectOf(geometry, ring))}>
      {grips.map(([x, y]) => <span key={`${x}${y}`} className="st-grip" data-x={x} data-y={y} data-mark={(x && y ? x + y === 2 : y ? small?.x : small?.y) || undefined} />)}
      {pull && <strong className="st-size" data-at={pull.grip[1] < 0 ? "bottom" : "top"} data-limited={pull.limited || undefined}>{sizeName(chosen.widget, pull.place)}</strong>}
    </div>}
    {holding && spot && !spot.plan && <p className="st-full" aria-hidden="true">{t("Hier ist kein Platz")}</p>}
    {geometry && state === "ready" && !cards.length && !carry && <p className="st-blank">{t("Zieh ein Widget hierher oder tippe links auf eins.")}</p>}
    <p className="st-read" role="status">{said}</p>
  </div>;
}
