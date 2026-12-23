// Every page in the extra fine raster (24 × 12, gridUnit.ts): the update to 0.35 puts the Start pages and the own pages of
// phones and tablets there once (profile.ts, migration 12), and a new profile starts there (onboarding/state.ts). Each place
// is doubled, and what portrait.ts arranges comes out at the same places in both rasters, so nothing moves on either side.
// Another raster chosen afterwards stays as chosen. Part of the profile's loading, so kept small.
import { doubled, toFinePage } from "./gridUnit";
import type { Profile } from "./types";

export function everyPageFine(profile: Profile) {
  profile.layouts.standard = profile.layouts.standard.map((page) => toFinePage(page));
  profile.settings.columns = 24;
  for (const layout of profile.deviceLayouts ?? []) {
    if (layout.mode !== "custom") continue;
    // The places an update enlarged can still be put back (oldStrips.ts): they are in the cells of their page.
    for (const page of layout.pages ?? []) if (!page.fine) for (const { id } of page.widgets) {
      const was = layout.widened?.[id];
      if (was) layout.widened![id] = { from: doubled(was.from), to: doubled(was.to) };
    }
    layout.pages = layout.pages?.map((page) => toFinePage(page));
    layout.columns = 24;
  }
}
