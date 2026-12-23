// How a text breaks into the lines of a card, worked out before it is drawn (customArrange.ts, windowPick.ts). Pure: whoever
// asks says how wide letters are (default: the mean widths of evenRow.ts).
import { nameWidth } from "../../evenRow";

/** The width of a text in em. */
export type Measure = (text: string) => number;
/** The letters of a card: the person's text size, widths in em. `half`: the least width of a text in two lines. */
export interface Letters { s: number; em: Measure; words: (text: string) => { word: string; space: number; width: number }[]; half: Measure }

/** Every arrangement tried asks for the same few texts. */
function remember<T>(work: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    if (!known.has(text)) { if (known.size > 300) known.clear(); known.set(text, work(text)); }
    return known.get(text)!;
  };
}
const mean: Measure = (text) => nameWidth(text, 1), rulers = new WeakMap<Measure, Omit<Letters, "s">>();
export function lettersOf(s = 1, measure = mean): Letters {
  let ruler = rulers.get(measure);
  if (!ruler) {
    const em = remember(measure);
    const words = remember((text) => [...text.trim().matchAll(/(\s*)([^\s-]{4,}-(?=[^\s-]{4})|\S+)/g)].map(([, space, word]) => ({ word, space: space ? .29 : 0, width: em(word) })));
    const half = remember((text) => {
      const list = words(text), all = list.reduce((sum, { space, width }) => sum + space + width, 0);
      let least = all, first = 0;
      list.forEach(({ space, width }, i) => { if (i) least = Math.min(least, Math.max(first, all - first - space)); first += space + width; });
      return least;
    });
    ruler = { em, words, half };
    rulers.set(measure, ruler);
  }
  return { s, ...ruler };
}

/** The width of a text on one line (em), its words measured as flow() does. */
export const lineOf = (text: string, { words }: Letters) => words(text).reduce((sum, { space, width }) => sum + space + width, 0);

/** A text in lines of `room` em, broken at spaces and after hyphens, never inside a word: one that is wider stands alone
 * (`long`). */
export function flow(text: string, room: number, { words } = lettersOf()): { lines: string[]; long: boolean } {
  const lines: string[] = [];
  let used = 0, long = false;
  for (const { word, space, width } of words(text)) {
    if (lines.length && used + space + width <= room) { lines[lines.length - 1] += (space ? " " : "") + word; used += space + width; }
    else { lines.push(word); used = width; }
    long ||= width > room;
  }
  return { lines, long };
}
