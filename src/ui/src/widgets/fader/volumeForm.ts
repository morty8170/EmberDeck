// What the volume card shows besides its level, by its size (VolumeFader.tsx): symbol and name always, then the mixer's button,
// then which output it is. − and + only where somebody asked for buttons. Pure: no React, no page; sizes in px.
import type { LevelAxis } from "./useLevel";

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** A finger's button, and the gap between two of them. */
const FINGER = 44, GAP = 8;
/** Along the card's longer side, once it is clearly longer and long enough for a finger. */
export const levelAxis = (width: number, height: number): LevelAxis => width >= 130 && width >= 1.75 * height ? "x" : "y";

export interface VolumeForm {
  axis: LevelAxis;
  /** The letters of the name, the symbol, and what stays free around both. */
  letters: number; sign: number; pad: number;
  /** The mixer's button: among the others, alone in the corner, or without a place of its own. */
  mixer: "row" | "corner" | null;
  /** With `asked`: −, mute and +; without a place for them the card has none at all. */
  steps: boolean;
  /** The buttons stand at its foot (upright) or at its end (lying). */
  row: boolean;
  /** How much the name has (px). */
  room: number;
  /** No room for the name beside the buttons the person asked for. */
  bare: boolean;
  /** Room for a second line, and for the one-time hint. */
  detail: boolean; hint: boolean;
}
/** `scale`: the person's text size; `words`: how wide the name is (em); `asked`: buttons instead of a tap that mutes ("Knöpfe wie am
 * PC"); `corner`: from which size on the mixer's button may stand in the corner; `axis`: another one than the
 * card's longer side. */
export function volumeForm(width: number, height: number, { scale = 1, words = 5.2, asked = false, corner = 78, axis = levelAxis(width, height) }: { scale?: number; words?: number; asked?: boolean; corner?: number; axis?: LevelAxis } = {}): VolumeForm {
  const pad = between(6, Math.min(width, height) * .06, 18), wide = (n: number) => n * FINGER + (n - 1) * GAP;
  if (axis === "x") {
    const sign = between(20, height * .4, between(60, width * .075, 110)), start = 1.4 * pad + sign + 2 * GAP, want = between(13, height * .17, between(28, width * .028, 42)) * scale;
    // The name keeps good letters before a button gets a place; a card with asked buttons gives them its name.
    const letters = Math.max(12, Math.min(want, (width - start - pad) / words)), room = (used: number) => (height < FINGER + 2 ? 0 : Math.floor((width - used - pad + GAP) / (FINGER + GAP)));
    const least = Math.min(letters, Math.max(12, 14 * scale)), bare = asked && room(start + least * words) < 3, size = bare ? least : room(start + letters * words) >= (asked ? 4 : 1) ? letters : least;
    const places = room(start + (bare ? 0 : size * words)), steps = asked && places >= 3, mixer = places >= (asked ? 4 : 1), row = steps || mixer, taken = row ? wide((steps ? 3 : 0) + (mixer ? 1 : 0)) : 0;
    return { axis, letters: size, sign, pad, room: width - start - taken - pad, mixer: mixer ? "row" : null, steps, row, bare, detail: !bare && height >= 58 * scale, hint: !asked && width - start - size * words >= 170 };
  }
  // At its foot, once symbol and name have their room above it as well.
  const row = asked && width >= wide(3) + 2 * pad && height >= FINGER + 2 * pad + 52 * scale, free = height - (row ? FINGER + pad : 0);
  const four = asked && width >= wide(4) + 2 * pad, alone = width >= corner && height >= corner && free >= FINGER + 34 * Math.min(scale, 1.1);
  // (On a flat one symbol and name stand beside each other, fader.css.)
  const sign = between(18, Math.min(Math.max(free * .24, free * .42 - 20), width * .32), 84), beside = height < 58 && width >= 96 ? sign + GAP : 0;
  return { axis, pad, room: width - 8 - beside, letters: Math.max(12, Math.min(between(13, free * .15 - 5, 26) * scale, (width - 2 * pad - beside) / words)), sign, steps: row, row, bare: false,
    mixer: row && four ? "row" : alone ? "corner" : null, detail: free >= 104 * scale, hint: !asked && width >= 140 && free >= 140 };
}
