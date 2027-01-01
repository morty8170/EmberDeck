// The phone page's rule (A3, decision E8): a widget's content never scrolls inside its card and is never cut off. A part
// that can show less steps down through its levels – the most complete first – until its content fits its own box, and
// is measured again whenever the box or its content changes size (another card size, another text size, a longer name).
// The level is the element's data-fit value; the stylesheet hides what a level leaves out. When no level fits, the last
// one stays: the smallest size of a kind on a device (deviceLayouts.ts phoneMinSize) leaves room for it.
import { useLayoutEffect, type RefObject } from "react";

// Lists that scroll on the panel (news, prices, a checklist …) show whole entries on a device, page
// by page (fitLists): the list is clipped instead of scrolling (remote.css: [data-device-list]), it is moved to the page's
// first line, entries outside the page are hidden and inert, and "+N weitere" turns the page (RemoteWidgets.tsx).

/** Whether an element's content fits its box (1 px of rounding allowed). */
export const contentFits = (el: HTMLElement) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
/** Whether the page has not placed the card around `el` yet. Its content is drawn before the grid gives the card its size, and
 * without one nothing fits: every look was tried at every level of the body, for nothing (the agents' card: more than 400
 * drawings, seconds in Safari). The size it begins with reaches the observers of its parts before anything is painted. */
export const unplaced = (el: Element) => { const card = el.closest(".grid-stack-item-content"); return !!card && !card.clientWidth && !card.clientHeight; };
/** Whether an element's content is wider than its box. */
export const tooWide = (el: Element | null) => !!el && el.scrollWidth > el.clientWidth + 1;
/** Whether `el` is too narrow for its children: one is wider than its own box or reaches into the element's padding. */
export function tooNarrow(el: HTMLElement): boolean {
  const end = el.getBoundingClientRect().right - (parseFloat(getComputedStyle(el).paddingRight) || 0) + .5;
  return [...el.children].some((part) => tooWide(part) || part.getBoundingClientRect().right > end);
}
/** How large an element's letters are (a card of fitContent has them as its own font size). */
export const lettersOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).fontSize) || 0;

/** Sets the first level whose content fits on `el` (else the last one) and returns it. */
export function fitLevel(el: HTMLElement, levels: readonly string[]): string {
  for (const level of levels) {
    el.dataset.fit = level;
    if (contentFits(el)) return level;
  }
  return levels[levels.length - 1];
}

/** How large a card draws its letters, numbers and gaps (--size in its stylesheet, where each of them has a floor of its
 * own): as large as the card allows, then smaller step by step; 0 is every floor. */
const contentSizes = [1, .95, .9, .85, .8, .75, .7, .65, .6, .55, .5, .45, .4, .3, .2, .1, 0] as const;
/** How much larger its letters have to be for a look to take the place of a calmer one that shows the same. */
const LARGER = 1.25;

/** First what a card shows, then how large. `looks` come in groups that show the same, the most complete first, and in each
 * the calmest first: the one for the card's shape, its lines whole. The card shows the first group with a look that fits at
 * the smallest size, and of it the first such look, as large as it fits; a later one only where its letters then are a
 * quarter larger. So a larger card never shows less than a smaller one, and its letters are as large as its content leaves
 * room for. `draw` puts a look at a size on the card and returns its letters' size; `holds` says whether what was just drawn
 * fits, of each look the smallest size first. */
export function fitContent<Look>(looks: readonly (readonly Look[])[], draw: (look: Look, size: number) => number, holds: (look: Look, size: number) => boolean) {
  let best: { look: Look; size: number; letters: number } | undefined, stands = false;
  const put = (look: Look, size: number) => { stands = false; return draw(look, size); };
  for (const same of looks) {
    for (const look of same) {
      const small = (letters: number) => !!best && letters <= LARGER * best.letters;
      if (best && small(put(look, 1))) continue;
      put(look, 0);
      if (!holds(look, 0)) continue;
      for (const size of contentSizes) {
        const letters = put(look, size);
        if (small(letters)) break;
        if (holds(look, size)) { best = { look, size, letters }; stands = true; break; }
      }
    }
    if (best) break;
  }
  if (stands) return;
  const last = looks[looks.length - 1], { look, size } = best ?? { look: last[last.length - 1], size: 0 };
  for (const at of [0, size]) { draw(look, at); holds(look, at); }
}

/** Height (and width) of the room a paged list keeps free at its end for the "+N weitere" button (remote.css .remote-more):
 * its 44 px touch target with a 2 px gap, in screen pixels on every level of the body (the button's anchor undoes its
 * zoom, review K-2). */
export const MORE_ROOM = { height: 46, width: 96 } as const;
/** How high the button is drawn (remote.css .remote-more): at the room's lower end, its 44 px touch target reaching up
 * into the room only, never over the list's last row (review M-3). */
export const MORE_HEIGHT = 30;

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
      if (/(auto|scroll)/.test(s.overflowY)) el.dataset.deviceList = "y";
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
    const pages = entryPages(lines, size, padStart, padEnd, vertical ? MORE_ROOM.height : MORE_ROOM.width);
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
    // A page a list does not show now (inert, reachable with its "+N" button) is not cut off, nor is what lies over all cards
    // (a popover, such as the number above the finger: widgets/fader/Bubble.tsx).
    if (!parent || !node.textContent?.trim() || parent.closest("svg, [inert], [popover]")) continue;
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
        // (A line's box is the font's whole height; its last px or so below a tight line height hide nothing, and the first
        // ones of a further line, which the clamp leaves out, show nothing.)
        if (!boxes) half = [...range.getClientRects()].some((r) => r.width > 1 && r.height > 1
          && r.top < b.bottom - (r.top > b.top + r.height / 2 ? Math.max(1, r.height / 5) : 1) && r.bottom - b.bottom > Math.max(2, r.height / 5));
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

/** The parts that pick a level of their own (useFitLevel). */
const parts = new Map<HTMLElement, () => void>();
/** Lets the parts inside `body` pick again, for the body's level of this moment: on a smaller body a part finds room for
 * more, and with that the body would never fit at its own size again. */
export function fitParts(body: HTMLElement) {
  for (const [el, fit] of parts) if (body.contains(el)) fit();
}
/** Whether `node` is such a part: the size it finds for itself is no change of the widget. */
export const fitsItself = (node: Node) => parts.has(node as HTMLElement);

/** Runs `fit` again when one of `parts` changes its size, and when a text inside `el` changes: on a line that never breaks
 * a longer one changes no size, it would run out of the card (a forecast that time alone makes longer). Returns how to stop. */
export function watchFit(fit: () => void, el: Element, parts: Iterable<Element | null>): () => void {
  const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null, texts = typeof MutationObserver === "function" ? new MutationObserver(fit) : null;
  for (const part of parts) if (part) sizes?.observe(part);
  texts?.observe(el, { subtree: true, childList: true, characterData: true });
  return () => { sizes?.disconnect(); texts?.disconnect(); };
}

/**
 * Keeps `ref`'s level fitting: chosen before the first paint and again when the element or one of its children changes
 * size or a text in it changes. `content` is what the element shows (a new one measures again before it is painted). Choosing ends in the same level for the same
 * sizes, so the observer settles after one round. `levels` as a function: the looks for the element's shape, first the
 * content, then the largest size (fitContent, the element's font size is its letters'); there each child also fits its own
 * width and lies inside the element's padding, so none runs into the one beside it and none that stands in the middle
 * reaches out at the top. The element's own box must not depend on that size (its padding may), or the looks for its shape
 * would change with it. `also`: what else has to hold there (it may first arrange the content by an attribute of the element).
 */
export function useFitLevel(ref: RefObject<HTMLElement | null>, levels: readonly string[] | ((el: HTMLElement) => readonly (readonly string[])[]), content: unknown, also?: (el: HTMLElement) => boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      if (unplaced(el)) return;
      if (typeof levels !== "function") fitLevel(el, levels);
      else fitContent(levels(el), (look, size) => {
        el.dataset.fit = look;
        el.style.setProperty("--size", `${size}`);
        return lettersOf(el);
      }, () => {
        if ((also && !also(el)) || !contentFits(el) || tooNarrow(el)) return false;
        const box = el.getBoundingClientRect(), style = getComputedStyle(el), top = box.top + (parseFloat(style.paddingTop) || 0), bottom = box.bottom - (parseFloat(style.paddingBottom) || 0);
        return [...el.children].every((part) => {
          const own = part.getBoundingClientRect();
          return !own.height || (own.top >= top - .5 && own.bottom <= bottom + .5);
        });
      });
    };
    fit();
    parts.set(el, fit);
    const stop = watchFit(fit, el, [el, ...el.children]);
    return () => { parts.delete(el); stop(); };
  }, [ref, levels, content, also]);
}
