// Where the layout editor puts the tools of the chosen card (CardTools.tsx): beside the card, never on its content, so
// the card shows what it shows on the dashboard. Pure geometry in CSS pixels of the grid; the order of preference is
// above the card, below it, then inside its top edge (only a card about as high as the grid has room for neither).
import type { Placement } from "./portrait";

/** The touch area of the resize grip in every card's bottom right corner (styles/editors.css). */
export const gripSize = 48;
type Size = { w: number; h: number };
type Point = { x: number; y: number };

/** The area two boxes share, in square pixels. */
const shared = (a: Placement, b: Placement) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
export const gripOf = (card: Placement): Placement => ({ x: card.x + card.w - gripSize, y: card.y + card.h - gripSize, w: gripSize, h: gripSize });

/** Top left corner of the tools in the grid: inside the grid and never on the card's own resize grip. Of the places with
 * room the first that leaves the other cards' grips free (then every other card can still be pressed), else the one that
 * covers the least of them. `inset`: the gap between a card's cell and its visible edge. */
export function toolsPlace(card: Placement, others: readonly Placement[], grid: Size, tools: Size, inset = 0): Point {
  // On rows lower than the grip (a phone turned) the grip reaches above its card.
  const rows = [Math.min(card.y, gripOf(card).y) - tools.h, card.y + card.h].filter((y) => y >= 0 && y + tools.h <= grid.h);
  if (card.h >= tools.h + 2 * inset + gripSize) rows.push(card.y + 2 * inset);
  if (!rows.length) rows.push(Math.max(0, Math.min(card.y, grid.h - tools.h)));
  const grips = others.map(gripOf);
  // At the card's left or right edge, or right beside another card's grip as long as the tools still touch this card.
  const beside = grips.flatMap((grip) => [grip.x + grip.w, grip.x - tools.w])
    .filter((x) => x + tools.w >= card.x + gripSize && x <= card.x + card.w - gripSize);
  const columns = [card.x + inset, card.x + card.w - inset - tools.w, ...beside].map((x) => Math.max(0, Math.min(x, grid.w - tools.w)));
  let best: Point = { x: columns[0], y: rows[0] }, least = Infinity;
  for (const y of rows) for (const x of columns) {
    const covered = grips.reduce((sum, grip) => sum + shared({ x, y, ...tools }, grip), 0);
    if (covered < least) { best = { x, y }; least = covered; }
  }
  return best;
}
