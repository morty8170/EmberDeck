import { useDeckActions, useProfile } from "../DeckContext";
import type { Raster } from "../layoutEdit";
import { panelTarget, type LayoutTarget } from "../layoutTarget";
import { resolveOrientation } from "../portrait";
import { standbyTarget } from "../standby/standbyTarget";
import type { Mode, Profile } from "../types";

/** The raster the panel's Start pages are shown in for a window of this size (landscape fine/coarse or portrait), as
 * the grid resolves it. A device layout gets the raster of the device's size instead (layoutTarget.ts). */
export const panelRaster = (settings: Pick<Profile["settings"], "orientation" | "columns">, width = window.innerWidth, height = window.innerHeight): Raster =>
  ({ portrait: resolveOrientation(settings.orientation, width, height) === "portrait", columns: settings.columns });

/** The raster the Start pages are shown in right now (landscape fine/coarse or portrait), as the grid resolves it. */
export function useRaster(): Raster {
  return panelRaster(useProfile().settings);
}

/** The panel as the layout target of a dialog that was given none: the pages of `mode` in the raster of the window. The
 * Standby view has its own page in the fine raster (standby/standbyTarget.ts). */
export function usePanelTarget(mode: Mode = "standard"): LayoutTarget {
  const profile = useProfile();
  const { update } = useDeckActions();
  const raster = useRaster();
  if (mode === "standby") return standbyTarget(profile, update, raster.portrait, profile.settings.gap);
  return panelTarget(profile, update, raster, profile.settings.gap, mode);
}
