// The Discord card on the PC (DiscordPanel.tsx, design/panelCards.css): where its head line, its middle – the people of a
// call or the channels to join – and its switches stand, and how large they are. Nothing scrolls: channels stand in whole
// rows, the last place leads to all of them. Sizes in CSS px at the normal text size. Pure: no page, tested in
// discordDeck.test.ts.
import { linesOf } from "../textWidth";

export type DeckState = "call" | "idle" | "setup";
/** The card's content box; `finger`: the least height of a button (44 px of the screen). */
export interface DeckRoom { width: number; height: number; finger: number }
export interface KeyPlan { width: number; height: number; icon: number; font: number; words: "below" | "beside" | null }
export interface DeckPlan {
  /** "stack": one below the other; "row": beside each other on a long flat card; "line": the channels beside the switches. */
  look: "stack" | "row" | "line";
  gap: number;
  /** The head line: its width in a row, its picture, the letters of the name and of the line below it (`inline`: behind it).
   * No name: no room for it. */
  head: number; face: number; name: number; note: number; inline: boolean;
  /** The room for people, channels or a message, null: none. `box`: its margins inside a frame, 0: no frame. */
  middle: { width: number; height: number } | null; box: number;
  /** The switches, `cols` beside each other. */
  keys: KeyPlan & { cols: number; space: number };
}
/** The width of a text in em (textWidth.ts). */
type Measure = (text: string) => number;

const NAME = 1.22, NOTE = 1.25, WORDS = 1.2, SPACE = 8;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));

/** A switch of this size: the word below its symbol (in two lines where one is too narrow), beside it, or the symbol alone. */
function key(width: number, height: number, words: readonly string[], em: Measure): KeyPlan {
  const widest = Math.max(...words.map(em));
  if (height >= 58) {
    const icon = clamp(20, .34 * height, 32), room = width - 12, most = clamp(13, .235 * height, 18), one = Math.min(most, room / widest);
    if (one >= 13) return { width, height, icon, font: one, words: "below" };
    for (let font = most; font >= 13; font -= .5) if (words.every((word) => linesOf(word, room / font, em) <= 2))
      return { width, height: Math.max(height, icon + 2 * WORDS * font + 16), icon, font, words: "below" };
  }
  const icon = clamp(18, .4 * height, 24), room = width - 18 - icon, font = Math.min(clamp(13, .3 * height, 16), room / widest);
  const two = height >= 2 * WORDS * 13 + 8 && words.every((word) => linesOf(word, room / 13, em) <= 2);
  return { width, height, icon, font: Math.max(13, font), words: font >= 13 || two ? "beside" : null };
}

/** `words`: what stands on the switches; before the connection is set up they are the two buttons for that. */
export function discordDeck({ width: W, height: H, finger }: DeckRoom, state: DeckState, words: readonly string[], em: Measure): DeckPlan {
  if (!W || !H) return discordDeck({ width: 460, height: 339, finger }, state, words, em);
  const n = words.length, setup = state === "setup", widest = Math.max(...words.map(em));

  if (W >= 700 && W >= 6.4 * H && H >= finger + 12) {
    const gap = clamp(14, .02 * W, 32), head = Math.min(.24 * W, 360);
    const each = setup ? Math.min(.2 * W, widest * 15 + 56) : clamp(1.25 * finger, Math.min(.08 * W, .95 * H), 128);
    const keys = key(each, Math.min(H, clamp(finger, (setup ? .4 : .64) * H, setup ? 64 : 100)), words, em);
    const name = clamp(15, .17 * H, 34);
    return { look: "row", gap, head, face: Math.min(.5 * H, 84), name, note: clamp(13, .6 * name, 20), inline: false, box: 0,
      middle: { width: W - head - n * each - (n - 1) * SPACE - 2 * gap, height: H }, keys: { ...keys, height: Math.min(H, keys.height), cols: n, space: SPACE } };
  }

  const gap = clamp(6, .035 * H, 14), tall = H >= 300, cols = setup && W < 2 * (widest * 14 + 50) + SPACE ? 1 : n, rows = n / cols;
  const width = (W - (cols - 1) * SPACE) / cols;
  const switches = (height: number) => ({ ...key(width, height, words, em), cols, space: SPACE });
  let keys = switches(setup ? clamp(finger, .15 * H, 57) : tall ? clamp(60, .17 * H, 96) : clamp(finger, .22 * H, 57));
  const below = () => H - rows * (keys.height + SPACE) + SPACE - gap;
  const most = tall ? clamp(48, .15 * H, 80) : clamp(32, .17 * H, 46), name = tall ? clamp(17, Math.min(.078 * H, .058 * W), 40) : clamp(15, Math.min(.082 * H, .05 * W), 22);
  // On a narrow card a smaller picture, for the words beside it.
  const face = Math.min(most, Math.max(36, .4 * W - 30));
  const note = clamp(13, .6 * name, 22), high = Math.max(most, NAME * name + NOTE * note + 2), least = state === "call" ? 36 : setup ? 0 : finger;
  const stack = { look: "stack" as const, gap, head: W, face, name, note, inline: false };
  if (H >= 150 && below() - high - gap >= least) {
    const box = state === "call" && H >= 200 ? clamp(6, .03 * H, 16) : 0;
    return { ...stack, box, middle: { width: W - 2 * box, height: below() - high - gap - 2 * box }, keys };
  }
  // Low cards: in a call its name and who speaks in one line above the people; without one the channels and the switches.
  const none = { face: 0, name: 0, note: 0, box: 0 };
  if (state === "call") {
    const line = clamp(14, .115 * H, 17), rest = below() - NAME * line, close = H - finger - NAME * 13;
    // On the lowest card the name stands close above switches as low as a finger allows: it is the way to the servers in a
    // call. Without room even for that the switches are the card (and DiscordPanel.tsx gives them one more, for that way).
    if (rest < 0 && close >= 2) return { ...stack, ...none, gap: Math.min(gap, close), name: 13, note: 13, inline: true, middle: null, keys: switches(finger) };
    if (rest < 0) return { ...stack, ...none, middle: null, keys: switches(Math.min(H, clamp(finger, H, 57))) };
    const middle = rest - gap >= least ? { width: W, height: rest - gap } : null;
    if (!middle) keys = switches(Math.min(H - gap - NAME * line, 57));
    return { ...stack, ...none, name: line, note: 13, inline: true, middle, keys };
  }
  keys = switches(clamp(finger, (H - gap) / (rows + 1) - (rows - 1) * SPACE / 2, 57));
  if (below() >= (setup ? 0 : finger)) return { ...stack, ...none, middle: setup && below() < 20 ? null : { width: W, height: below() }, keys };
  // Not even two rows: the way to the channels stands beside the switches.
  const one = Math.min(H, clamp(finger, H, 57));
  if (setup) return { ...stack, ...none, middle: null, keys: { ...key(W, one, words.slice(0, 1), em), cols: 1, space: SPACE } };
  return { ...stack, ...none, look: "line", middle: { width: W - n * (finger + SPACE), height: one }, keys: { width: finger, height: one, icon: clamp(18, .4 * one, 24), font: 13, words: null, cols: n, space: SPACE } };
}

/** The „›“ behind the call's name, where the card opens the Discord window (widgets/InfoCover.tsx). */
export const CUE = 14;
/** Who speaks, behind the call's name in one line of `width`: the names alone where `words` ("Speaking: …") would cut them. */
export function speakerLine(width: number, { name, note }: Pick<DeckPlan, "name" | "note">, call: string, words: string, names: string, em: Measure): string {
  return names && 1.02 * (em(call) * name + em(words) * note) + 10 > width ? names : words;
}

/** What stands in the middle before the connection is set up: in the largest letters it is whole in, else in the most lines. */
export function deckMessage({ width, height }: { width: number; height: number }, text: string, em: Measure): { font: number; lines: number } {
  const lines = (font: number) => Math.max(1, Math.floor(height / (1.3 * font + .1)));
  let font = 15;
  while (font > 13 && linesOf(text, width / font, em) > lines(font)) font -= .5;
  return { font, lines: lines(font) };
}

/** The channels to join, then the way to all of them in the last place, which is as wide as its row has room left. */
export interface ChannelPlan {
  cols: number; rows: number; high: number; font: number; shown: number;
  /** Columns the last place takes. */
  last: number;
  /** The most lines of a channel's name, and whether its server's name stands below it. */
  lines: 1 | 2; server: boolean;
  /** What the last place says, null: its symbol alone. */
  pick: { text: string; font: number } | null;
  /** Above the channels: that nobody talks, the letters of the label and of the line. */
  head: { label: number; line: number } | null;
}
const TILE = 108, BETWEEN = 6;
/** What a tile has beside its name: its margins and the space after the picture, and the picture in its letters. */
const BESIDE = 24, PICTURE = 1.3;
/** A longer word (in em) may break inside: no tile is made wide enough for it. */
const LONG = 9;
/** The way to all channels with the number of those without a place, in the letters of the names or smaller ones; the number
 * goes first where the words have no room. */
function pickWords(wide: number, high: number, font: number, texts: readonly string[], em: Measure): ChannelPlan["pick"] {
  for (const text of texts) for (let size = font; size >= 13; size -= .5)
    if (linesOf(text, (wide - BESIDE) / size - PICTURE, em) <= (high < 2 * WORDS * size + 10 ? 1 : 2)) return { text, font: size };
  return null;
}
/** As many channels as have room in whole rows of buttons at least `finger` px high, none broken inside a word; then the ones
 * that show most names whole, then large ones in large letters, in one line if they can. */
function tiles(width: number, height: number, most: number, names: readonly string[], finger: number, em: Measure): Omit<ChannelPlan, "pick"> {
  const n = names.length;
  let best: Omit<ChannelPlan, "pick"> = { cols: 1, rows: 1, high: Math.min(most, height), font: 13, shown: 0, last: 1, lines: 1, server: false, head: null }, says = -1;
  for (let cols = 1; cols <= n + 1 && (cols === 1 || (width + BETWEEN) / cols - BETWEEN >= TILE); cols++) for (let rows = 1; (height + BETWEEN) / rows - BETWEEN >= finger; rows++) {
    const shown = Math.min(n, cols * rows - 1), wide = (width + BETWEEN) / cols - BETWEEN, last = cols * rows - shown;
    // A row that would stay empty.
    if (last > cols) break;
    const high = Math.min(most, (height + BETWEEN) / rows - BETWEEN), own = names.slice(0, shown), longest = Math.max(1, ...own.map(em));
    const font = Math.max(13, Math.min(clamp(13, 8.5 + .125 * high, 20), (wide - BESIDE) / (longest + PICTURE))), room = (wide - BESIDE) / font - PICTURE;
    if (cols > 1 && own.some((name) => name.split(" ").some((word) => em(word) > room + .01 && em(word) < LONG))) continue;
    const lines = longest <= room + .01 || high < 2 * WORDS * font + 10 ? 1 : 2, whole = own.filter((name) => linesOf(name, room + .01, em) <= lines).length;
    const say = shown * 1e4 + whole * 1e2 + high * Math.min(wide, 3 * high) / 1e3 + 2 * font - 8 * (lines - 1) - last;
    if (say > says) { says = say; best = { cols, rows, high, font, shown, last, lines, server: lines === 1 && high >= 62, head: null }; }
  }
  return best;
}
/** `pick`: the words of the way to all of them. */
export function channelTiles({ width, height }: { width: number; height: number }, names: readonly string[], finger: number, em: Measure, pick: string): ChannelPlan {
  const most = clamp(64, .42 * height, 96), plain = tiles(width, height, most, names, finger, em);
  // On a high card the line that nobody talks stands above them, where it takes no channel's place.
  const label = clamp(13, .04 * height, 17), line = clamp(17, .062 * height, 30), left = height - (NOTE * label + WORDS * line + 13);
  const below = left >= 2 * finger + BETWEEN ? tiles(width, left, most, names, finger, em) : null;
  const plan = below && below.shown === plain.shown ? { ...below, head: { label, line } } : plain, rest = names.length - plan.shown;
  const wide = plan.last * ((width + BETWEEN) / plan.cols) - BETWEEN;
  return { ...plan, pick: pickWords(wide, plan.high, plan.font, rest ? [`${pick} +${rest}`, pick] : [pick], em) };
}
