// Sorting the pages at the right (PagesRail.tsx) with the mouse, a pen or a finger. While it is held the picture is the
// hand: its place goes straight to its style, nothing renders, and the others make room. Only what is dropped at another
// place changes the pages. All places of the list are equally high, so one distance (`step`) tells where everything is.

/** A press is a drag once the mouse or a pen moved this far. */
const START_PX = 5;
/** A finger holds this long instead; one that moves further meanwhile scrolls the list. */
const HOLD_MS = 250, SLACK_PX = 9;
/** What is let go glides to its place. */
const SETTLE_MS = 180;

/* ---------- where things are ---------- */
/** The place of a page that was at `from` and is held `dy` px further down: the one whose middle is nearest. */
export const placeAfter = (from: number, dy: number, step: number, count: number) =>
  step > 0 ? Math.max(0, Math.min(count - 1, from + Math.round(dy / step))) : from;
/** By how many places another page moves meanwhile: those between the old and the new place close up towards the old one. */
export const makesRoom = (index: number, from: number, to: number): -1 | 0 | 1 => (index > from && index <= to ? -1 : index < from && index >= to ? 1 : 0);
/** Between the first and the last place it follows the hand exactly, beyond them only a little. */
export function heldBack(dy: number, least: number, most: number): number {
  const inside = Math.max(least, Math.min(most, dy)), over = dy - inside;
  return inside + Math.sign(over) * 16 * (1 - 40 / (40 + Math.abs(over)));
}
/** How fast a list scrolls (px per second) while something is held near its upper (negative) or lower end. */
export function edgeSpeed(y: number, top: number, bottom: number): number {
  const zone = Math.min(64, (bottom - top) / 4), up = top + zone - y, down = y - (bottom - zone), near = Math.min(1, Math.max(up, down) / zone);
  return near > 0 ? (down > up ? 1 : -1) * (90 + 760 * near * near) : 0;
}

/* ---------- the list ---------- */
export const pagesOf = (list: Element) => Array.from(list.children).filter((child): child is HTMLElement => child instanceof HTMLElement && child.dataset.page !== undefined);
const stepOf = (pages: readonly HTMLElement[]) => (pages.length > 1 ? pages[1].offsetTop - pages[0].offsetTop : 0);
/** Nothing glides for someone who does not want motion (the system's setting or EmberDeck's own). */
export const isCalm = (element: Element) => !!element.closest(".reduce-motion") || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Scrolls while `at` gives a height near one of the list's ends (null: nothing is held over it). Returns what ends it. */
export function scrollAtEdge(list: HTMLElement, at: () => number | null, scrolled?: () => void): () => void {
  const { top, bottom } = list.getBoundingClientRect();
  let frame = 0, last = 0, place = list.scrollTop;
  const run = (now: number) => {
    const y = at(), speed = y === null ? 0 : edgeSpeed(y, top, bottom);
    if (!speed) place = list.scrollTop;
    else {
      place = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, place + speed * Math.min(50, now - last) / 1000));
      list.scrollTop = place;
      scrolled?.();
    }
    last = now;
    frame = requestAnimationFrame(run);
  };
  frame = requestAnimationFrame((now) => { last = now; run(now); });
  return () => cancelAnimationFrame(frame);
}

/** The room below the last entry (rail.css): a list that is only this much higher than its place hides nothing. */
const AFTER = 12;
/** Scrolls just as far that a page is whole in the list, clear of its fading ends; with the last one also what follows it. */
export function reveal(list: HTMLElement, index: number, smooth: boolean) {
  const pages = pagesOf(list), page = pages[index], clear = 38;
  if (!page || list.scrollHeight - list.clientHeight <= AFTER) return;
  const top = index ? page.offsetTop - clear : 0, bottom = index === pages.length - 1 ? list.scrollHeight : page.offsetTop + page.offsetHeight + clear;
  const to = top < list.scrollTop ? top : bottom > list.scrollTop + list.clientHeight ? Math.min(top, bottom - list.clientHeight) : null;
  if (to !== null) list.scrollTo?.({ top: to, behavior: smooth && !isCalm(list) ? "smooth" : "auto" });
}

/** After a change by the keys, the menu or a step back: the pages slide from their old places (`before`: their ids). */
export function slideFrom(list: HTMLElement, before: readonly string[]) {
  const pages = pagesOf(list), step = stepOf(pages);
  if (!step || isCalm(list)) return;
  pages.forEach((page, index) => {
    const was = before.indexOf(page.dataset.page!);
    if (was >= 0 && was !== index) page.animate?.([{ transform: `translate3d(0, ${(was - index) * step}px, 0)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2, .8, .2, 1)" });
  });
}

/* ---------- the drag ---------- */
export interface SortActions {
  /** A page was picked up. */
  lifted(): void;
  /** Dropped at another place. The list has to show the new order when this returns. */
  dropped(from: number, to: number): void;
  /** A finger held a page and let it go where it was. */
  tapped(index: number): void;
}
export interface PageSort {
  /** pointerdown on a page (its element in the list). */
  press(event: PointerEvent, page: HTMLElement): void;
  /** Whether this click only ended a drag. Asked once per click. */
  endedDrag(event: MouseEvent): boolean;
  /** Puts everything back at once: the pages changed under the hand, or the list goes. */
  stop(): void;
  /** Ends its work for this list. */
  end(): void;
}
interface Running { holds: boolean; finish(keep: boolean): void; stop(): void }

export function createPageSort(list: HTMLElement, actions: () => SortActions): PageSort {
  let running: Running | null = null, swallow = false;
  // Browsers only ask a handler that was there when the touch began whether the list may scroll.
  const hold = (event: TouchEvent) => { if (running?.holds && event.cancelable) event.preventDefault(); };
  list.addEventListener("touchmove", hold, { passive: false });

  const press = (event: PointerEvent, item: HTMLElement) => {
    if (event.button !== 0 || !event.isPrimary) return;
    // A press while the last page still glides: that one is at its place now, and only then the list knows where this one is.
    running?.finish(true);
    swallow = false;
    const pages = pagesOf(list), from = pages.indexOf(item), count = pages.length;
    if (from < 0 || count < 2) return;
    const step = stepOf(pages), touch = event.pointerType === "touch", pointer = event.pointerId;
    let y = event.clientY, start = y, scroll = list.scrollTop, to = from, moved = false, gliding = false, timer = 0;
    let stopScrolling: (() => void) | null = null;

    const paint = () => {
      const dy = y - start + list.scrollTop - scroll, next = placeAfter(from, dy, step, count);
      item.style.transform = `translate3d(0, ${heldBack(dy, -from * step, (count - 1 - from) * step)}px, 0)`;
      if (next === to) return;
      to = next;
      pages.forEach((page, index) => {
        if (index === from) return;
        const room = makesRoom(index, from, to);
        page.style.transform = room ? `translate3d(0, ${room * step}px, 0)` : "";
      });
    };
    const lift = () => {
      if (touch) start = y;
      scroll = list.scrollTop;
      session.holds = true;
      list.dataset.sorting = "";
      item.dataset.lifted = "";
      try { item.setPointerCapture(pointer); } catch { /* it was let go meanwhile */ }
      if (touch) navigator.vibrate?.(8);
      stopScrolling = scrollAtEdge(list, () => y, paint);
      list.addEventListener("scroll", paint, { passive: true });
      actions().lifted();
    };
    /** Nothing listens any more. */
    const quiet = () => {
      window.clearTimeout(timer);
      stopScrolling?.();
      list.removeEventListener("scroll", paint);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", leave);
      window.removeEventListener("keydown", key, true);
    };
    /** Every place is the list's own again, without a glide. */
    const clear = () => {
      running = null;
      delete list.dataset.sorting;
      delete item.dataset.lifted;
      item.style.transition = "";
      for (const page of pages) page.style.transform = "";
    };
    const settle = () => {
      window.clearTimeout(timer);
      clear();
      if (to !== from) actions().dropped(from, to);
    };
    const finish = (keep: boolean) => {
      if (gliding) { settle(); return; }
      quiet();
      if (!session.holds) { running = null; return; }
      session.holds = false;
      swallow = true;
      if (keep && touch && !moved) { clear(); actions().tapped(from); return; }
      if (!keep) { to = from; for (const page of pages) if (page !== item) page.style.transform = ""; }
      if (isCalm(list)) { settle(); return; }
      gliding = true;
      item.style.transition = `transform ${SETTLE_MS}ms cubic-bezier(.2, .8, .2, 1)`;
      item.style.transform = `translate3d(0, ${(to - from) * step}px, 0)`;
      timer = window.setTimeout(settle, SETTLE_MS);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      y = e.clientY;
      if (!session.holds) {
        const far = Math.hypot(e.clientX - event.clientX, y - event.clientY);
        if (touch) { if (far > SLACK_PX) finish(false); return; }
        if (far < START_PX) return;
        lift();
      }
      moved ||= !touch || Math.abs(y - start) > START_PX;
      paint();
    };
    const up = (e: PointerEvent) => { if (e.pointerId === pointer) finish(true); };
    const cancel = (e: PointerEvent) => { if (e.pointerId === pointer) finish(false); };
    const leave = () => finish(false);
    // Before anything else that Escape would close.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && session.holds) { e.preventDefault(); e.stopImmediatePropagation(); finish(false); } };
    const session: Running = { holds: false, finish, stop: () => { quiet(); clear(); } };
    running = session;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", leave);
    window.addEventListener("keydown", key, true);
    if (touch) timer = window.setTimeout(lift, HOLD_MS);
  };
  const stop = () => running?.stop();
  return {
    press, stop,
    endedDrag: (event) => {
      // The keys click without a pointer (detail 0): never what a drag left behind.
      const ended = swallow && event.detail > 0;
      if (ended) swallow = false;
      return ended;
    },
    end: () => { stop(); list.removeEventListener("touchmove", hold); },
  };
}
