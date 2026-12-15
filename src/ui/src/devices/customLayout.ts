// Own layouts of phones and tablets (decision A5, task 19b), without React: what "Anpassen" copies, which widgets of the
// PC are offered as "Neu vom PC", adding such a widget as a copy, and the strict check of what the preview frame sends
// while a layout is edited there. Everything works on copies with new ids: page and widget ids are unique across the
// whole profile, and the panel's pages (layouts.standard and every other view) are never changed from here.
import { notCoarse, addToPage, rasterUnit, type Raster } from "../layoutEdit";
import { minSize, overlaps, uid, validateProfile } from "../profile";
import { validPlacement } from "../portrait";
import { coarseUnit, fineUnit, unitOf, type Columns, type GridUnit } from "../gridUnit";
import { maxDeviceLayoutPages, resolveDeviceLayout } from "../deviceLayouts";
import { t } from "../i18n";
import type { DeviceLayout, Page, Profile, Widget } from "../types";

/** Ids of every widget on the panel's Start pages (what an automatic layout follows). */
export const standardWidgetIds = (profile: Profile): string[] => profile.layouts.standard.flatMap((page) => page.widgets.map((w) => w.id));

/** A deep copy of pages with new page and widget ids (places, sizes and settings stay). */
export function copyPages(pages: readonly Page[]): Page[] {
  return structuredClone(pages as Page[]).map((page) => ({ ...page, id: uid(), widgets: page.widgets.map((w) => ({ ...w, id: uid() })) }));
}

/** "Anpassen": what the layout shows now (an automatic one: the Start pages without its hidden widgets), copied. The ids
 * of an automatic layout's pages are the Start pages' own and must not be taken over. */
export const customizedPages = (profile: Profile, layout: DeviceLayout): Page[] => copyPages(resolveDeviceLayout(profile, layout));

/** The raster columns a device shows a layout in: its own, else the PC's setting (App.tsx does the same). */
export const layoutColumns = (layout: Pick<DeviceLayout, "columns">, settingsColumns: Columns): Columns => layout.columns ?? settingsColumns;

/** The unit of the panel's Start pages (all of them share it, see profile.ts). */
export const panelUnit = (profile: Profile): GridUnit => profile.settings.columns === 24 ? fineUnit : coarseUnit;

/** Makes a layout custom with these pages; `seen`: the PC widgets not to offer as new. Its raster is written into it now
 * (its own columns or, without, the PC's `settingsColumns`), so a later change of the PC's raster never leaves its own
 * pages in a raster they were not made for; pages with half cells get the 12-column raster when that would be the coarse
 * one, as the setup does for templates. Fine pages (copied from a panel in the fine raster) keep the fine raster. */
export function makeCustom(layout: DeviceLayout, pages: Page[], seen: string[], settingsColumns: Columns) {
  layout.mode = "custom";
  layout.pages = structuredClone(pages);
  layout.seenPanelWidgets = [...seen];
  const columns = layoutColumns(layout, settingsColumns);
  layout.columns = pages.some((page) => page.fine) ? 24 : columns === 24 ? 12 : columns === 6 && notCoarse(pages).length ? 12 : columns;
}

/** A widget's size moved from one unit to another: doubled for a fine page, halved (at least its smallest size) for a
 * coarse one. Its portrait place is dropped by the caller. */
export function sizeIn(widget: Widget, from: GridUnit, to: GridUnit): Pick<Widget, "w" | "h"> {
  if (from.fine === to.fine) return { w: widget.w, h: widget.h };
  if (to.fine) return { w: widget.w * 2, h: widget.h * 2 };
  const min = minSize(widget.kind, to);
  return { w: Math.min(to.cols, Math.max(min.w, Math.round(widget.w / 2))), h: Math.min(to.rows, Math.max(min.h, Math.round(widget.h / 2))) };
}

/** Before the PC's raster changes: an own layout without a raster of its own (made before it was kept with it) keeps the
 * one it was shown in until now, so its pages are never judged by the new one. */
export function keepOwnRasters(profile: Profile) {
  for (const layout of profile.deviceLayouts ?? []) if (layout.mode === "custom" && layout.columns === undefined) layout.columns = profile.settings.columns;
}

/** The PC widgets offered once to an own layout ("Neu vom PC"): Start widgets it has not seen yet. An automatic layout
 * shows them by itself; an own layout without a list (made before this was tracked) offers nothing. */
export function newPanelWidgets(profile: Profile, layout: DeviceLayout | null): Widget[] {
  if (layout?.mode !== "custom" || !layout.seenPanelWidgets) return [];
  const seen = new Set(layout.seenPanelWidgets);
  return profile.layouts.standard.flatMap((page) => page.widgets.filter((w) => !seen.has(w.id)));
}

/** The seen list with `ids` added, keeping only widgets the Start pages still have (so it never outgrows the profile's
 * limit of 1000 entries). */
export function withSeen(profile: Profile, seen: readonly string[] | undefined, ids: readonly string[]): string[] {
  const there = new Set(standardWidgetIds(profile));
  return [...new Set([...(seen ?? []), ...ids])].filter((id) => there.has(id));
}

/** A widget of the PC added to an own layout as a copy with a new id: on the page `prefer` when it fits there, else on
 * the first page with room, else on a new page; null when twelve pages are full. `from` is the unit of the PC's page;
 * the copy gets the size it has on screen there, in the layout's unit. */
export function addPanelWidget(pages: readonly Page[], widget: Widget, raster: Raster, prefer: number, from: GridUnit = coarseUnit): { pages: Page[]; page: number } | null {
  const to = rasterUnit(raster);
  const copy: Widget = { ...structuredClone(widget), id: uid(), ...sizeIn(widget, from, to) };
  delete copy.portrait;
  const order = [prefer, ...pages.map((_, i) => i).filter((i) => i !== prefer)].filter((i) => i >= 0 && i < pages.length);
  for (const at of order) {
    const widgets = addToPage(pages[at].widgets, copy, raster);
    if (widgets) return { pages: pages.map((page, i) => i === at ? { ...page, widgets } : page), page: at };
  }
  if (pages.length >= maxDeviceLayoutPages) return null;
  const alone = addToPage([], copy, raster);
  if (!alone) return null;
  return { pages: [...pages, { id: uid(), name: t("Seite {v}", { v: pages.length + 1 }), widgets: alone, ...(to.fine ? { fine: true as const } : {}) }], page: pages.length };
}

type Geometry = Pick<Widget, "x" | "y" | "w" | "h" | "portrait">;
const sameConfig = (a: Widget, b: unknown) => JSON.stringify(a.config) === JSON.stringify((b as Widget).config);

/**
 * What the phone page in the preview frame sends while the layout is edited there: the whole layout after a move or a
 * resize. Taken only for the own layout named, with the same pages and the same widgets (kind and settings unchanged),
 * places inside the raster (landscape 12 × 6, the coarse raster on even columns only, portrait places inside 6 × 12) and
 * no overlap, checked like any profile change (validateProfile, strict). The result is the layout's pages with the new
 * places; null refuses the message and nothing changes.
 */
export function checkFrameLayout(profile: Profile, layoutId: string, pages: unknown): Page[] | null {
  const layout = profile.deviceLayouts?.find((l) => l.id === layoutId);
  const own = layout?.mode === "custom" ? layout.pages : undefined;
  if (!layout || !own || !Array.isArray(pages) || pages.length !== own.length) return null;
  // The raster the device really shows: the layout's own columns, else the PC's.
  const coarse = layoutColumns(layout, profile.settings.columns) === 6;
  const next: Page[] = [];
  for (let i = 0; i < own.length; i++) {
    const given = pages[i] as Page | null;
    const page = own[i];
    if (!given || typeof given !== "object" || given.id !== page.id || given.name !== page.name || !Array.isArray(given.widgets)
      || given.widgets.length !== page.widgets.length) return null;
    const placed = new Map<string, Geometry>();
    for (const w of given.widgets as unknown[]) {
      const item = w as Widget | null;
      if (!item || typeof item !== "object" || typeof item.id !== "string" || placed.has(item.id)) return null;
      placed.set(item.id, item);
    }
    const widgets: Widget[] = [];
    for (const widget of page.widgets) {
      const item = placed.get(widget.id) as (Widget & Geometry) | undefined;
      if (!item || item.kind !== widget.kind || !sameConfig(widget, item)) return null;
      if (![item.x, item.y, item.w, item.h].every((n) => typeof n === "number" && Number.isInteger(n))) return null;
      // The coarse raster's rule for what was moved or resized only: a card on a half cell from before (an own layout from
      // before its raster was kept with it) stays editable around it.
      if (coarse && (item.x !== widget.x || item.w !== widget.w) && (item.x % 2 !== 0 || item.w % 2 !== 0)) return null;
      const moved: Widget = { ...widget, x: item.x, y: item.y, w: item.w, h: item.h };
      if (item.portrait === undefined) delete moved.portrait;
      else if (validPlacement(item.portrait, widget, unitOf(page))) moved.portrait = { x: item.portrait.x, y: item.portrait.y, w: item.portrait.w, h: item.portrait.h };
      else return null;
      widgets.push(moved);
    }
    // Portrait places are only a hint for the profile check (a broken one is dropped there); here two may not overlap.
    const places = widgets.flatMap((w) => w.portrait ? [w.portrait] : []);
    if (places.some((a, j) => places.slice(j + 1).some((b) => overlaps(a, b)))) return null;
    next.push({ ...page, widgets });
  }
  const candidate = structuredClone(profile);
  candidate.deviceLayouts!.find((l) => l.id === layoutId)!.pages = next;
  try { validateProfile(candidate); } catch { return null; }
  return next;
}
