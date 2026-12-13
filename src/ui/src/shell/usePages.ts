import { useCallback, useEffect, useState } from "react";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { uid } from "../profile";
import { addBreadcrumb } from "../report/breadcrumbs";
import type { Mode, Profile, Widget } from "../types";

/** The pages of the view shown: which one is on screen, the direction of the last change (the new page slides in from
 * that side), the layout change of the grid, and adding and removing pages in the layout editor (at most 12, at least
 * one). A change of view starts on its first page. */
export function usePages(profile: Profile, mode: Mode) {
  const { update } = useDeckActions();
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSwipe, setPageSwipe] = useState<"next" | "prev" | undefined>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const pages = profile.layouts[mode];
  const safePageIndex = Math.min(pageIndex, pages.length - 1);
  const page = pages[safePageIndex];
  useEffect(() => {
    setPageIndex(0); setPageSwipe(undefined);
  }, [mode]);
  // "Problem melden" remembers the page shown by its number, never by the name the person gave it.
  const several = pages.length > 1;
  useEffect(() => { if (several) addBreadcrumb("nav", "page", safePageIndex + 1); }, [several, safePageIndex]);
  // A stable handler for the memoised grid (a new function on every render would render it again).
  const pageId = page.id;
  const onLayout = useCallback((widgets: Widget[]) => update((p) => { p.layouts[mode].find((x) => x.id === pageId)!.widgets = widgets; }), [update, mode, pageId]);
  const goToPage = (index: number) => {
    const next = Math.max(0, Math.min(pages.length - 1, index));
    if (next === safePageIndex) return;
    setPageSwipe(next > safePageIndex ? "next" : "prev");
    setPageIndex(next);
  };
  const addPage = () => {
    if (pages.length >= 12) return;
    update((p) => { p.layouts[mode].push({ id: uid(), name: t("Seite {v}", { v: p.layouts[mode].length + 1 }), widgets: [] }); });
    setPageSwipe("next"); setPageIndex(pages.length);
  };
  const removePage = () => {
    if (pages.length < 2) return;
    const index = safePageIndex;
    update((p) => { p.layouts[mode].splice(index, 1); });
    setConfirmRemove(false); setPageSwipe("prev"); setPageIndex(Math.max(0, index - 1));
  };
  /** "Löschen" in the layout editor: a page with widgets needs a second tap within 3.5 s. */
  const askRemovePage = () => {
    if (page.widgets.length && !confirmRemove) { setConfirmRemove(true); window.setTimeout(() => setConfirmRemove(false), 3500); return; }
    removePage();
  };
  return { pages, page, pageIndex: safePageIndex, pageSwipe, onLayout, goToPage, addPage, removePage, askRemovePage, confirmRemove };
}
