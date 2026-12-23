// Pure layout helper for tile grids (PC controls, PC actions); no React, so tests can use it.
/** Fit labelled buttons to the available content box. A label beside its icon needs more width than height.
 * Prefer readable rows over narrow pillars, but never trade away a 44 px target if another grid keeps it, nor one of 32 px
 * where no grid has 44. */
export function fitTiles(count: number, width: number, height: number, gap = 0): { cols: number; rows: number } {
  let best = { cols: Math.max(1, Math.min(count, 2)), rows: Math.max(1, Math.ceil(count / 2)) };
  let score = 0;
  if (!(width > 0 && height > 0)) return best;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const w = (width - (cols - 1) * gap) / cols;
    const h = (height - (rows - 1) * gap) / rows;
    const size = Math.min(w / 1.4, h);
    const value = size * (w >= 44 && h >= 44 ? 1 : w >= 32 && h >= 32 ? .5 : .25) * (w >= 106 ? 1 : .76);
    if (value > score + .5) { best = { cols, rows }; score = value; }
  }
  return best;
}
