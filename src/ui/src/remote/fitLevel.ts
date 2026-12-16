// The phone page's rule (A3, decision E8): a widget's content never scrolls inside its card and is never cut off. A part
// that can show less steps down through its levels – the most complete first – until its content fits its own box, and
// is measured again whenever the box or its content changes size (another card size, another text size, a longer name).
// The level is the element's data-fit value; the stylesheet hides what a level leaves out. When no level fits, the last
// one stays: the smallest size of a kind on a device (deviceLayouts.ts phoneMinSize) leaves room for it.
import { useLayoutEffect, type RefObject } from "react";

// Lists that scroll on the panel (news, prices, the shortcut tiles, a checklist …) show whole entries on a device, page
// by page (fitLists): the list is clipped instead of scrolling (remote.css: [data-device-list]), it is moved to the page's
// first line, entries outside the page are hidden and inert, and "+N weitere" turns the page (RemoteWidgets.tsx).

/** Whether an element's content fits its box (1 px of rounding allowed). */
export const contentFits = (el: HTMLElement) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;

/** Sets the first level whose content fits on `el` (else the last one) and returns it. */
export function fitLevel(el: HTMLElement, levels: readonly string[]): string {
  for (const level of levels) {
    el.dataset.fit = level;
    if (contentFits(el)) return level;
  }
  return levels[levels.length - 1];
}

/** Height (and width) of the room a paged list keeps free at its end for the "+N weitere" button (remote.css .remote-more)
 * or the shortcut tiles' dots (DOTS_ROOM): their 44 px touch target with a 2 px gap, in screen pixels on every level of
 * the body (the buttons' anchor undoes its zoom, review K-2). */
export const MORE_ROOM = { height: 46, width: 96 } as const;
export const DOTS_ROOM = 46;
/** How high the button and the dots are drawn (remote.css .remote-more, .remote-more.dots): at the room's lower end, their
 * 44 px touch target reaching up into the room only, never over the list's last row (review M-3). */
export const MORE_HEIGHT = 30, DOTS_HEIGHT = 14;

/** One line of a list: the entries that start at the same place along its axis, from `start` to `end` px. */
export interface EntryLine { first: number; last: number; start: number; end: number }
/** A page: lines `from` to `to` (exclusive), shown from `offset` px. */
export interface EntryPage { from: number; to: number; offset: number }

/**
 * The pages of a list whose lines lie between `start` and `end` (px along its axis from the list's edge, with the list
 * scrolled to its start) in a box `size` px long with `padStart`/`padEnd` px padding: one page when everything fits,
 * else as many whole lines as fit beside the "+N" button (`more` px), at least one line per page. A page is shown from
 * `offset` px on (its first line right after the padding).
 */
export function entryPages(lines: readonly EntryLine[], size: number, padStart: number, padEnd: number, more: number): EntryPage[] {
  if (!lines.length) return [];
  if (Math.max(...lines.map((l) => l.end)) <= size - padEnd + 1) return [{ from: 0, to: lines.length, offset: 0 }];
  const pages: EntryPage[] = [];
  for (let from = 0; from < lines.length;) {
    const offset = from === 0 ? 0 : Math.max(0, lines[from].start - padStart);
    const limit = offset + size - padEnd - more;
    let to = from + 1;
    while (to < lines.length && lines[to].end <= limit + 1) to++;
    pages.push({ from, to, offset });
    from = to;
  }
  return pages;
}

/** The entries of a list: its children, or the children of its only child (a list wrapped once). */
function entriesOf(list: HTMLElement, skip: Element | null): HTMLElement[] {
  const own = [...list.children].filter((e): e is HTMLElement => e instanceof HTMLElement && e !== skip && getComputedStyle(e).display !== "none");
  return own.length === 1 && own[0].children.length > 1 ? [...own[0].children].filter((e): e is HTMLElement => e instanceof HTMLElement && getComputedStyle(e).display !== "none") : own;
}

const pageOf = new WeakMap<HTMLElement, number>();
/** What a list with more than one page shows now: its "+N" (0 on its last page) and where it ends inside the card (for
 * its button). */
export interface ListFit { list: HTMLElement; more: number; pages: number; at: number; bottom: number; left: number; right: number }
/** Parts that fit their entries themselves (the audio devices' pages, the mixer's "+N"): left alone. */
const ownPaging = ".audio-devices-widget, .mixer-board.fit";
/** Lists that turn pages although the phone page clips them from the start (remote.css): the shortcut tiles. */
const pagedOnDevice = ".shortcut-grid";

/**
 * Fits every list in `body` (a widget's body on a device): a list that would scroll (overflow auto/scroll, kept as
 * data-device-list once seen) shows the whole lines of its page and nothing of the others. Returns every list that
 * needs pages, each for its own button. `step`: the list whose page goes one on.
 */
export function fitLists(body: HTMLElement, skip: Element | null, step?: HTMLElement): ListFit[] {
  const found: ListFit[] = [];
  for (const el of body.querySelectorAll<HTMLElement>("*")) {
    if (skip?.contains(el) || el.closest(ownPaging)) continue;
    if (el.dataset.deviceList === undefined) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) || el.matches(pagedOnDevice)) el.dataset.deviceList = "y";
      else if (/(auto|scroll)/.test(s.overflowX)) el.dataset.deviceList = "x";
      else continue;
    }
    const vertical = el.dataset.deviceList !== "x";
    const entries = entriesOf(el, skip);
    for (const entry of entries) { delete entry.dataset.deviceHidden; entry.inert = false; }
    el.scrollTop = 0; el.scrollLeft = 0; el.style.translate = "";
    if (!entries.length) continue;
    const own = el.getBoundingClientRect(), s = getComputedStyle(el);
    // The part of the list that can be seen: a list that grows with its entries is cut by a box around it instead.
    const box = { top: own.top, left: own.left, bottom: own.bottom, right: own.right };
    for (let p = el.parentElement; p && p !== body.parentElement; p = p.parentElement) {
      if (!/(hidden|clip|auto|scroll)/.test(getComputedStyle(p).overflowY + getComputedStyle(p).overflowX)) continue;
      const b = p.getBoundingClientRect();
      box.bottom = Math.min(box.bottom, b.bottom); box.right = Math.min(box.right, b.right);
    }
    // Everything below in screen pixels (a smaller level of the body draws the list smaller than its own CSS pixels).
    const origin = vertical ? box.top : box.left;
    const scale = el.offsetHeight ? own.height / el.offsetHeight || 1 : 1;
    const size = Math.min((vertical ? el.clientHeight : el.clientWidth) * scale, vertical ? box.bottom - box.top : box.right - box.left);
    const padStart = ((vertical ? parseFloat(s.paddingTop) : parseFloat(s.paddingLeft)) || 0) * scale;
    const padEnd = ((vertical ? parseFloat(s.paddingBottom) : parseFloat(s.paddingRight)) || 0) * scale;
    // Lines in the order they lie; parts of no size (text for screen readers) belong to none.
    const placed = entries.map((entry, i) => ({ i, r: entry.getBoundingClientRect() })).filter(({ r }) => r.width > 1 && r.height > 1)
      .map(({ i, r }) => ({ i, start: (vertical ? r.top : r.left) - origin, end: (vertical ? r.bottom : r.right) - origin }))
      .sort((a, b) => a.start - b.start || a.i - b.i);
    const lines: EntryLine[] = [];
    for (const { i, start, end } of placed) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line.start - start) < 2) { line.first = Math.min(line.first, i); line.last = Math.max(line.last, i); line.end = Math.max(line.end, end); }
      else lines.push({ first: i, last: i, start, end });
    }
    // The button's room in screen pixels too: its anchor undoes the body's level (remote.css), its 44 px target stays.
    const pages = entryPages(lines, size, padStart, padEnd, el.matches(".shortcut-grid") ? DOTS_ROOM : vertical ? MORE_ROOM.height : MORE_ROOM.width);
    if (pages.length < 2) continue;
    const at = ((pageOf.get(el) ?? 0) + (step === el ? 1 : 0)) % pages.length;
    pageOf.set(el, at);
    const page = pages[at];
    const from = lines[page.from].first, to = lines[page.to - 1].last;
    for (const { i } of placed) if (i < from || i > to) { entries[i].dataset.deviceHidden = ""; entries[i].inert = true; }
    // Scrolled to the page as far as the list scrolls; a list that grows with its entries (a box around it cuts it) is
    // moved up instead.
    const offset = page.offset / scale;
    const room = Math.max(0, vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth);
    if (vertical) el.scrollTop = Math.min(offset, room); else el.scrollLeft = Math.min(offset, room);
    if (offset > room + 1) el.style.translate = vertical ? `0 ${-(offset - room)}px` : `${-(offset - room)}px 0`;
    found.push({ list: el, more: placed.filter(({ i }) => i > to).length, pages: pages.length, at, bottom: box.bottom, left: box.left, right: box.right });
  }
  return found;
}

/** Whether text inside `root` is cut off: a line box outside `root`, or outside a box inside it that clips without an
 * ellipsis or a line clamp (both end a text on purpose, with the whole text as tooltip). Text hidden on purpose (no size,
 * invisible, a page of a list that is not shown) does not count. The same rule as the phone fit test
 * (showcase/phonefit.showcase.ts). */
export const textCut = (root: HTMLElement): boolean => cutTexts(root, true).length > 0;

/** The elements whose text is cut off inside `root` (see textCut); with `first`, only the first one. */
export function cutTexts(root: HTMLElement, first = false): HTMLElement[] {
  const found: HTMLElement[] = [];
  const rb = root.getBoundingClientRect();
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    // A page a list does not show now (inert, reachable with its "+N" button) is not cut off.
    if (!parent || !node.textContent?.trim() || parent.closest("svg") || parent.closest("[inert]")) continue;
    let clip = { left: rb.left, top: rb.top, right: rb.right, bottom: rb.bottom }, skip = false, half = false;
    let boxes: DOMRect[] | null = null;
    const range = root.ownerDocument.createRange();
    range.selectNodeContents(node);
    for (let p: HTMLElement | null = parent; p && p !== root; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === "none" || s.visibility === "hidden" || (s.clipPath && s.clipPath !== "none") || p.dataset.deviceHidden !== undefined || p.dataset.deviceCut !== undefined) { skip = true; break; }
      // An ellipsis or a line clamp ends the text inside its own box on purpose; that box must be seen whole. A box lower
      // than its line (a flex item squeezed below one line, the hardware card's temperature) shows half a line: cut.
      const clamp = s.getPropertyValue("-webkit-line-clamp");
      if (s.textOverflow === "ellipsis" || (clamp && clamp !== "none")) {
        const b = p.getBoundingClientRect();
        // (A line's box is the font's whole height; its last px or so below a tight line height hide nothing.)
        if (!boxes) half = [...range.getClientRects()].some((r) => r.width > 1 && r.height > 1 && r.top < b.bottom - 1 && r.bottom - b.bottom > Math.max(2, r.height / 5));
        boxes = [b]; clip = { left: rb.left, top: rb.top, right: rb.right, bottom: rb.bottom }; continue;
      }
      if (/(hidden|clip)/.test(s.overflowX + s.overflowY)) {
        const b = p.getBoundingClientRect();
        if (b.width <= 1 || b.height <= 1) { skip = true; break; }
        clip = { left: Math.max(clip.left, b.left), top: Math.max(clip.top, b.top), right: Math.min(clip.right, b.right), bottom: Math.min(clip.bottom, b.bottom) };
      }
    }
    if (skip) continue;
    const out = half || [...(boxes ?? range.getClientRects())].some((r) => r.width > 1 && r.height > 1
      && (r.left < clip.left - 1 || r.top < clip.top - 1 || r.right > clip.right + 1 || r.bottom > clip.bottom + 1));
    if (out) { found.push(parent); if (first) break; }
  }
  return found;
}

/** Whether a button, link, field or slider inside `root` is cut off by `root` or a box that clips it (a round button has
 * no text the text check could find). Parts hidden on purpose (a page of a list not shown, invisible) do not count. The
 * same rule as the phone fit test's "control cut". */
export function controlCut(root: HTMLElement): boolean {
  const rb = root.getBoundingClientRect();
  for (const el of root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [role='button'], [role='slider']")) {
    if (el.closest("[inert], [data-device-hidden], [data-device-cut]")) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue;
    const clip = { left: rb.left, top: rb.top, right: rb.right, bottom: rb.bottom };
    let hidden = false;
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === "none" || s.visibility === "hidden" || (s.clipPath && s.clipPath !== "none")) { hidden = true; break; }
      if (!/(hidden|clip)/.test(s.overflowX + s.overflowY)) continue;
      const b = p.getBoundingClientRect();
      clip.left = Math.max(clip.left, b.left); clip.top = Math.max(clip.top, b.top); clip.right = Math.min(clip.right, b.right); clip.bottom = Math.min(clip.bottom, b.bottom);
    }
    if (!hidden && (r.left < clip.left - 1 || r.top < clip.top - 1 || r.right > clip.right + 1 || r.bottom > clip.bottom + 1)) return true;
  }
  return false;
}

/** The last level of all: a text still cut off at the smallest level is hidden for the eye only (remote.css:
 * [data-device-cut], screen readers still read it) instead of showing half of it; the nearest part with a name, or else
 * the part around it, gets the whole text as its tooltip. The value says which way it ran out ("x": across, "y": down),
 * for the phone fit test. Cleared again at the start of every fitting. */
export function hideCutEntries(root: HTMLElement) {
  for (const text of cutTexts(root)) {
    text.dataset.deviceCut = text.scrollWidth > text.clientWidth + 1 ? "x" : "y";
    const words = text.textContent?.trim() ?? "";
    const named = text.parentElement?.closest<HTMLElement>("[title],[aria-label]");
    const holder = named && root.contains(named) ? named : text.parentElement;
    if (!holder || !words || [holder.title, holder.getAttribute("aria-label") ?? ""].some((name) => name.includes(words))) continue;
    holder.dataset.deviceTitle = holder.title;
    holder.title = holder.title ? `${holder.title} · ${words}` : words;
  }
}
export function clearCutEntries(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>("[data-device-cut]").forEach((el) => { delete el.dataset.deviceCut; });
  root.querySelectorAll<HTMLElement>("[data-device-title]").forEach((el) => {
    if (el.dataset.deviceTitle) el.title = el.dataset.deviceTitle; else el.removeAttribute("title");
    delete el.dataset.deviceTitle;
  });
}

/** A text the widget ends after a few lines (-webkit-line-clamp) keeps its whole wording as its tooltip, as the media
 * title does: set where the widget has none and the text is really shortened. */
export function titleClamped(root: HTMLElement) {
  for (const el of root.querySelectorAll<HTMLElement>("*")) {
    const clamp = getComputedStyle(el).getPropertyValue("-webkit-line-clamp");
    if (!clamp || clamp === "none" || el.scrollHeight <= el.clientHeight + 1) continue;
    const text = el.textContent?.trim() ?? "";
    // The nearest part that names it (a tooltip or an accessible name) already says all of it.
    const near = el.closest("[title],[aria-label]");
    if (!text || (near && ((near.getAttribute("title") ?? "").includes(text) || (near.getAttribute("aria-label") ?? "").includes(text)))) continue;
    el.title = text;
  }
}

/** Levels of a live widget's body on a device when its own small variants (its container queries) are not enough: the
 * whole body a little smaller, step by step (remote.css: zoom), so nothing is cut off. A phone fit search for the smallest
 * sizes (the page's root carries data-fit-strict) leaves them out: those sizes must fit at the widget's own size. */
export const bodyLevels = ["full", "z90", "z80", "z70"] as const;

/**
 * Keeps `ref`'s level fitting: chosen before the first paint and again when the element or one of its children changes
 * size. `content` is what the element shows (a new text measures again). Choosing ends in the same level for the same
 * sizes, so the observer settles after one round.
 */
export function useFitLevel(ref: RefObject<HTMLElement | null>, levels: readonly string[], content: unknown) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => { fitLevel(el, levels); };
    fit();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => observer.disconnect();
  }, [ref, levels, content]);
}
