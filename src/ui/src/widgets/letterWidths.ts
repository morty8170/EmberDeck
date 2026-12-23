// How wide a text gets in a card's own font, for cards that work out their letters before they draw them (the timer and the
// calendar on phones and tablets: timerPlan.ts, agendaPlan.ts). Measured once per text, on a canvas.
let pen: CanvasRenderingContext2D | null | undefined;
const known = new Map<string, TextMetrics>();

/** The measures of a text in letters of `size` px: about the size they are drawn in, because many fonts draw small letters
 * wider than large ones. null where there is no canvas to draw on (tests). */
export function lettersOf(text: string, weight: number, font: string, size = 100): TextMetrics | null {
  const key = `${size} ${weight} ${text} ${font}`, found = known.get(key);
  if (found) return found;
  if (pen === undefined) pen = document.createElement("canvas").getContext("2d");
  if (!pen) return null;
  pen.font = `${weight} ${size}px ${font}`;
  // Small letters, too, to a fraction of a pixel.
  pen.textRendering = "geometricPrecision";
  const letters = pen.measureText(text);
  known.set(key, letters);
  return letters;
}

/** The width of a text in em, a little more than measured (the browser rounds). Every digit counts as "0", so nothing moves
 * while a time runs. */
export function widthInEm(text: string, weight: number, font: string, size = 100): number {
  const shown = text.replace(/\d/g, "0"), letters = lettersOf(shown, weight, font, size);
  return 1.02 * (letters ? letters.width / size : .56 * shown.length - .28 * (shown.match(/[ :.,]/g)?.length ?? 0));
}
