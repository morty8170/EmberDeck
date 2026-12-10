// Resizing in edit mode: GridStack only pushes neighbours down. When a card is widened into a neighbour and there is
// free space to that neighbour's right, the neighbour moves aside instead (what people expect, and what the dragged card
// seemed to do before it snapped to its real size). Pure functions; Grid.tsx applies the moves.

export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Move = { id: string; x: number };

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Moves that free columns `card.x + card.w` … `card.x + wantW - 1` (over the card's rows) by shifting the cards
 * there to the right, or null when that is not possible (raster edge, another card in the way). */
export function roomToTheRight(boxes: Box[], card: Box, wantW: number, cols: number): Move[] | null {
  const right = Math.min(cols, card.x + wantW);
  if (right <= card.x + card.w) return null;
  const others = boxes.filter((b) => b.id !== card.id);
  const wanted: Box = { ...card, w: right - card.x };
  const hits = others.filter((b) => overlaps(b, wanted));
  if (!hits.length) return null;
  const moves = hits.map((b) => ({ box: b, x: right }));
  const moved = new Set(hits.map((b) => b.id));
  for (const { box, x } of moves) {
    if (x + box.w > cols) return null;
    const target: Box = { ...box, x };
    if (others.some((o) => !moved.has(o.id) && overlaps(o, target))) return null;
    if (moves.some((m) => m.box.id !== box.id && overlaps({ ...m.box, x: m.x }, target))) return null;
  }
  return moves.map(({ box, x }) => ({ id: box.id, x }));
}
