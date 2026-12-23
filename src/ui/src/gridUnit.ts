// Units of the Home page raster (0.30.0, wish from the community: a finer grid). A page keeps its widgets in the coarse
// unit, 12 × 6 in landscape and 6 × 12 in portrait, as every page did before. A page marked fine (Page.fine) keeps them
// in 24 × 12 and 12 × 24: each cell half as wide and half as high. Every value is doubled on the way there, so the page
// looks exactly as before, and halved on the way back. Since 0.35 every profile starts in the fine raster; the update put
// the pages of before there once (finePages.ts), and the settings change it.
// Free of imports, so the profile check, the editor and the grid can all use it.

export interface GridUnit {
  fine: boolean;
  /** Landscape raster of the page. */
  cols: number;
  rows: number;
  /** Portrait raster of the page (its own arrangement, see portrait.ts). */
  portraitCols: number;
  portraitRows: number;
  /** Cells of this unit in one coarse cell, per direction. */
  factor: 1 | 2;
}

export const coarseUnit: GridUnit = { fine: false, cols: 12, rows: 6, portraitCols: 6, portraitRows: 12, factor: 1 };
export const fineUnit: GridUnit = { fine: true, cols: 24, rows: 12, portraitCols: 12, portraitRows: 24, factor: 2 };

/** The unit a page keeps its widgets in. */
export const unitOf = (page: { fine?: boolean } | null | undefined): GridUnit => page?.fine === true ? fineUnit : coarseUnit;

/** The raster setting: 6 and 12 columns show coarse pages, 24 is the fine raster (24 × 12). */
export type Columns = 6 | 12 | 24;
/** The unit stored by the page wins over the preferred column count. */
export const pageColumns = (page: { fine?: boolean }, columns: Columns): Columns =>
  page.fine ? 24 : columns === 24 ? 12 : columns;
export const columnChoices: readonly Columns[] = [6, 12, 24];

type Place = { x: number; y: number; w: number; h: number };
type PageLike = { fine?: true; widgets: (Place & { portrait?: Place })[] };
export const doubled = (p: Place): Place => ({ x: p.x * 2, y: p.y * 2, w: p.w * 2, h: p.h * 2 });

/** The page in the fine raster: every place doubled, the portrait places too. It looks exactly as before. A fine page
 *  is returned as it is. */
export function toFinePage<T extends PageLike>(page: T): T {
  if (page.fine) return page;
  return { ...page, fine: true, widgets: page.widgets.map((w) => ({ ...w, ...doubled(w), ...(w.portrait ? { portrait: doubled(w.portrait) } : {}) })) };
}

/** The page in the coarse raster when every landscape value is even (halved exactly), else null. Portrait places with an
 *  odd value are dropped: that page is then arranged in portrait automatically again. */
export function toCoarsePage<T extends PageLike>(page: T): T | null {
  if (!page.fine) return page;
  const even = (p: Place) => [p.x, p.y, p.w, p.h].every((n) => n % 2 === 0);
  if (!page.widgets.every(even)) return null;
  const halved = (p: Place): Place => ({ x: p.x / 2, y: p.y / 2, w: p.w / 2, h: p.h / 2 });
  const { fine: _fine, ...rest } = page;
  return { ...rest, widgets: page.widgets.map(({ portrait, ...w }) => ({ ...w, ...halved(w), ...(portrait && even(portrait) ? { portrait: halved(portrait) } : {}) })) } as T;
}
