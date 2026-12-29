// Where the keys and the last picture stand in a capture card, for its measured room. One order everywhere: first the keys
// (left or above), then what they made (right or below). Pure, so a test can ask for every size.
import { evenGrid, type Cut, type EvenGrid, type TileText } from "../widgets/direct/evenGrid";

/** Inner room of the card (px), the gap between tiles, the person's text size, how wide a text is (em). */
export interface CaptureRoom { width: number; height: number; gap: number; scale: number; em?: (text: string) => number }
export interface Box { x: number; y: number; width: number; height: number }
/** "keys": only the keys. "row": keys and the last picture beside each other. "stack": the last picture as a low tile below
 * the keys. "page": keys in a column, beside them the picture with its actions. */
export type CaptureShape = "keys" | "row" | "stack" | "page";
/** `older`: how many places for earlier pictures stand behind the last one (on a "page" the view decides itself). */
export interface CapturePlan { shape: CaptureShape; grid: EvenGrid & Cut; keys: Box; view: Box | null; older: number }

/** The keys keep at least this height beside a picture; the lowest picture tile; the narrowest and the widest tile of a row;
 * an older picture; from this width on older pictures stand beside a low one; a tile's best shape. */
const HIGH = 72, LOW = 52, NARROW = 104, WIDE = 280, OLDER = 120, ROW = 460, SHAPE = 1.8;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

export function capturePlan(keys: readonly TileText[], room: CaptureRoom): CapturePlan {
  const { width: W, height: H, gap } = room, n = keys.length;
  const box = (x: number, y: number, width: number, height: number): Box => ({ x, y, width, height });
  const grid = (area: Box) => evenGrid(keys, { ...room, width: area.width, height: area.height }, true);
  let best: CapturePlan | null = null, lowest = Infinity;
  /** Takes the arrangement if it is the best so far; false when the picture would cost a key, a whole name or its height. */
  const offer = (shape: CaptureShape, area: Box, view: Box, older = 0): boolean => {
    const g = grid(area), w = (area.width - (g.cols - 1) * gap) / g.cols, h = (area.height - (g.rows - 1) * g.apart) / g.rows;
    if (g.hidden || g.broken || g.cut || area.height < HIGH || (shape === "row" && g.rows > 1)) return false;
    const cost = Math.abs(Math.log(w / h / SHAPE));
    if (cost < lowest) { lowest = cost; best = { shape, grid: g, keys: area, view, older }; }
    return true;
  };
  // An upright page: the picture with its actions below the keys, as high as a 16:9 picture needs.
  if (H > W && W >= 480 && H >= 640) {
    const high = Math.min(H * .58, W * .56 + 220);
    if (offer("page", box(0, 0, W, H - high - gap), box(0, H - high, W, high))) return best!;
  }
  if (W >= 640 && H >= 280) {
    const column = between(200, W * .3, 440);
    if (offer("page", box(0, 0, column, H), box(column + gap, 0, W - column - gap, H))) return best!;
  }
  const cell = Math.min((W - n * gap) / (n + 1), WIDE), side = n * (cell + gap);
  if (cell >= NARROW && H >= HIGH) {
    const older = Math.max(0, Math.floor((W - side - cell) / (OLDER + gap)));
    offer("row", box(0, 0, side - gap, H), box(side, 0, older ? cell : W - side, H), older);
  }
  // The picture as high as a third of the card, or else as low as a finger needs: a larger card never loses it again.
  const beside = Math.max(0, Math.floor((W - ROW) / (OLDER + gap)));
  if (W >= 180) for (const low of [between(LOW, H * .32, 176), LOW]) if (offer("stack", box(0, 0, W, H - low - gap), box(0, H - low, W - beside * (OLDER + gap), low), beside)) break;
  const all = box(0, 0, W, H);
  return best ?? { shape: "keys", grid: grid(all), keys: all, view: null, older: 0 };
}
