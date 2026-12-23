import type { CSSProperties } from "react";

// Mean widths of the interface font, semibold, in em.
const thin = /[ijlI.,:;'’|·\s]/, slim = /[tfr!()/-]/, wide = /[mwMW%@&—…]/, capital = /\p{Lu}/u;
const width = (text: string) => [...text].reduce((sum, c) => sum + (thin.test(c) ? .29 : slim.test(c) ? .4 : wide.test(c) ? .92 : capital.test(c) ? .71 : .59), 0);

/** Room a button's name needs, in em of its text. A longer name may take two lines, broken at a space; `lines` says so
 *  for a name of any length. */
export function nameWidth(name: string, lines = name.length <= 12 ? 1 : 2): number {
  const words = name.split(" ");
  if (lines < 2 || words.length < 2) return width(name);
  return Math.min(...words.slice(1).map((_, i) => Math.max(width(words.slice(0, i + 1).join(" ")), width(words.slice(i + 1).join(" ")))));
}

/** Style of an `.even-row` (styles/panels.css): the buttons of one choice are equally wide and stand in one row while
 *  every name fits its share. Otherwise two or three stand below each other, four in pairs, more with `columns` a row
 *  (default: half of them). So the last one is never wider than the others. */
export function evenRow(names: readonly string[], columns?: number): CSSProperties {
  const n = Math.max(1, names.length), half = Math.ceil(n / 2);
  // A second row of one button looks lost: then half of them a row.
  const second = n < 4 ? 1 : n === 4 || !columns || columns >= n || n % columns === 1 ? half : columns;
  return { "--even": Math.max(1, ...names.map((name) => nameWidth(name))).toFixed(2), "--even-n": n, "--even-second": second } as CSSProperties;
}
