// How wide a text is in the letters it is really written in. The font differs from device to device (Windows, Android,
// iPhone, a font of the person's own choice), so what depends on it is measured, never estimated for one of them.
import { nameWidth } from "./evenRow";

let canvas: HTMLCanvasElement | undefined;
/** In px, in a CSS font ("600 14px …"); 0 where nothing can be drawn (tests). */
export function textWidth(text: string, font: string): number {
  const context = (canvas ??= document.createElement("canvas")).getContext("2d");
  if (!context) return 0;
  context.font = font;
  return context.measureText(text).width;
}

const known = new Map<string, number>();
/** Measures texts of one line in em, in the interface's letters of this weight and size (px); estimated where nothing can
 * be drawn. For what has to be known before a text stands anywhere: how many lines it takes, how large it may be. */
export function emWidth(weight: number, size: number): (text: string) => number {
  const font = `${weight} ${size}px ${getComputedStyle(document.querySelector(".app") ?? document.body).fontFamily || "sans-serif"}`;
  return (text) => {
    const key = `${font}|${text}`;
    let width = known.get(key);
    if (width === undefined) {
      width = textWidth(text, font) / size || nameWidth(text.replace(/ /g, "\u00a0"));
      if (known.size > 4000) known.clear();
      known.set(key, width);
    }
    return width;
  };
}

/** How many lines a text takes in `room` em, broken at spaces only (Infinity: a word is wider than that). */
export function linesOf(text: string, room: number, em: (text: string) => number): number {
  let lines = 1, line = "";
  for (const word of text.split(" ")) {
    if (em(word) > room) return Infinity;
    const longer = line ? `${line} ${word}` : word;
    if (em(longer) <= room) line = longer;
    else { lines++; line = word; }
  }
  return lines;
}
