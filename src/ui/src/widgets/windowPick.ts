// How an open window stands in its place on a phone or tablet (WindowsDirect in listDirect.tsx): the program's icon and what
// tells the window from the others can always be read, the program's name comes after them. Pure, in CSS px at text size 1.
import type { FitCell } from "./direct/FitList";
import { flow, lettersOf } from "./direct/lines";
import type { WindowName } from "./windowNames";

/** "side": title and program beside the icon. "line": icon and program in a line above the title, which then has the whole
 * width (a cell too narrow for a long word beside an icon, a flat card that has no other place for the program's name).
 * "top": one window alone on a high card, all in its middle. */
export type WindowForm = "side" | "line" | "top";
/** `icon`: its side. `program`: its name has room. `small`: letters a step smaller, so a flat card holds the line and two of
 * the title. */
export interface WindowPick { form: WindowForm; icon: number; title: string; program: boolean; small: boolean }

/** Letters of the title, its lines beside an icon and below one, the program's line, the smallest icon in it and the smaller
 * letters (direct/fitList.css, listDirect.css). */
const FONT = 14, BESIDE = 18.2, BELOW = 16.8, PROGRAM = 15.7, SIGN = 15, SMALL = .93;
/** From this width on a word of 16 letters has room beside a small icon, its letters 13 px at least; from the next one on
 * the icon is larger. The PC sends icons of 48 px: larger they get blurred. */
const WIDE = 146, ROOMY = 176, SHARP = 56;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
const side = (width: number) => 2 * between(8, width * .055, 14), edge = (height: number) => 2 * between(.3 * FONT, height * .055, .7 * FONT);

/** The least height of a row: two lines of the title, where it is narrow with the line of the icon above them. */
export const windowHeight = (width: number, wide = WIDE) => (width - side(width) < wide ? 57 : 46);
/** Lower still where that shows a second window: the icon beside the title, which may need smaller letters then. */
export const windowTight = (width: number) => windowHeight(width, 130);

/** `letters`: how wide they are on this device (default: their mean widths, lines.ts). */
export function windowPick({ width, height, alone, sheet }: FitCell, { title, short }: WindowName, letters = lettersOf()): WindowPick {
  if (sheet) return { form: "side", icon: 28, title, program: true, small: false };
  const w = alone ? width : width - side(width), h = alone ? height : height - edge(height);
  if (alone && height >= 120 && height > width * .75) return { form: "top", icon: between(34, Math.min(h * .3, w * .32), SHARP), title, program: true, small: false };
  const draw = (form: "side" | "line"): WindowPick => {
    const small = form === "line" && h < PROGRAM + 2 * BELOW, size = small ? SMALL : 1;
    const icon = form === "line" ? between(SIGN, h * .22, 22) : w < ROOMY ? 22 : between(26, Math.min(h * (alone ? .66 : .5), w * .16), SHARP);
    const room = .97 * (form === "line" ? w : w - icon - .7 * FONT) / (FONT * size), line = (form === "line" ? BELOW : BESIDE) * size;
    const need = (text: string) => { const own = flow(text, room, letters); return own.long && form === "side" ? Infinity : own.lines.length; }, lines = (space: number) => Math.floor(space / line + .03);
    // The title comes first, the icon already says which program it is: that one's name has a place where all the title
    // needs, or two lines of one that has no room as a whole, are left beside it.
    const left = lines(h - (form === "line" ? Math.max(icon, PROGRAM * size) : PROGRAM)), whole = need(title) <= (form === "line" ? left : lines(h)), text = whole ? title : short;
    return { form, icon, title: text, program: form === "line" || need(text) <= left || (!whole && left >= 2), small };
  };
  const beside = draw("side"), narrow = w < WIDE;
  if (h < SIGN + 2 * BELOW * SMALL || (!alone && !narrow)) return beside;
  // All rows of a list look alike; a window alone stands as more of it can be read.
  const below = draw("line"), says = (pick: WindowPick) => 2 * +(pick.title === title) + +pick.program;
  return !alone || says(below) > says(beside) || (narrow && says(below) === says(beside)) ? below : beside;
}
