// How the PC's notifications card (NoticesPanel.tsx) uses its size: how many messages, in how many columns, and how much of
// each. Its first three come before anything else, then the text's second line and the source, then more messages, the whole
// of a long title and further lines of the text. Pure: CSS px at the normal text size, tested in noticePlan.test.ts.

export interface NoticePlan {
  /** Messages shown, all of them whole, `rows` in each of `across` columns. */
  shown: number; across: number; rows: number;
  title: number; text: number;
  /** The most lines of a title. */
  titleLines: 1 | 2;
  /** Size of the source line, 0: left out. */
  source: number;
  /** The most lines of a message's text. */
  lines: number;
  gap: number;
}
/** Height of a line against its letters and the room between a message's lines, as in design/panelCards.css. */
const line = 1.28, near = 2;
/** Between two columns. */
export const noticeColumnGap = 36;
/** The dot before a message with the room after it. */
const dot = 19;
const tight = 8;
const between = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));
interface Look { title: number; lines: number; source: boolean }

/** `titles`: the width of every message's title in em. `smallest`: the 12 px no letter goes below, in the card's own px: with small
 * letters (80 %) they are 15 of them, and the lines are higher than the card's scale says. */
export function noticePlan({ width, height }: { width: number; height: number }, titles: readonly number[], smallest = 12): NoticePlan {
  const least = Math.max(14, smallest * 13 / 12), textOf = (title: number) => Math.max(smallest, title * .85), sourceOf = (title: number) => Math.max(smallest, title * .64);
  const tall = ({ title, lines, source }: Look) => line * (title + lines * textOf(title) + (source ? sourceOf(title) : 0)) + near * smallest / 12 * (source ? 2 : 1);
  const column = (look: Look, rows: number) => rows * tall(look) + tight * (rows - 1);
  const count = titles.length, first = Math.min(count, 3);
  if (!width || !height || !count) return { shown: first, across: 1, rows: Math.max(1, first), title: 18, text: 15, titleLines: 1, source: 0, lines: 1, gap: tight };
  // The height alone says how many stand below each other: a wider card with its larger letters has not one less.
  const largest = 22.8 + between(0, (height - 300) * .02, 3.4);
  /** The largest letters with which `rows` messages fit, near the size the card would give them; none: too many. */
  const look = (rows: number): Look | undefined => {
    for (const [lines, source] of [[2, true], [1, true], [1, false]] as const) {
      const now = { title: largest, lines, source };
      while (now.title > least && column(now, rows) > height) now.title = Math.max(least, now.title - .25);
      if (column(now, rows) <= height && now.title >= largest * .88 || (rows === 1 && lines === 1 && !source)) return now;
    }
  };
  let most = first, found = look(most);
  while (!found) found = look(--most);
  while (column(found, most + 1) <= height) most++;
  const widest = Math.max(1, Math.floor((width + noticeColumnGap) / (430 + noticeColumnGap))), shown = Math.min(count, widest * most);
  // The fewest columns in which every message has its source and three lines, else those with the most of their text.
  let best: Look & { across: number; rows: number; text: number; used: number; titleLines: 1 | 2 } | undefined;
  for (let across = Math.ceil(shown / most); across <= widest; across++) {
    const wide = (width - noticeColumnGap * (across - 1)) / across, rows = Math.ceil(shown / across), now = { ...look(rows)! };
    now.title = between(least, wide * .055, now.title);
    // A title wider than its column makes its whole row one line higher; for that the letters may be a little smaller.
    const more = (title: number) => new Set(titles.slice(0, shown).flatMap((em, i) => (em * title > (wide - dot) * .98 ? [i % rows] : []))).size * line * title;
    let title = now.title;
    while (column({ ...now, title }, rows) + more(title) > height && title - .25 >= Math.max(least, largest * .88)) title -= .25;
    const whole = column({ ...now, title }, rows) + more(title) <= height, extra = whole ? more(title) : 0;
    if (whole) now.title = title;
    while (now.lines < 5 && column({ ...now, lines: now.lines + 1 }, rows) + extra <= height) now.lines++;
    const words = now.lines * wide + (now.source ? 1e5 : 0);
    if (!best || words > best.text) best = { ...now, across, rows, text: words, used: rows * tall(now) + extra, titleLines: whole ? 2 : 1 };
    if (now.source && now.lines > 2) break;
  }
  const { across, rows, title, lines, source, titleLines, used } = best!;
  return { shown, across, rows, title, text: textOf(title), titleLines, source: source ? sourceOf(title) : 0, lines, gap: between(tight, (height - used) / (rows + 1), 22) };
}
