// What the layout editor works on: the pages of one layout, how a change to them is written, and the raster and gap they
// are shown in. On the PC that is the panel (its Start pages, or the pages of the view shown); for a phone or tablet it
// is the own pages of one device layout (deviceLayouts.ts). The editor session, the widget library, the widget
// settings and the page buttons only use a target, so the same parts can edit either. Pure functions without the host;
// a target is built anew on every render from the profile shown, its `write` always works on the newest profile.
import { createContext } from "react";
import { newWidgetsAtPhoneMin, resolveDeviceLayout } from "./deviceLayouts";
import type { Raster } from "./layoutEdit";
import type { DeviceLayout, Mode, Page, Profile, Widget } from "./types";

/** Changes the profile: DeckActions.update (a copy of the newest profile, checked, an undo step in the editor). Spelled
 * out here so this file and layoutEdit.ts stay free of DeckContext and the host bridge. */
export type ProfileUpdate = (change: (p: Profile) => void, options?: { history?: boolean }) => void;

export interface LayoutTarget {
  /** The pages shown, as the profile has them now. */
  pages: Page[];
  /** Writes new pages: `change` gets the newest pages and returns the pages to keep. */
  write(change: (pages: Page[]) => Page[]): void;
  /** Columns, rows and orientation of the target (the panel: the window; a device: its size). */
  raster: Raster;
  gap: number;
  /** "Panel" or the name of the device layout. */
  label: string;
  /** A phone or tablet layout: its form (its smallest sizes count when adding, deviceLayouts.ts phoneMinSize); missing on
   * the panel. */
  form?: DeviceLayout["form"];
  /** Pages the target may have (missing = 12): the Standby page is one (standby/standbyTarget.ts), so the editor adds no
   * page there and the widget library says when a widget has no room. */
  maxPages?: number;
}

/** The panel: the Start pages (or the pages of another view, which the editor used before), written as before. */
export function panelTarget(profile: Profile, update: ProfileUpdate, raster: Raster, gap: number, mode: Mode = "standard"): LayoutTarget {
  return {
    pages: profile.layouts[mode],
    write: (change) => update((p) => { p.layouts[mode] = change(p.layouts[mode]); }),
    raster,
    gap,
    label: "Panel",
  };
}

/**
 * One device layout: its own pages when it is custom. An automatic layout shows the Start dashboard (without its hidden
 * widgets) and refuses to be written; it becomes editable only after "Anpassen" made it custom. A layout that is gone
 * shows nothing and refuses as well. A write that arrives after the layout became automatic again changes nothing.
 * Refusing throws, unless `onRefused` is given: the device centre's editor passes it, so a write that comes late (a
 * widget's settings written on close, after "Wieder automatisch") is dropped quietly with a note instead of failing.
 */
export function deviceTarget(profile: Profile, update: ProfileUpdate, layoutId: string, raster: Raster, gap: number,
  onRefused?: () => void): LayoutTarget {
  const layout = profile.deviceLayouts?.find((l) => l.id === layoutId);
  return {
    pages: layout ? resolveDeviceLayout(profile, layout) : [],
    write: (change) => {
      if (!layout || layout.mode !== "custom") {
        if (onRefused) { onRefused(); return; }
        throw new Error(layout ? `Device layout ${layoutId} is automatic: customise it before editing.` : `Device layout ${layoutId} does not exist.`);
      }
      // Said once per write, also when React applies the change twice (StrictMode).
      let told = false;
      update((p) => {
        const own = p.deviceLayouts?.find((l) => l.id === layoutId);
        // A widget added there gets at least the size the device shows it at without cutting it off (phoneMinSize).
        if (own?.mode === "custom") own.pages = newWidgetsAtPhoneMin(own.pages ?? [], change(own.pages ?? []), own.form, (own.columns ?? p.settings.columns) === 6 ? 2 : 1);
        else if (onRefused && !told) { told = true; queueMicrotask(onRefused); }
      });
    },
    raster,
    gap,
    label: layout?.name ?? "",
    form: layout?.form ?? "phone",
  };
}

/** A change for `write`: one page replaced by `change(page)`, the others kept (nothing happens if the page is gone). */
export const changePage = (pageId: string, change: (page: Page) => Page) => (pages: Page[]): Page[] =>
  pages.map((page) => page.id === pageId ? change(page) : page);

/** The pages with one widget's configuration changed by `change`, on a copy (the given pages stay as they are). */
export function withWidgetConfig(pages: Page[], widgetId: string, change: (config: Widget["config"]) => void): Page[] {
  const next = structuredClone(pages);
  for (const page of next) for (const widget of page.widgets) if (widget.id === widgetId) change(widget.config);
  return next;
}

/** The target the widgets shown belong to, for changes a widget makes to its own configuration (useWidgetEdit). None
 * on the panel: there a widget's change reaches it wherever it is. A provider keeps its value stable while the pages do,
 * since every widget reading it renders again when it changes. */
export const LayoutTargetContext = createContext<LayoutTarget | null>(null);
