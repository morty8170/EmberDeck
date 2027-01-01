// How large everything on the Gaming page is, from the box it really has: from 800 × 480 to a large screen, a flat bar, a phone upright and
// across, and a tablet, with small and large letters. The page is measured once and again only when its size changes; nothing here depends
// on a value that changes while a game runs but the number of digits. Pure: stage.test.ts.

export interface StageAsk {
  width: number; height: number;
  /** The person's text size (1: as designed). */
  text: number;
  /** Something is measured: a game runs. Else the last game waits there. */
  game: boolean;
  /** Digits of the large number, how wide one is, and how wide the widest of the words beside it is (em). */
  digits: number; digit?: number; words: number;
  /** People in the call. */
  people: number;
  /** How many parts of the PC (graphics card, processor, memory) stand on the ground, and whether each has a bar or a curve. */
  parts?: number; look?: "bars" | "graph"; /** How wide their words are, in the same order. */ needs?: readonly PartNeed[];
  /** The keys: symbols alone, and those that need their name (a voice channel). */
  squares?: number; named?: number;
  /** Without a game: how many covers there are. */
  shelf?: number;
  /** Whether there is a line at all (a device may lack the data area for it). */
  line?: boolean;
  /** Upright on the PC: what the audio island takes at the upper edge (px), and whether small values stand below the game's name. */
  over?: number; values?: boolean;
  /** How wide each small value is (em), and the 1 % low, which joins them where it has no room beside the number (`apart`). Upright, what stands at the
   * right of their first two lines: the button for the frame rate. */
  texts?: readonly number[]; low?: number; aside?: "allow";
}
/** The words of a part of the PC (em): its name, its widest facts and the shortest ones it may do with. They are those of the largest values it can
 * have, so a part stays as wide as it is while a game runs. */
export interface PartNeed { name: number; facts: number; least: number }
export interface Stage {
  /** "wide": the values and the keys beside each other; "tall": below each other. `low`: a flat screen, everything a size smaller. */
  form: "wide" | "tall"; low: boolean;
  /** `slim`: a very high, narrow screen (480 × 1920): its parts and covers get rows of their own. `apart`: beside the people there is no room for
   * words, they stand among the small values. `split`: the name stands left of the island, the switches right of it; else both stand `over` px lower. */
  slim: boolean; apart: boolean; split: boolean; over: number;
  /** `inline`: a flat screen with large letters: the unit and the words stand in one row. `aside`: the room at the right of the small values (px). */
  inline: boolean; aside: number;
  /** Heights of the rows; the picture has the rest. `covers`: of the ground without a game, what the covers have on an upright screen. */
  head: number; land: number; ground: number; covers: number;
  /** Letter sizes: the number, its unit, the words beside it, the name of a last game; the number of a part, its name, the small words. */
  mega: number; unit: number; word: number; title: number; pair: number; label: number; small: number;
  /** The parts of the PC beside each other ("cols"), two beside each other and the third as a row below them ("halves"), or each as a row ("rows"), and
   * how wide the widest of them is. Across each is only as wide as its words (`cols`), `between` apart, and the keys have the rest. */
  band: "cols" | "halves" | "rows"; part: number; cols: readonly number[]; between: number;
  /** On a flat bar the facts of a part stand beside its number, which is the larger for it. */
  facts: "below" | "beside"; /** The names stand there without their signs, for the room. */ bare: boolean;
  /** The smaller side of a key, its width and height, the width of one with a name, the room between two (`keyGap`, beside each other `keyAcross`), how wide all are together, in how many rows
   * they stand, whether the first one has a row of its own, and how far below them their line of words is. */
  key: number; keyWide: number; keyHigh: number; named: number; keyGap: number; keyAcross: number; row: number; keyRows: 1 | 2; lead: boolean; note: number; /** How wide each column of them is. */ tracks: readonly number[];
  /** The faces: their size, the room between them and how many show (the others behind "+N"). */
  face: number; gap: number; shown: number;
  /** Up to which part of the width the picture has to stay dark, because words lie on it (0 to 1); upright without a game: of the height, from below. */
  dark: number;
  /** The room at the sides. */
  side: number;
}
const within = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
/** In how many lines words of these widths stand, one after the other with a room behind each. `beside`: what stands at the right of the first two. */
export function linesOf(widths: readonly number[], room: number, gap: number, beside = 0): number {
  let lines = 1, used = 0;
  for (const width of widths) {
    if (used && used + width + gap > room - (lines < 3 ? beside : 0)) { lines++; used = 0; }
    // (Too wide for a line of its own beside it: below it.)
    if (!used && beside && lines < 3 && width + gap > room - beside) lines = 3;
    used += width + gap;
  }
  return lines;
}
/** How high a digit of the large number is (em). */
const TALL = .74;
/** The room between two faces, as a share of one. */
const APART = .2;
/** "100 %" in the letters of a part's number (em); how high that number stands; lines of a part's name and of small words (em). */
const FULL = 2.12, NUMBER = 1.02, NAME = 1.2, WORDS = 1.3;
/** The sign before a part's name with its gap (em). */
const SIGN = 1.95;
/** The facts of the graphics card, "71 °C · 8,5 von 12 GB" (em). */
const FACTS = 10.4;
/** Graphics card, processor and memory in German, "88 °C · 24,0 von 24 GB" with the sign of a hot part (em). */
const NEEDS: readonly PartNeed[] = [{ name: 5.4, facts: 12.2, least: 8.6 }, { name: 4.7, facts: 9.4, least: 4.2 }, { name: 2.2, facts: 7.8, least: 3.4 }];
/** How many times wider than high a key may get; a finger's width (px); the letters of a key's name (em of a part's name) and how many of them stand
 * in one line (em). */
const BROAD = 2.2, FINGER = 48, CALLED = .86, LETTERS = 6.2;

/** As many faces as have room, as large as they may be; who does not fit is behind "+N". */
function faces(people: number, room: number, least: number, most: number): Pick<Stage, "face" | "gap" | "shown"> {
  if (!people) return { face: 0, gap: 0, shown: 0 };
  const size = Math.min(most, room / (people * (1 + APART) - APART));
  if (size >= least) return { face: size, gap: size * APART, shown: people };
  return { face: least, gap: least * APART, shown: Math.max(1, Math.floor((room + least * APART) / (least * (1 + APART))) - 1) };
}
export interface KeyAsk { /** The room for all keys, px. */ width: number; high: number; squares: number; named: number; /** What a name needs, px. */ need?: number; broad?: number; /** How high a single one gets at most. */ most?: number }
export type KeyGrid = Pick<Stage, "key" | "keyWide" | "keyHigh" | "named" | "keyGap" | "keyAcross" | "row" | "keyRows" | "lead" | "tracks">;
/** The keys fill their room: in one row, or in two where that makes the smaller side of each larger. All of a row are equally wide; only where a name
 * would not fit into that, it takes from the others what it needs. With an odd number in two rows the first key has the upper one. */
export function keyGrid({ width, high, squares, named, need = 0, broad = BROAD, most = Infinity }: KeyAsk): KeyGrid {
  const count = squares + named;
  const of = (keyRows: 1 | 2): KeyGrid => {
    const cols = Math.max(1, Math.ceil(count / keyRows)), keyGap = within(6, Math.min(width / cols, high / keyRows) * .1, 12), keyHigh = Math.min(most, (high - (keyRows - 1) * keyGap) / keyRows), free = width - (cols - 1) * keyGap, even = Math.min(free / cols, keyHigh * broad);
    const own = keyRows === 1 && named && squares && even < need ? Math.max(even, Math.min(need, (free - squares * FINGER) / named)) : even, keyWide = own > even ? Math.min(even, (free - named * own) / squares) : even;
    const tracks = Array.from({ length: cols }, (_, i) => own > even && i >= squares ? own : keyWide);
    return { key: Math.min(keyWide, keyHigh), keyWide, keyHigh, named: own, keyGap, keyAcross: keyGap, row: tracks.reduce((sum, track) => sum + track, (cols - 1) * keyGap), keyRows, lead: keyRows === 2 && count % 2 === 1, tracks };
  };
  const one = of(1), two = of(2);
  return count > 1 && two.key > one.key + .5 ? two : one;
}

export function stagePlan({ width: w, height: h, text, game, digits, digit = .555, words, people, parts = 3, look, needs = NEEDS, squares = 4, named = 0, shelf = 0, line = true, over = 0, values = true, texts = [], low: lowText = 0, aside }: StageAsk): Stage {
  const form = w >= h * 1.08 ? "wide" : "tall", grown = Math.max(1, .5 + .5 * text), own = needs.slice(0, parts), called = Math.max(0, ...own.map(({ name }) => name));
  if (form === "wide") {
    const low = h < 470, flat = h < 350, side = within(16, w * .024, 44), top = flat ? 34 : low ? 52 : within(58, h * .11, 92);
    // (The ground grows with the letters, on a flat screen less: there the large number needs the room.)
    const full = Math.max(118 * Math.max(.94, low ? .7 + .3 * text : .3 + .7 * text), Math.min(h * .265, 262)), label1 = within(15, (game ? full : within(low ? 140 : 180, h * .39, 360)) * .109, 26), small1 = within(13, (game ? full : within(low ? 140 : 180, h * .39, 360)) * .0925, 21), small = small1 * Math.min(1.15, grown);
    // (Without the parts of the PC the ground is as high as keys need that fill its width.)
    const inner = w - side * 1.72, ground = !game ? within(low ? 140 : 180, h * .39, 360) : parts ? full : within(Math.min(full, 64 + small * WORDS + 46), inner / Math.max(1, squares + named) / BROAD + small * WORDS + 40, full), land = !game ? 0 : !line ? 22 : within(flat ? 56 : 66, h * (low ? .19 : .254), 262);
    // (The name and the small values below it: gaming.css .gm-title. A second line of them gets its room.)
    const tiny = Math.max(12.5, small * .86), name = low ? within(16, 19 * text, 24) : within(18, top * .39 * text, 38), said = game && values && !flat && texts.length ? linesOf(texts.map((width) => width * tiny), w / 2 - 70 - side, tiny * 1.1) : 0;
    const head = said > 1 ? Math.max(top, name * 1.3 + said * tiny * 1.35 + 10) : top;
    const row = h - head - ground - land, unit = within(22, h * .0635, 60) * (low ? 1.05 : 1), word = within(16, h * .0346, 32) * Math.min(1.2, grown) * (low ? 1.2 : 1);
    // Beside the number stand its unit and the 1 % low, then the people.
    // (The number may reach a little into the head, as far as its two lines leave room: larger letters need it themselves.)
    const high = row + (low && !flat && said < 2 ? 18 - Math.max(0, name * 1.3 + tiny * 1.35 - 42) * 1.6 : 0) - h * .035, inline = high < unit * 1.15 + word * 1.3, beside = (inline ? unit * 2.1 + word * (words + .2) + 16 : Math.max(unit * 2.1, word * (words + .2))) + 24, room = Math.max(60, w - side * 2 - 24);
    const mega = Math.min(high / TALL, h * (w > h * 3.4 ? .4 : .34), ((inline ? room - Math.min(people, 4) * 34 * (1 + APART) : room * (people ? .62 : 1)) - beside) / (digits * digit));
    const taken = side + mega * digits * digit + beside, least = low ? 34 : 44, most = within(48, h * .124, 104), crowd = faces(people, game ? w - taken - side - 20 : w * .52, least, most);
    // Each part is as wide as its words need; the keys have all the rest, from the line of the names down to that of the facts, where their own words
    // stand. Where that leaves them too little the facts get shorter, then the names lose their signs, at last both get smaller.
    const air = ground * .038, bar = look === "bars" ? 5 + air : 0, calm = within(16, w * .027, 44), finger = flat ? 44 : FINGER, long = w > h * 3.4, broad = long ? parts ? 3.2 : 4 : [2.6, 2.4][parts] ?? BROAD;
    const band = (facts: Stage["facts"], curve = .7, short = false, bare = false, scale = 1) => {
      const label = label1 * Math.min(1.15, grown) * scale, free = ground * .86 - label * NAME - air - bar, pair = facts === "beside" ? Math.min(ground * .62, free / NUMBER) : Math.max(26, Math.min(ground * .46, (free - small * WORDS - air) / NUMBER) * scale * (look === "graph" && curve < .7 ? .9 : 1));
      const number = pair * FULL + (look === "graph" ? facts === "beside" ? 102 : 12 + pair * curve : 0), cols = own.map((need) => Math.max(label * (need.name + (bare ? .05 : SIGN)), facts === "beside" ? number + 18 + small * need.facts : Math.max(number, small * (short ? need.least : need.facts))));
      const high = !parts ? ground * .86 - small * WORDS - air : label * NAME + air + pair * NUMBER + bar - (facts === "beside" ? small * WORDS + 5 : 0), room = { width: inner - cols.reduce((sum, col) => sum + col + calm, 0), high, broad }, grid = keyGrid({ ...room, squares, named, need: label * CALLED * LETTERS + 14 });
      return { label, pair, cols, facts, bare, grid, usual: keyGrid({ ...room, squares: 4, named: 0 }), note: facts === "beside" ? 5 : air };
    };
    type Band = ReturnType<typeof band>;
    // (Measured with four keys, so the values stay where they are when a call begins or ends.)
    const good = ({ usual }: Band, side: number) => usual.key >= side, flatBand = low && parts ? band("beside") : null;
    let got = flatBand && flatBand.usual.keyWide >= Math.max(84, flatBand.usual.keyHigh * 1.15) ? flatBand : band("below");
    if (look === "graph" && got.facts === "below" && !good(got, 96)) got = band("below", .4);
    if (got.facts === "below" && !good(got, 58)) got = band("below", .4, true);
    if (!good(got, finger + 4)) got = band("below", .4, true, true);
    for (let scale = .95; Math.min(got.usual.key, got.grid.key) < finger && scale > .6; scale -= .05) got = band("below", .4, true, true, scale);
    // (Without a game the keys stand beside the covers, as high as they are; what few covers leave free beside them is the keys' as well.)
    const tall = ground * .82, tiles = shelf && (shelf * 2 / 3 + .52) * tall + shelf * within(8, tall * .03, 14), column = within(150, w * (low ? .23 : .185), 330), free = tiles ? inner - within(12, w * .016, 28) - column - tiles : 0;
    // (A microphone that is alone there does not get the whole of a large room.)
    const wider = column + (free > shelf * 16 ? free - shelf * 8 : 0), idle = !game && keyGrid({ width: squares + named > 1 || long ? wider : Math.max(column, Math.min(wider, tall * 1.5)), high: tall - Math.max(13, small * .84) * WORDS - 6, squares, named, need: small * LETTERS + 14, broad: long ? 3.2 : 3 }), keys = idle || got.grid;
    // What keys as broad as they may be do not take goes between the blocks: between the parts, on a long flat bar between the keys as well.
    const spare = idle ? 0 : Math.max(0, inner - got.cols.reduce((sum, col) => sum + col + calm, 0) - keys.row), holes = parts + (long ? keys.tracks.length - 1 : 0), rest = holes ? spare / holes : 0;
    if (long && rest) { keys.keyAcross += rest; keys.row += rest * (keys.tracks.length - 1); }
    return { form, low, slim: false, apart: false, split: false, over: 0, inline, aside: 0, side, head, land, ground, covers: ground, mega: Math.max(32, mega), unit, word, title: within(30, h * .132, 124), pair: got.pair, label: got.label, small, band: "cols", part: Math.max(0, ...got.cols), cols: got.cols, between: calm + rest, facts: got.facts, bare: got.bare, ...keys, note: idle ? 6 : got.note, ...crowd, dark: within(.3, taken / w, .94) };
  }
  // Upright: the number over its unit, the words, the line, the values and the keys below each other.
  const slim = h > w * 2.6, u = Math.sqrt(within(.8, w / 369, 2.4)), side = within(14, w * .049, 40), low = h < 560, unit = within(20, w * .076, 44), word = within(16, w * .054, 30) * Math.min(1.12, grown);
  const label = within(15, w * (slim ? .054 : .046), 26) * Math.min(1.12, grown), small = within(13.5, w * (slim ? .044 : .041), 21) * Math.min(1.12, grown), split = over > 0 && w < 700, above = split ? 0 : over;
  // Three parts beside each other only where the graphics card's facts stay whole; else two halves with the third as a row below them.
  const inner = w - side * 2, third = (inner - 28) / 3, band = slim || parts < 2 ? "rows" : parts > 2 && third < small * FACTS ? "halves" : "cols", part = band === "rows" ? inner : band === "halves" ? (inner - 14) / 2 : (inner - (parts - 1) * 14) / parts;
  // (In a row the number stands beside the name.)
  const bar = look === "bars" ? slim ? 17 : 11 : 0, pair = Math.max(30, Math.min(w * (slim ? .24 : low ? .12 : band === "halves" ? .135 : .15), slim ? 120 : 84, band === "rows" ? (part - label * called - 18 - (look === "graph" ? part * .24 + 12 : 0)) / FULL : part / (look === "graph" ? 2.7 : FULL)));
  const column = label * NAME + pair * NUMBER + small * WORDS + 12 + bar, flatPart = Math.max(pair * NUMBER, label * NAME + small * WORDS + 5) + bar;
  // (With the room between them and the keys: gaming.css.)
  const block = !parts ? 0 : (band === "rows" ? 18 : 14) + (band === "cols" ? column : band === "halves" ? column + 14 + flatPart : parts * flatPart + (parts - 1) * 18);
  // The name, and below it the small values; above them the island, where it does not stand between the name and the switches.
  // The people beside the unit; with the words between them only where four of them still have room.
  const free = w - side * 2 - unit * 2.1 - 18, beside = free - word * (words + .2) - 14, apart = people > 0 && beside < (Math.min(people, 4) * (1 + APART) - APART) * 46 * u;
  const font = Math.max(12.5, small * .86), taken = aside === "allow" && split ? 196 : 0, lines = values ? linesOf([...(apart && lowText ? [lowText] : []), ...texts].map((width) => width * font), w - side * 2, font * 1.1, taken) : 0;
  const head = game ? above + 14 + word * 1.62 + (values ? small * 1.35 + 6 + (lines - 1) * font * 1.35 : 8) : 0;
  // The covers have what a cover needs; on a very high screen two rows of three.
  const covers = slim ? 2 * ((w - side * 2 - 28) / 3 * 1.5) + 14 : within(140, h * .27, 380);
  const land = !game ? 0 : !line ? 22 : within(64, h * .13, slim ? 270 : 190);
  // The keys: as high as they are wide where the page is high enough for it, without taking from the number. (It counts as with a call and two lines of
  // small values, so they stay as they are when a call begins.)
  const least = within(52, h * .1, 104) * Math.min(1.1, grown), spare = h - (above + 14 + word * 1.62 + small * 1.35 + 6 + font * 1.35) - land - block - least - small * WORDS - 31 - Math.max(unit * 1.2 + Math.max(unit * 1.3, word * 1.3) + 6, 46 * u + 10) - w * (slim ? .56 : .41) * TALL;
  const high = within(least, least + spare * .45, slim ? 310 : Math.min((inner - 30) / 4, 170)), keys = keyGrid({ width: inner, high, squares, named, need: label * CALLED * LETTERS + 14, broad: 9, most: squares + named > 1 ? 170 : 112 }), below = keys.keyRows * (keys.keyHigh + keys.keyGap) - keys.keyGap + 5 + small * WORDS + 26;
  const ground = game ? block + below : covers + 14 + below;
  // (The unit with the words, and the room above and below them: gaming.css .gm-number.)
  const row = h - head - ground - land, under = Math.max(unit * 1.2 + Math.max(unit * 1.3, word * 1.3) + (lines > 1 ? 6 : 0), people ? 46 * u + 10 : 0);
  const mega = Math.min((row - under) / TALL, w * (slim ? .56 : .41), (w - side * 2) / (digits * digit));
  const title = within(30, w * .128, 76), crowd = faces(people, !game ? w - side * 2 : apart ? free : beside, 40, 46 * u);
  return { form, low, slim, apart, split, over: above, inline: false, aside: taken, side, head, land, ground, covers, mega: Math.max(48, mega), unit, word, title, pair, label, small, band, part, cols: [], between: 14, facts: "below", bare: part - (band === "rows" ? pair * FULL + 16 : 0) < label * (called + SIGN), ...keys, note: 5, ...crowd, dark: game ? within(.5, (side + mega * digits * digit) / w, .96) : within(.58, (ground + crowd.face + 34 + within(52, title * 1.3, 84) + title * 2.1) / h - .1, .9) };
}
