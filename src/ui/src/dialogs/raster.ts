import { useProfile } from "../DeckContext";
import type { Raster } from "../layoutEdit";
import { resolveOrientation } from "../portrait";

/** The raster the Start pages are shown in right now (landscape fine/coarse or portrait), as the grid resolves it. */
export function useRaster(): Raster {
  const profile = useProfile();
  return { portrait: resolveOrientation(profile.settings.orientation, window.innerWidth, window.innerHeight) === "portrait", columns: profile.settings.columns };
}
