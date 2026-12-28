// Own layouts of phones and tablets (decision A5, task 19b), without React: the pages an own layout starts with, and which
// widgets of the PC are offered as "Neu vom PC". How cards find their places there: layout/. Everything works on copies
// with new ids: page and widget ids are unique across the whole profile, and the panel's pages (layouts.standard and every
// other view) are never changed from here.
import { notCoarse } from "../layoutEdit";
import { uid } from "../profile";
import type { Columns } from "../gridUnit";
import { fitDevicePages, resolveDeviceLayout } from "../deviceLayouts";
import { neverOnDevices } from "../remote/remoteSupport";
import type { DeviceLayout, Page, Profile, Widget } from "../types";

/** Ids of every widget on the panel's Start pages (what an automatic layout follows). */
export const standardWidgetIds = (profile: Profile): string[] => profile.layouts.standard.flatMap((page) => page.widgets.map((w) => w.id));

/** A deep copy of pages with new page and widget ids (places, sizes and settings stay). */
export function copyPages(pages: readonly Page[]): Page[] {
  return structuredClone(pages as Page[]).map((page) => ({ ...page, id: uid(), widgets: page.widgets.map((w) => ({ ...w, id: uid() })) }));
}

/** The first own arrangement of a device: what the layout shows now (an automatic one: the Start pages without its hidden widgets), copied. The ids
 * of an automatic layout's pages are the Start pages' own and must not be taken over. */
export const customizedPages = (profile: Profile, layout: DeviceLayout): Page[] => copyPages(resolveDeviceLayout(profile, layout));

/** What another layout shows, copied for a device of `form`: a phone's cells are smaller than a tablet's, so pages made
 * for the other form come with every widget at least at its smallest size here (fitDevicePages: a page that no longer
 * holds them is split; one that fits stays as it is). */
export const pagesFor = (profile: Profile, source: DeviceLayout, form: DeviceLayout["form"]): Page[] =>
  copyPages(source.mode === "custom" && source.form !== form ? fitDevicePages(source.pages ?? [], form) : resolveDeviceLayout(profile, { ...source, form }));

/** The raster columns a device shows a layout in: its own, else the PC's setting (App.tsx does the same). */
export const layoutColumns = (layout: Pick<DeviceLayout, "columns">, settingsColumns: Columns): Columns => layout.columns ?? settingsColumns;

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

/** Before the PC's raster changes: an own layout without a raster of its own (made before it was kept with it) keeps the
 * one it was shown in until now, so its pages are never judged by the new one. */
export function keepOwnRasters(profile: Profile) {
  for (const layout of profile.deviceLayouts ?? []) if (layout.mode === "custom" && layout.columns === undefined) layout.columns = profile.settings.columns;
}

/** The PC widgets offered once to an own layout ("Neu vom PC"): Start widgets it has not seen yet, without those no device
 * ever shows. An automatic layout shows them by itself; an own layout without a list (made before this was tracked) offers nothing. */
export function newPanelWidgets(profile: Profile, layout: DeviceLayout | null): Widget[] {
  if (layout?.mode !== "custom" || !layout.seenPanelWidgets) return [];
  const seen = new Set(layout.seenPanelWidgets);
  return profile.layouts.standard.flatMap((page) => page.widgets.filter((w) => !seen.has(w.id) && !neverOnDevices.has(w.kind)));
}

/** The seen list with `ids` added, keeping only widgets the Start pages still have (so it never outgrows the profile's
 * limit of 1000 entries). */
export function withSeen(profile: Profile, seen: readonly string[] | undefined, ids: readonly string[]): string[] {
  const there = new Set(standardWidgetIds(profile));
  return [...new Set([...(seen ?? []), ...ids])].filter((id) => there.has(id));
}
