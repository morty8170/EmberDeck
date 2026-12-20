// The audio devices on a card (extraWidgets.tsx AudioDevicesWidget, panel and device alike): a card shows only whole
// entries, never a cut-off rest of one. Compact rows come first (one line each); what still does not fit goes on further
// pages of the same card, reached with "+N weitere" (and back with "Zum Anfang"); the page with the active device comes
// first. The card never scrolls.
import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

/** One row of the list as laid out: an entry (a device) or a heading ("Mikrofon"); top relative to the list. */
export interface AudioRow { top: number; height: number; heading: boolean; active?: boolean }
/** Rows start (inclusive) to end (exclusive) of one page, where it starts in the list and how tall it is. */
export interface AudioPage { start: number; end: number; top: number; height: number }

/** Height of the "+N weitere" button and the gap above it (styles/new-widgets.css .audio-devices-more, the card's gap). */
export const MORE_HEIGHT = 32;
export const MORE_GAP = 8;

/**
 * The pages of the rows in a card `available` pixels tall. All rows on one page when they fit; otherwise each page keeps
 * room for the button and takes the rows that fit whole (at least one), and a heading never ends a page (it goes with
 * its first entry to the next one).
 */
export function audioPages(rows: readonly AudioRow[], available: number): AudioPage[] {
  if (!rows.length) return [];
  const bottom = (i: number) => rows[i].top + rows[i].height;
  const page = (start: number, end: number): AudioPage => ({ start, end, top: rows[start].top, height: bottom(end - 1) - rows[start].top });
  if (bottom(rows.length - 1) - rows[0].top <= available) return [page(0, rows.length)];
  const room = available - MORE_HEIGHT - MORE_GAP;
  const pages: AudioPage[] = [];
  for (let start = 0; start < rows.length;) {
    let end = start + 1;
    while (end < rows.length && bottom(end) - rows[start].top <= room) end++;
    if (end - start > 1 && end < rows.length && rows[end - 1].heading) end--;
    pages.push(page(start, end));
    start = end;
  }
  return pages;
}

/** Entries (not headings) after a page: what "+N weitere" counts. */
export const entriesAfter = (rows: readonly AudioRow[], page: AudioPage) => rows.slice(page.end).filter((row) => !row.heading).length;

/** The page that holds the active entry, else the first. */
export function activePage(rows: readonly AudioRow[], pages: readonly AudioPage[]): number {
  const index = rows.findIndex((row) => row.active);
  const found = pages.findIndex((p) => index >= p.start && index < p.end);
  return found < 0 ? 0 : found;
}

/** The row elements of a list: its headings, notes and device buttons, in order. */
const rowElements = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>(":scope > h4, :scope > p, :scope > .audio-devices > button")];

/** The rows of a list element, measured where they lie inside it. */
export function measureRows(list: HTMLElement): AudioRow[] {
  return rowElements(list).map((el) => {
    let top = 0;
    for (let node: HTMLElement | null = el; node && node !== list; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
    return { top, height: el.offsetHeight, heading: el.tagName === "H4", active: el.getAttribute("aria-checked") === "true" };
  });
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Pages for the list inside `root` (enabled on a device only). Measured again when the card's size or the list changes
 * (devices added, the active one switched, names wrapping); a new layout shows the page with the active device. The list
 * shows the page's rows; the others are scrolled away and inert (no focus, not read out). `next` steps through the pages.
 */
export function useAudioPages(root: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>, enabled: boolean) {
  const [state, setState] = useState<{ rows: AudioRow[]; pages: AudioPage[]; index: number }>({ rows: [], pages: [], index: 0 });
  const measure = useCallback(() => {
    const box = root.current, inner = list.current;
    if (!enabled || !box || !inner) return;
    // Compact rows first when the normal ones need pages (data-compact: styles/new-widgets.css); set and measured again
    // at once, so nothing is painted in between. Compact rows that still do not fit keep the pages.
    box.removeAttribute("data-compact");
    let rows = measureRows(inner);
    let pages = audioPages(rows, box.clientHeight);
    if (pages.length > 1) {
      box.setAttribute("data-compact", "");
      rows = measureRows(inner);
      pages = audioPages(rows, box.clientHeight);
    }
    setState((previous) => same(previous.rows, rows) && same(previous.pages, pages) ? previous : { rows, pages, index: activePage(rows, pages) });
  }, [root, list, enabled]);
  useLayoutEffect(() => {
    if (!enabled) return;
    measure();
    const box = root.current, inner = list.current;
    if (!box || !inner) return;
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    resize?.observe(box);
    const mutation = typeof MutationObserver === "function" ? new MutationObserver(measure) : null;
    mutation?.observe(inner, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-checked"] });
    // The card's own attribute (set by measure) is outside `inner`: no loop.
    return () => { resize?.disconnect(); mutation?.disconnect(); };
  }, [enabled, measure, root, list]);
  const paged = enabled && state.pages.length > 1;
  const page = paged ? state.pages[state.index] ?? state.pages[0] : null;
  useLayoutEffect(() => {
    const inner = list.current;
    if (!enabled || !inner) return;
    inner.scrollTop = page ? page.top : 0;
    rowElements(inner).forEach((el, i) => { el.inert = !!page && (i < page.start || i >= page.end); });
  }, [enabled, list, page]);
  const next = useCallback(() => setState((s) => ({ ...s, index: s.pages.length ? (s.index + 1) % s.pages.length : 0 })), []);
  return { paged, page, more: page ? entriesAfter(state.rows, page) : 0, next };
}
