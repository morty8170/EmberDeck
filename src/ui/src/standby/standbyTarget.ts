// The Standby page as a layout target (layoutTarget.ts): the layout editor, the widget library and the widget settings
// work on it like on the Start pages. It is one page in the fine raster (24 × 12, portrait 12 × 24) whatever raster Start
// uses. A write that changes the page marks the Standby as "custom" (the picker then shows "Eigene Anpassung"), so choosing the
// same template again starts afresh, and a later template choice replaces it only through the settings.
import { toFinePage } from "../gridUnit";
import type { LayoutTarget, ProfileUpdate } from "../layoutTarget";
import type { Page, Profile } from "../types";
import { standbyOf } from "./standbyDesign";

/** The Standby page as shown: the first page of layouts.standby, in the fine raster (a coarse page from an older or
 * hand-made profile is doubled, which looks the same). None without one: a phone or tablet gets the profile as the PC
 * projected it, unrepaired, and its layouts carry only the views of its device layout (RemoteProjection.Profile; with
 * "automatische Ansichten" off only Start, a custom layout none at all). */
export const standbyPages = (layouts: Page[] | undefined): Page[] => layouts?.length ? [toFinePage(layouts[0])] : [];

export function standbyTarget(profile: Profile, update: ProfileUpdate, portrait: boolean, gap: number,
  pages: Page[] = standbyPages(profile.layouts.standby)): LayoutTarget {
  return {
    pages,
    write: (change) => update((p) => {
      const before = JSON.stringify(p.layouts.standby);
      const next = change(standbyPages(p.layouts.standby), p).slice(0, 1).map((page) => toFinePage(page));
      // The view always keeps its page (the profile needs one); a change that would remove it is not written.
      if (!next.length) return;
      p.layouts.standby = next;
      // It keeps the ground it was arranged on: "Klassisch" is black without saying so.
      const { template, background } = standbyOf(p.settings);
      if (JSON.stringify(next) !== before && template !== "custom") p.settings.standby = { ...p.settings.standby, ...(background !== "theme" ? { background } : {}), template: "custom" };
    }),
    raster: { portrait, columns: 24 },
    gap,
    label: "Standby",
    maxPages: 1,
  };
}
