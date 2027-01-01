// How many of a row's buttons stand there whole: all of them, or as many as leave room for "+N", which leads to the rest. Nothing is
// ever cut at the edge. Pure: no page.

/** Buttons of `tile` px with `gap` px between them that a row of `room` px shows; fewer than `count`: "+N" stands in the last place.
 * Before the row is measured (0): all. */
export function shelf(count: number, room: number, tile: number, gap = 8): number {
  if (!room) return count;
  const fit = Math.floor((room + gap + .5) / (tile + gap));
  return count <= fit ? count : Math.max(0, fit - 1);
}

/** Widths in the players' row, px at the normal text size: the row's own edge, a button with only its sign, what a name adds to. */
const EDGE = 8, SIGN = 50, NAMED = 61;
/** The players' row: every name; only the chosen one's; or, where that name and one button beside it have no room, none ("bare").
 * Without a name as many signs as fit and "+N" for the others (never "+1": the one itself takes the same place). `names`: widths of the
 * names in px, the chosen one's first; `room`: 0 before it is measured; `least`: with small letters a button stays as large as a finger,
 * so it takes that many times its share of them (1: letters of the normal size or larger). */
export function playersRow(names: readonly number[], room: number, least = 1): { short: boolean; bare: boolean; signs: number; width: number } {
  const edge = EDGE * least, sign = SIGN * least, adds = NAMED + 2 * least, all = names.reduce((sum, name) => sum + name + adds, edge), others = names.length - 1, named = edge + (names[0] ?? 0) + adds;
  if (!room || all <= room) return { short: false, bare: false, signs: others, width: all };
  const bare = others > 0 && named + sign > room, chosen = bare ? edge + sign : named;
  const fit = Math.max(1, Math.floor((room - chosen) / sign)), signs = others <= fit ? others : fit - 1;
  return { short: true, bare, signs, width: chosen + sign * (signs + Number(signs < others)) };
}
