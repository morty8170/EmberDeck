// The pages the studio shows, kept as the same objects while they stay the same. A device that follows the PC is shown as
// the copy its first change would give it: with ids of its own from the start, so nothing on the stage starts over when
// the copy is written. Holds only what it can work out again.
import { newPage } from "../layout/model";
import { newId } from "../../ids";
import type { Page } from "../../types";

export interface PageMemory {
  /** The pages as given; a page that did not change is the object it was before. */
  same(key: string, pages: readonly Page[]): readonly Page[];
  /** A copy of the PC's pages for the layout `key`: the same copy every time, both sides arranging themselves. */
  copy(key: string, pages: readonly Page[]): readonly Page[];
  /** The PC's id behind an id of the copy for `key`. */
  origin(key: string, id: string): string;
  /** The copy of `from` was written into the layout `to`: another copy for `from` gets ids of its own. */
  written(from: string, to: string): void;
}

export function createPageMemory(): PageMemory {
  const last = new Map<string, readonly Page[]>(), ids = new Map<string, Map<string, string>>();
  const same = (key: string, pages: readonly Page[]) => {
    const before = last.get(key), known = new Map(before?.map((page) => [page.id, page]));
    const next = pages.map((page) => { const old = known.get(page.id); return old && (old === page || JSON.stringify(old) === JSON.stringify(page)) ? old : page; });
    const result = before && before.length === next.length && next.every((page, i) => page === before[i]) ? before : next;
    last.set(key, result);
    return result;
  };
  const idIn = (key: string, id: string) => {
    let own = ids.get(key);
    if (!own) ids.set(key, own = new Map());
    let copy = own.get(id);
    if (!copy) own.set(id, copy = newId());
    return copy;
  };
  return {
    same: (key, pages) => same(key, pages.length ? pages : [{ ...newPage(0, false), id: idIn(key, "") }]),
    copy: (key, pages) => same(`copy:${key}`, (pages.length ? pages : [{ ...newPage(0, false), id: "" }]).map((page) => ({
      ...structuredClone(page), id: idIn(key, page.id), follow: "both", widgets: page.widgets.map((w) => ({ ...structuredClone(w), id: idIn(key, w.id) })) }))),
    origin: (key, id) => [...ids.get(key) ?? []].find(([, copy]) => copy === id)?.[0] ?? id,
    written(from, to) {
      const own = ids.get(from);
      if (!own || from === to) return;
      ids.delete(from);
      ids.set(to, own);
    },
  };
}
