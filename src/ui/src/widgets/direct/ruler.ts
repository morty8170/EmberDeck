// How wide a text is in the letters of this device, so a card knows what has room before it draws it. Without a page to
// draw on (tests) there is no ruler: lines.ts counts with mean widths then.
import type { Measure } from "./lines";

const rulers = new Map<string, Measure>();
/** Widths (em) in the font of an element, as bold as the names and values of a card. */
export function rulerOf(el: HTMLElement): Measure | undefined {
  const family = getComputedStyle(el).fontFamily;
  let ruler = rulers.get(family);
  if (!ruler) {
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) return undefined;
    pen.font = `640 100px ${family}`;
    ruler = (text) => pen.measureText(text).width / 100 + .02;
    rulers.set(family, ruler);
  }
  return ruler;
}
