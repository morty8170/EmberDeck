import { useCallback, useEffect, useRef, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { panelRaster } from "../dialogs/raster";
import { t } from "../i18n";
import { changePage, panelTarget, type LayoutTarget } from "../layoutTarget";
import { uid } from "../profile";
import { addBreadcrumb } from "../report/breadcrumbs";
import type { Mode, Profile, Widget } from "../types";

/** The pages of the view shown: which one is on screen, the direction of the last change (the new page slides in from
 * that side), the layout change of the grid, and adding and removing pages in the layout editor (at most 12, at least
 * one). A change of view starts on its first page. Pages are read and written through a layout target
 * (layoutTarget.ts); without one, the panel's pages of `mode`. */
export function usePages(profile: Profile, mode: Mode, given?: LayoutTarget) {
  const { update } = useDeckActions();
  const target = given ?? panelTarget(profile, update, panelRaster(profile.settings), profile.settings.gap, mode);
  const targetRef = useRef(target);
  targetRef.current = target;
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSwipe, setPageSwipe] = useState<"next" | "prev" | undefined>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const pages = target.pages;
  const safePageIndex = Math.min(pageIndex, pages.length - 1);
  const page = pages[safePageIndex];
  useEffect(() => {
    setPageIndex(0); setPageSwipe(undefined);
  }, [mode]);
  // "Problem melden" remembers the page shown by its number, never by the name the person gave it.
  const several = pages.length > 1;
  useEffect(() => { if (several) addBreadcrumb("nav", "page", safePageIndex + 1); }, [several, safePageIndex]);
  // A stable handler for the memoised grid (a new function on every render would render it again); it writes through
  // the target of the latest render.
  const pageId = page.id;
  const onLayout = useCallback((widgets: Widget[]) => targetRef.current.write(changePage(pageId, (pg) => ({ ...pg, widgets }))), [pageId]);
  const goToPage = (index: number) => {
    const next = Math.max(0, Math.min(pages.length - 1, index));
    if (next === safePageIndex) return;
    setPageSwipe(next > safePageIndex ? "next" : "prev");
    setPageIndex(next);
  };
  const addPage = () => {
    if (pages.length >= 12) return;
    // A new page has the raster of the others (fine pages: gridUnit.ts).
    target.write((all) => [...all, { id: uid(), name: t("Seite {v}", { v: all.length + 1 }), widgets: [], ...(all.some((p) => p.fine) ? { fine: true as const } : {}) }]);
    setPageSwipe("next"); setPageIndex(pages.length);
  };
  const removePage = () => {
    if (pages.length < 2) return;
    const index = safePageIndex;
    target.write((all) => all.filter((_, i) => i !== index));
    setConfirmRemove(false); setPageSwipe("prev"); setPageIndex(Math.max(0, index - 1));
  };
  /** "Löschen" in the layout editor: a page with widgets needs a second tap within 3.5 s. */
  const askRemovePage = () => {
    if (page.widgets.length && !confirmRemove) { setConfirmRemove(true); window.setTimeout(() => setConfirmRemove(false), 3500); return; }
    removePage();
  };
  return { pages, page, pageIndex: safePageIndex, pageSwipe, onLayout, goToPage, addPage, removePage, askRemovePage, confirmRemove };
}
