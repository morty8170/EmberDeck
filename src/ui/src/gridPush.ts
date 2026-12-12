// Resizing in edit mode: GridStack only pushes neighbours down. When a card is widened into a neighbour and there is
// free space to that neighbour's right, the neighbour moves aside instead (what people expect, and what the dragged card
// seemed to do before it snapped to its real size). A moved neighbour pushes the cards in its own rows further right
// (a cascade), as long as nothing passes the raster edge. Pure functions; Grid.tsx applies the moves.

export type Box = { id: string; x: number; y: number; w: number; h: number };
export type Move = { id: string; x: number };

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Moves that free columns `card.x + card.w` … `card.x + wantW - 1` (over the card's rows) by shifting the cards
 * there to the right, each just past the card (or card) that pushes it, or null when that is not possible (a card
 * would pass the raster edge). Cards only ever move right. The moves come rightmost first, so applying them one after
 * the other always moves a card onto free columns. */
export function roomToTheRight(boxes: Box[], card: Box, wantW: number, cols: number): Move[] | null {
  const right = Math.min(cols, card.x + wantW);
  if (right <= card.x + card.w) return null;
  const current = new Map(boxes.filter((b) => b.id !== card.id).map((b) => [b.id, { ...b }]));
  const start = new Map([...current].map(([id, b]) => [id, b.x]));
  // Each push moves a card strictly right and never past the edge, so this ends after at most cols steps per card.
  const push = (pusher: Box): boolean => {
    const hit = [...current.values()].filter((b) => b.id !== pusher.id && overlaps(b, pusher)).sort((a, b) => a.x - b.x);
    for (const box of hit) {
      if (!overlaps(box, pusher)) continue; // already pushed further by an earlier card of this round
      box.x = pusher.x + pusher.w;
      if (box.x + box.w > cols) return false;
      if (!push(box)) return false;
    }
    return true;
  };
  if (!push({ ...card, w: right - card.x })) return null;
  const moves = [...current.values()].filter((b) => b.x !== start.get(b.id)).map((b) => ({ id: b.id, x: b.x }));
  return moves.length ? moves.sort((a, b) => b.x - a.x) : null;
}

/** What pushNeighbours needs of GridStack's engine. `_notify` is internal (not in the public API, pinned version):
 * gridPush.test.ts runs against the real engine, so an update that drops or changes it fails the tests. */
export type PushEngine = {
  nodes: { id?: unknown }[];
  moveNode: (node: never, options: { x: number }) => unknown;
  _notify?: () => void;
};

/** Applies the moves inside a running resize the way GridStack pushes cards itself (engine move, then notify, which
 * writes the positions). Without `_notify` (a changed GridStack) the cards would not move on screen: the moves are
 * still made in the engine and a warning names the cause instead of failing silently. */
export function pushNeighbours(engine: PushEngine, moves: Move[]): void {
  for (const move of moves) {
    const neighbour = engine.nodes.find((n) => String(n.id) === move.id);
    if (neighbour) engine.moveNode(neighbour as never, { x: move.x });
  }
  if (typeof engine._notify === "function") engine._notify();
  else console.warn("EmberDeck: GridStack engine without _notify – widened cards cannot push their neighbours aside.");
}
