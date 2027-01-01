// Where the covers of games stand, on every card and on the Gaming page: whole pictures of one height, each as wide as it is, in as many rows
// as show the most of them large. What has no room is behind the last tile, the way to all games. Pure: shelfPlan.test.ts.

export interface ShelfTile { x: number; y: number; width: number; height: number }
export interface ShelfAsk {
  /** The room, px. */
  width: number; height: number;
  /** Width by height of each picture, in the order of the games; undefined: not known yet. */
  shapes: readonly (number | undefined)[];
  /** Px a tile needs at least, for a game without a cover: its longest word. It never gets wider than high for it. */
  needs?: readonly (number | undefined)[];
  /** The way to all games: always, only where some have no room, or never. */
  more: "always" | "rest" | "never";
  /** Where a few covers stand in a wide room. */
  align?: "center" | "start";
}
export interface Shelf { /** The covers shown, the first ones. */ tiles: ShelfTile[]; shown: number; /** The way to all games. */ tile: ShelfTile | null }

/** A cover's usual shape; the shape of the last tile, which holds no picture. */
const COVER = 2 / 3, WAY = .52;
/** px: covers grow no larger (the pictures have 360 px at their shorter edge); the height at which one is told apart at a glance, more in a large
 * room (it is looked at from further away), and how far below it they may go to show all; the least one may have where the room is that low; a
 * finger's width; how far apart covers may move to end a row at the edge, a single row and one of several. */
const MOST = 400, GLANCE = { least: 96, most: 200, share: .3 }, BELOW = .9, LEAST = 36, FINGER = 44, SPREAD = [16, 44];
/** How much more it is worth to show twice as many covers, and to show them all; and how much less where the covers of a full row would stand
 * further apart than the usual gap once more, above a closer last one. */
const MORE = .4, ALL = 1.15, LOOSE = .84;

/** A wide picture that stands in for a cover is cut to an upright tile, a very narrow or square one keeps its shape as far as it goes. */
const shapeOf = (shape: number | undefined) => shape === undefined || !(shape > 0) ? COVER : shape > 1.1 ? .75 : Math.min(1, Math.max(.6, shape));

interface Spot { row: number; x: number; width: number }
interface Packed { spots: Spot[]; shown: number; more: boolean }

export function shelf({ width, height, shapes, needs = [], more, align = "center" }: ShelfAsk): Shelf {
  const count = shapes.length, forms = shapes.map(shapeOf), gap = Math.min(14, Math.max(8, Math.min(width, height) * .03));
  if (!count || width < LEAST * COVER || height < LEAST) return { tiles: [], shown: 0, tile: null };
  const wide = (i: number, high: number) => Math.max(forms[i] * high, Math.min(needs[i] ?? 0, high)), way = (high: number) => Math.max(Math.min(FINGER, high), WAY * high);

  /** The covers in rows of this height: as many as leave the last tile its place. */
  const pack = (high: number): Packed | null => {
    const rows = Math.max(1, Math.floor((height + gap) / (high + gap))), spots: Spot[] = [];
    let row = 0, x = 0, best: Packed | null = null;
    /** Where something this wide would stand next; null: nowhere. */
    const next = (wide: number): Spot | null => (x === 0 || x + wide <= width + .5 ? wide <= width + .5 ? { row, x, width: wide } : null : row + 1 < rows ? { row: row + 1, x: 0, width: wide } : null);
    for (let i = 0; i <= count; i++) {
      const last = i > 0 && (i < count || more === "always") && more !== "never" ? next(way(high)) : null;
      if (last) best = { spots: [...spots, last], shown: i, more: true };
      if (i === count) return more === "always" ? best : { spots, shown: count, more: false };
      const spot = next(wide(i, high));
      if (!spot) break;
      spots.push(spot);
      row = spot.row; x = spot.x + Math.max(spot.width + gap, FINGER);
    }
    return best ?? (more === "never" && spots.length ? { spots, shown: spots.length, more: false } : null);
  };

  /** Whether a row that another one follows leaves much room between its covers. */
  const loose = ({ spots }: Packed) => spots.some((spot, i) => { const across = spots.filter(({ row }) => row === spot.row).length; return !!spots[i + 1] && spots[i + 1].row !== spot.row && across > 1 && (width - spot.x - spot.width) / (across - 1) > gap; });
  let best: Packed | null = null, high = 0, worth = 0;
  const from = Math.min(height, MOST), glance = Math.min(height, GLANCE.most, Math.max(GLANCE.least, Math.sqrt(width * height) * GLANCE.share));
  for (let tall = from; tall >= LEAST; tall--) {
    // Lower only a little and to show all, or where nothing larger leaves the way to the others its place.
    if (tall < glance * BELOW && best) break;
    const packed = pack(tall);
    if (!packed || tall < glance && best && packed.shown < count) continue;
    // (Only covers count, not the way to the others.)
    const value = packed.spots.slice(0, packed.shown).reduce((sum, spot) => sum + spot.width * tall, 0) / (width * height) * (1 + MORE * Math.log2(packed.shown)) * (packed.shown === count ? ALL : 1) * (loose(packed) ? LOOSE : 1);
    if (value > worth + 1e-9) { best = packed; high = tall; worth = value; }
  }
  if (!best) {
    // Not even one cover beside the way to the others: the first one, as large as it goes.
    const tall = Math.min(from, width / forms[0]), across = forms[0] * tall;
    return { tiles: [{ x: align === "start" ? 0 : (width - across) / 2, y: (height - tall) / 2, width: across, height: tall }], shown: 1, tile: null };
  }

  const { spots } = best, used = spots[spots.length - 1].row + 1, top = (height - used * high - (used - 1) * gap) / 2, tiles: ShelfTile[] = [];
  const lines = Array.from({ length: used }, (_, row) => { const own = spots.filter((spot) => spot.row === row), end = own[own.length - 1]; return { own, free: Math.max(0, width - end.x - end.width) }; });
  /** How far the covers of a row move apart so that it ends at the edge; the last of several rows stands as the one above it. */
  const apart = ({ own, free }: typeof lines[number]) => (own.length > 1 && free / (own.length - 1) <= SPREAD[used > 1 ? 1 : 0] ? free / (own.length - 1) : 0);
  const flush = lines.map((line, row) => (row > 0 && row === used - 1 ? 0 : apart(line))), left = align === "start" || flush.some(Boolean) ? 0 : Math.min(...lines.map(({ free }) => free)) / 2;
  for (const [row, { own, free }] of lines.entries()) {
    const shift = row > 0 && row === used - 1 ? Math.min(flush[row - 1], own.length > 1 ? free / (own.length - 1) : 0) : flush[row];
    for (const [i, spot] of own.entries()) tiles.push({ x: left + spot.x + i * shift, y: top + row * (high + gap), width: spot.width, height: high });
  }
  return best.more ? { tiles: tiles.slice(0, -1), shown: best.shown, tile: tiles[tiles.length - 1] } : { tiles, shown: best.shown, tile: null };
}
