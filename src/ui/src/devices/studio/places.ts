// Where the parts of the phone and tablet window stand: the bar on top, the left column, the pages at the right and the bar
// below; the device has the rest. This is the only place that says so, and it knows nothing but the window's own size: no
// half, no device, no side and no chosen card can move anything (places.test.ts). The own size, not the screen's: beside
// the PC's dashboard the window is a dialog, as the main view it has all the room.
export interface Places {
  side: number;
  pages: number;
  top: number;
  /** The first row of the bar on top, where the button to close stands: all of it, except in a narrow window. */
  row: number;
  foot: number;
  /** Between the parts and the window's edge. */
  pad: number;
}

type Points = readonly (readonly [size: number, px: number])[];
/** In proportion between two points, beyond the last ones as there: no window is just past a step. */
function along(points: Points, size: number): number {
  const next = points.findIndex(([at]) => at >= size);
  if (next <= 0) return points[next < 0 ? points.length - 1 : 0][1];
  const [from, low] = points[next - 1], [to, high] = points[next];
  return Math.round(low + (high - low) * (size - from) / (to - from));
}
/** From 1280 px on the widgets get what the device cannot use: a wide window is still a low one. */
const side: Points = [[480, 190], [800, 272], [1024, 352], [1280, 408], [1440, 620], [1544, 724], [1920, 724], [2560, 900]];
const pages: Points = [[800, 92], [1024, 108], [1280, 118], [1440, 128]], pad: Points = [[800, 8], [1280, 16]];

export const NARROW = 620;
export function placesFor(width: number, height: number): Places {
  // The bars hold rows of a fixed height, so theirs have steps.
  const [top, foot] = height <= 560 ? [54, 58] : height <= 760 ? [62, 70] : [74, 78];
  // A narrow window has two rows on top: the devices with the buttons, below them "Gestalten | Einstellungen" (bars.css).
  return { side: along(side, width), pages: along(pages, width), top: top + (width < NARROW ? 52 : 0), row: top, foot, pad: along(pad, width) };
}
