// Rows that go on sideways (tabs, chips, covers), under a mouse. A finger swipes them; a mouse had no way there: its wheel goes up
// and down, and these rows show no bar. So the wheel moves them, they can be dragged, and an end fades where more follows. Once
// for the whole interface of the PC: a row needs nothing for it, it is known by how it scrolls. Loaded with the first move of a
// mouse (main.tsx), so a touch panel never has any of it, and what shows (mouseRows.css) shows only while a mouse is over the page.
import "./mouseRows.css";

/** It scrolls sideways and only so. Text one selects with the mouse is no row. */
const isRow = (element: Element): element is HTMLElement => element instanceof HTMLElement && element.clientWidth > 0 && element.scrollWidth - element.clientWidth > 2
  && element.scrollHeight - element.clientHeight <= 2 && !element.matches("input, textarea, select, pre") && /auto|scroll/.test(getComputedStyle(element).overflowX);
const calm = (row: Element) => !!row.closest(".reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The rows a mouse has been over. */
const known = new WeakSet<Element>();
/** Where a row is moving to, so that quick turns of the wheel add up; forgotten once it rests. */
const goals = new WeakMap<Element, { to: number; rest: number }>();

/** Marks the ends where more follows. */
function read(row: HTMLElement) {
  const at = row.scrollLeft, goes = [at > 2 && "back", row.scrollWidth - row.clientWidth - at > 2 && "on"].filter(Boolean).join(" ");
  if (row.dataset.goes !== goes) row.dataset.goes = goes;
}

function onScroll({ currentTarget }: Event) {
  const row = currentTarget as HTMLElement, goal = goals.get(row);
  read(row);
  if (!goal) return;
  window.clearTimeout(goal.rest);
  goal.rest = window.setTimeout(() => goals.delete(row), 160);
}

function onWheel(event: WheelEvent) {
  const row = event.currentTarget as HTMLElement, { deltaX, deltaY, deltaMode } = event;
  // Zooming, a touchpad that goes sideways by itself, and what something inside has taken already (a volume bar).
  if (event.defaultPrevented || event.ctrlKey || event.shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) return;
  const old = goals.get(row), from = old?.to ?? row.scrollLeft, to = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, from + deltaY * (deltaMode ? 40 : 1)));
  // At its end the wheel is for what lies around it again.
  if (Math.abs(to - from) < 1) return;
  event.preventDefault();
  window.clearTimeout(old?.rest);
  goals.set(row, { to, rest: window.setTimeout(() => goals.delete(row), 160) });
  row.scrollTo({ left: to, behavior: calm(row) || Math.abs(deltaY) < 40 && !deltaMode ? "auto" : "smooth" });
}

function onPress(event: PointerEvent) {
  const row = event.currentTarget as HTMLElement;
  if (event.pointerType !== "mouse" || event.button || !isRow(row) || (event.target as Element).closest("input, textarea, select, [role=slider]")) return;
  // Its own bar, where it shows one.
  if (event.target === row && event.offsetY > row.clientHeight) return;
  const { clientX, pointerId } = event, start = row.scrollLeft;
  let drags = false;
  goals.delete(row);
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    if (!next.buttons) { end(); return; }
    if (!drags && Math.abs(next.clientX - clientX) < 6) return;
    drags = true;
    row.dataset.held = "";
    row.scrollLeft = start + clientX - next.clientX;
  };
  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    if (!drags) return;
    delete row.dataset.held;
    // The click that follows at once belongs to the drag.
    const eat = (click: Event) => { click.stopPropagation(); click.preventDefault(); };
    window.addEventListener("click", eat, true);
    window.setTimeout(() => window.removeEventListener("click", eat, true));
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** The mouse is over this now: the row it lies in, if any. */
function over(target: Element | null | undefined) {
  for (let element = target; element; element = element.parentElement) {
    const old = known.has(element);
    if (!old && !isRow(element)) continue;
    const row = element as HTMLElement;
    read(row);
    if (old) return;
    known.add(row);
    row.addEventListener("scroll", onScroll, { passive: true });
    row.addEventListener("wheel", onWheel, { passive: false });
    row.addEventListener("pointerdown", onPress);
    // A cover is a picture: the browser would carry that away instead.
    row.addEventListener("dragstart", (drag) => drag.preventDefault());
    return;
  }
}
window.addEventListener("pointerover", (event) => { if (event.pointerType === "mouse") over(event.target as Element); }, { capture: true, passive: true });
// It lies on one already when this arrives.
over([...document.querySelectorAll(":hover")].at(-1));
