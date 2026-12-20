// The word clock: EmberDeck's own letter grids (German and English, 12 × 9 letters, every word in reading order) and
// which words light up for a time, in steps of five minutes; the minutes in between are dots below the grid.
// German as usually said ("fünf nach halb drei"), optionally the regional "viertel drei" (2:15) and "dreiviertel drei"
// (2:45). Pure; the tests check every step of twelve hours in both languages.

export type WordKey =
  | "it" | "is" | "m5" | "m10" | "m15" | "m20" | "pre45" | "half" | "past" | "to" | "oclock" | "h1u"
  | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "h7" | "h8" | "h9" | "h10" | "h11" | "h12";

export interface WordGrid {
  rows: readonly string[];
  /** Each word: row, first column, number of letters. */
  words: Partial<Record<WordKey, readonly [number, number, number]>>;
}

/** German: "ES IST … UHR". `pre45` is the DREI of DREIVIERTEL, `h1u` the EIN of "EIN UHR". */
export const germanGrid: WordGrid = {
  rows: [
    "ESAISTPZEHNK",
    "ZWANZIGTFÜNF",
    "UDREIVIERTEL",
    "NACHMVORHALB",
    "ZWEIEINSVIER",
    "DREISECHSELF",
    "ACHTZEHNFÜNF",
    "SIEBENZWÖLFP",
    "NEUNKUHRDGAX",
  ],
  words: {
    it: [0, 0, 2], is: [0, 3, 3], m10: [0, 7, 4], m20: [1, 0, 7], m5: [1, 8, 4], pre45: [2, 1, 4], m15: [2, 5, 7],
    past: [3, 0, 4], to: [3, 5, 3], half: [3, 8, 4],
    h2: [4, 0, 4], h1: [4, 4, 4], h1u: [4, 4, 3], h4: [4, 8, 4], h3: [5, 0, 4], h6: [5, 4, 5], h11: [5, 9, 3],
    h8: [6, 0, 4], h10: [6, 4, 4], h5: [6, 8, 4], h7: [7, 0, 6], h12: [7, 6, 5], h9: [8, 0, 4], oclock: [8, 5, 3],
  },
};

/** English: "IT IS … O'CLOCK" (the grid writes OCLOCK). */
export const englishGrid: WordGrid = {
  rows: [
    "ITEISMTWENTY",
    "FIVERTENHALF",
    "QUARTERCPAST",
    "TOONETWOFOUR",
    "THREEFIVESIX",
    "SEVENEIGHTLM",
    "NINEKTENBDJQ",
    "ELEVENTWELVE",
    "XOCLOCKMBKAD",
  ],
  words: {
    it: [0, 0, 2], is: [0, 3, 2], m20: [0, 6, 6], m5: [1, 0, 4], m10: [1, 5, 3], half: [1, 8, 4], m15: [2, 0, 7], past: [2, 8, 4],
    to: [3, 0, 2], h1: [3, 2, 3], h2: [3, 5, 3], h4: [3, 8, 4], h3: [4, 0, 5], h5: [4, 5, 4], h6: [4, 9, 3],
    h7: [5, 0, 5], h8: [5, 5, 5], h9: [6, 0, 4], h10: [6, 5, 3], h11: [7, 0, 6], h12: [7, 6, 6], oclock: [8, 1, 6],
  },
};

export const wordGrid = (lang: "de" | "en") => (lang === "de" ? germanGrid : englishGrid);
const hourKey = (h: number) => `h${((h + 11) % 12) + 1}` as WordKey;

/** The words for a time (hours 0-23, minutes 0-59; the minutes are rounded down to five), in reading order. */
export function wordsFor(h24: number, minute: number, lang: "de" | "en", regional = false): WordKey[] {
  const step = Math.floor(minute / 5) * 5;
  const hour = hourKey(h24), next = hourKey(h24 + 1);
  if (lang === "en") {
    const parts: Record<number, WordKey[]> = {
      0: [hour, "oclock"], 5: ["m5", "past", hour], 10: ["m10", "past", hour], 15: ["m15", "past", hour], 20: ["m20", "past", hour],
      25: ["m20", "m5", "past", hour], 30: ["half", "past", hour], 35: ["m20", "m5", "to", next], 40: ["m20", "to", next],
      45: ["m15", "to", next], 50: ["m10", "to", next], 55: ["m5", "to", next],
    };
    return ["it", "is", ...parts[step]];
  }
  const parts: Record<number, WordKey[]> = {
    // "EIN UHR", but "FÜNF NACH EINS".
    0: [hour === "h1" ? "h1u" : hour, "oclock"], 5: ["m5", "past", hour], 10: ["m10", "past", hour],
    15: regional ? ["m15", next] : ["m15", "past", hour], 20: ["m20", "past", hour], 25: ["m5", "to", "half", next],
    30: ["half", next], 35: ["m5", "past", "half", next], 40: ["m20", "to", next],
    45: regional ? ["pre45", "m15", next] : ["m15", "to", next], 50: ["m10", "to", next], 55: ["m5", "to", next],
  };
  return ["it", "is", ...parts[step]];
}

/** The minute dots that are lit below the grid (0-4). */
export const minuteDots = (minute: number) => minute % 5;

/** Cell numbers (row × columns + column) of the words, as the grid lights them. */
export function litCells(grid: WordGrid, keys: readonly WordKey[]): Set<number> {
  const columns = grid.rows[0].length, cells = new Set<number>();
  for (const key of keys) {
    const at = grid.words[key];
    if (!at) continue;
    for (let i = 0; i < at[2]; i++) cells.add(at[0] * columns + at[1] + i);
  }
  return cells;
}

/** The words as a sentence ("ES IST FÜNF NACH HALB DREI"; DREIVIERTEL as one word), from the grid's letters. */
export function sentence(grid: WordGrid, keys: readonly WordKey[]): string {
  const word = (key: WordKey) => { const [row, col, len] = grid.words[key]!; return grid.rows[row].slice(col, col + len); };
  return keys.map((key, i) => word(key) + (i === keys.length - 1 || (key === "pre45" && keys[i + 1] === "m15") ? "" : " ")).join("");
}
