// Where everything stands on the games card of a phone or tablet, reckoned before it is drawn (GamesDirect.tsx). Pure: px, the
// widths of texts in em as `em` measures them (on a device in the card's own font), lines as direct/lines.ts breaks them
// (never inside a word).
//
// - The library: coverWall says how many pictures a card shows, coverFace how the games of a card stand in their places: the
//   covers (2 : 3) alone, as a cover says its name itself, or with their names beside or below them – all of a card or none.
//   A game without a cover has a plate with its name, wide enough for its longest word.
// - The game being played: playingPlan gives the picture a place of its own at the right of the text or above it, where it is
//   recognised (a cover without a wide picture also in the corner, beside the name), and the text the rest. A larger card
//   never shows fewer numbers.
import { nameWidth } from "../evenRow";
import type { CardSize } from "./direct/controlStyle";
import { flow, lettersOf, type Measure } from "./direct/lines";

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Without a font to measure: the mean widths of evenRow.ts and a little more. */
const mean: Measure = (text) => nameWidth(text, 1) * 1.05;

/* ------------------------------------------------ library ------------------------------------------------ */

/** `plain`: it is known to have no cover. */
export interface GameWords { title: string; note: string; plain?: boolean }
/** How the games of a card stand in cells of one size (CSS px at text size 1): the cover's box; how wide a plate is, and
 * whether it has room for a sign above its name; the names' letters and lines; whether the line under the name (when it was
 * played) has room as a whole; how high it all is. */
export interface CoverFace { form: "bare" | "side" | "top"; cover: CardSize; plate: number; sign: boolean; letters: number; lines: number; noted: boolean; tall: number }

/** Letters of the line under a name, a line of a name, that line; what the text keeps free beside a cover and below one. */
const LETTERS = 12, NAME_LINE = 1.25, NOTE = 17, ASIDE = 16, BELOW = 8;
/** How much better a cover looks with its name. */
const NAMED = 1.3;
/** px on the screen: what a plate keeps free at both sides together; the width below which a cover needs its name beside it, and
 * the least width of such covers in several rows of one column and of more. */
const INSIDE = 8, TELLS = 50, SMALL = 42, SMALLS = 48;
/** The least letters of a name: 12 px on the screen, at a larger text size a little less than normal ones. */
const leastOf = (scale: number) => Math.max(11, Math.ceil(1200 / scale) / 100);
/** `whole`: how many of the names are; `read`: how much of the lines they need; `cut`: a word ends in "…". */
interface NameFit { size: number; lines: number; whole: number; read: number; cut: boolean }
/** The largest letters, at most `most`, at which every name stands whole in `room`; else such at which every word does; else
 * the least. Nothing where there is no room for a line. */
function nameFit(names: readonly string[], room: CardSize, most: number, least: number, lines: number, em: Measure): NameFit | null {
  let cut: NameFit | null = null;
  for (let size = Math.max(least, most); ; size = Math.max(least, size - .5)) {
    const has = Math.min(lines, Math.floor(room.height / (size * NAME_LINE) + .02));
    if (has > 0) {
      const broken = names.map((name) => flow(name, room.width / size, lettersOf(1, em))), needs = Math.max(1, ...broken.map((name) => name.lines.length)), long = broken.some((name) => name.long);
      const whole = broken.filter((name) => !name.long && name.lines.length <= has).length / Math.max(1, names.length);
      if (!long && needs <= has) return { size, lines: needs, whole: 1, read: 1, cut: false };
      if (size <= least || !long && has > 1 && size <= 13.5) cut ??= { size, lines: Math.min(has, needs), whole, read: Math.min(1, has / needs), cut: long };
    }
    if (size <= least) return cut;
  }
}
/** The longest word on the plates of these games, em. */
const plainWord = (games: readonly GameWords[], em: Measure) => Math.max(0, ...games.flatMap(({ title, plain }) => (plain ? lettersOf(1, em).words(title).map(({ width }) => width) : [])));

/** `alone`: the only game of its card always has its name in words, in larger letters; `more`: "+N", which then ends the line
 * under the name; `scale`: the text size; `em`: how wide texts are. */
export interface Faced { alone?: boolean; more?: string; scale?: number; em?: Measure }
export function coverFace({ width, height }: CardSize, games: readonly GameWords[], { alone = false, more = "", scale = 1, em = mean }: Faced = {}): CoverFace {
  // The line under a name is never drawn below 12 px on the screen (gamesDirect.css .game-note), also at a smaller text size.
  const small = Math.max(1, 1 / scale), line = NOTE * small, fine = LETTERS * small;
  const names = games.map(({ title }) => title), notes = Math.max(0, ...games.map(({ note }) => em(note))) * fine + (more ? em(more) * fine + 10 : 0), least = leastOf(scale);
  const most = alone ? between(14, Math.min(width * .09, height * .15), 26) : 15, shape = width / height * 1.5, full = Math.min(width, height / 1.5);
  // Without its name a cover fills a place that has nearly its shape.
  const cover = shape > .88 && shape < 1.14 ? { width, height } : { width: full, height: full * 1.5 }, plains = games.filter(({ plain }) => plain);
  const plate = Math.min(width, Math.max(cover.width, (plainWord(plains, em) * 12 + INSIDE) / scale)), inner = { width: plate - INSIDE / scale, height: cover.height - INSIDE / scale }, inside = nameFit(plains.map(({ title }) => title), inner, 15, 12 / scale, 3, em) ?? { size: 12 / scale, lines: 1 };
  let best: CoverFace = { form: "bare", cover, plate, sign: inner.height - inside.lines * inside.size * NAME_LINE >= 28, letters: inside.size, lines: inside.lines, noted: false, tall: cover.height };
  // Small covers and those with room for a line below them have their names. Else a cover with its name looks as good as one
  // a third as wide again without.
  let looks = alone || cover.width * scale < TELLS || height - full * 1.5 - BELOW >= least * NAME_LINE ? 0 : cover.width;
  const attempt = (form: "side" | "top", wide: number, lines: number, cut = false) => {
    const side = form === "side", tall = wide * 1.5, room = side ? { width: width - wide - ASIDE, height } : { width, height: height - tall - BELOW }, under = more ? line : 0;
    const fit = room.width >= 40 ? nameFit(names, { width: room.width, height: room.height - under }, side || alone ? most : 14, least, lines, em) : null;
    if (!fit || fit.cut && !cut) return;
    const needs = fit.lines * fit.size * NAME_LINE, noted = notes <= room.width && room.height - needs >= line, text = needs + (noted ? line : under);
    const look = wide * NAMED * (.5 + .5 * (alone ? fit.read : fit.whole)) * (fit.size < 12.5 ? .9 : 1) * (alone && side ? 1.15 : 1);
    if (look > looks) { looks = look; best = { form, cover: { width: wide, height: tall }, plate: wide, sign: true, letters: fit.size, lines: fit.lines, noted, tall: side ? Math.max(tall, text) : tall + BELOW + text }; }
  };
  const beside = Math.min(height, alone ? width * .75 : Infinity) / 1.5;
  for (const part of [1, .92, .84, .76, .68, .6]) attempt("side", beside * part, alone ? 8 : 3);
  // (As wide as they are at least in several rows: what fits there fits in any higher one, too.)
  if (height * scale > SMALL * 1.5) attempt("side", SMALL / scale, alone ? 8 : 3);
  if (alone) for (const lines of [5, 4, 3, 2, 1]) {
    const above = Math.min(width, (height - BELOW - lines * most * NAME_LINE - line) / 1.5);
    if (above >= 40) attempt("top", above, lines);
  }
  else for (const part of [1, .97, .94, .91, .88, .85, .82]) if (part === 1 || full * part >= 48) attempt("top", full * part, 3, true);
  // (A word that is wider than the card.)
  if (alone && !looks) { attempt("side", beside * .6, 3, true); attempt("top", Math.min(width, (height - BELOW - 2 * line) / 1.5), 1, true); }
  return best;
}

/** Between two pictures; "+N" with its gap on a card without a title line, and the narrowest single one that has it beside. */
const GAP = 6, MORE = 54, BESIDE = 160;
/** What a card shows: `cols` × `rows` pictures, how they stand and the space between them (px); `fill`: how much of the card's
 * height they take. */
export interface CoverWall { cols: number; rows: number; form: CoverFace["form"]; across: number; down: number; fill: number }

/** The pictures of a card of this size: as many as are still easy to tell apart, and of equal numbers the ones that are larger,
 * have their names and use its height. Which arrangements are possible depends on their places alone: so a larger card never
 * shows fewer than a smaller one. `scale`: the text size. */
export function coverWall(card: CardSize, games: readonly GameWords[], { scale = 1, em = mean }: { scale?: number; em?: Measure } = {}): CoverWall {
  const count = games.length, low = card.height <= 124, margin = card.width < 260 ? 22 : 34;
  const room = { width: card.width - (low ? 20 : margin), height: card.height - (low ? card.height < 91 ? 12 : 16 : card.height < 180 ? 44 : 62) };
  const tries: { cols: number; rows: number; shown: number; cell: CardSize; chip: boolean }[] = [];
  for (let cols = 1; cols <= Math.min(count, Math.max(1, room.width / 50)); cols++) for (let rows = 1; rows <= Math.min(Math.ceil(count / cols), low ? 1 : Math.max(1, room.height / (SMALL * 1.5))); rows++) {
    const shown = Math.min(count, cols * rows), chip = low && shown < count && (cols > 1 || room.width >= BESIDE * scale);
    const cell = { width: (room.width - (chip ? MORE : 0) + GAP) / cols - GAP, height: (room.height + GAP) / rows - GAP };
    // (A low card's margins are smaller: the next higher one has to have the room as well.) A usual word has room on a plate.
    const usual = Math.min(72, 51.5 + 2.5 * cols), least = Math.max(usual, Math.min(76, plainWord(games.slice(0, shown), em) * 12 + INSIDE));
    /** All names stand whole beside covers of this width, in letters of so many px. */
    const beside = (cover: number, letters: number) => nameFit(games.slice(0, shown).map(({ title }) => title), { width: cell.width - cover - ASIDE * scale, height: cell.height }, letters, letters, 3, em)?.whole === 1;
    // Without names a row is as high as a usual cover, and one of small covers has them beside (in several rows only where the
    // text has its full size, design/cardText.css).
    const small = cols > 1 ? SMALLS : SMALL, sized = cols === 1 || card.width >= 260 && card.height >= 180;
    const high = cell.height >= (rows > 1 ? Math.max(82, usual * 1.42) : TELLS * 1.5) || (rows > 1 ? cell.height >= small * 1.5 && sized && beside(small, leastOf(scale) * scale) : beside(cell.height / 1.5, 13));
    if (shown === 1 || high && Math.min(cell.width, (card.width - margin + GAP) / cols - GAP) >= least) tries.push({ cols, rows, shown, cell, chip });
  }
  let best: CoverWall = { cols: 1, rows: 1, form: "bare", across: GAP, down: GAP, fill: 1 }, most = 0, looks = 0;
  for (const { cols, rows, shown, cell, chip } of tries.sort((a, b) => b.shown - a.shown)) {
    if (shown < most) break;
    const face = coverFace({ width: cell.width / scale, height: cell.height / scale }, games.slice(0, shown), { alone: shown === 1, more: shown === 1 && count > 1 && !chip ? `+${count - 1}` : "", scale, em });
    const bare = face.form === "bare", cover = face.cover.width * scale, fill = ((face.tall * scale + GAP) * rows - GAP) / room.height;
    // (The last of an odd number would stand alone in the middle of two columns.)
    const look = cover * (bare ? 1 : NAMED) * (face.noted ? 1.05 : 1) * Math.min(1, fill / .75) ** 2 * (1 - .3 * (cols * rows - shown) / cols) * (cols === 2 && shown === count && shown % 2 ? .75 : 1);
    if (shown === most && look <= looks) continue;
    // A few pictures stand together in the middle, not far apart.
    const free = (has: number, used: number, places: number, atMost: number) => between(GAP, (has - used * places) / (places + 1), atMost);
    most = shown; looks = look;
    best = { cols, rows, form: face.form, across: bare ? free(room.width - (chip ? MORE : 0), Math.max(cover, face.plate * scale), cols, 28) : GAP, down: free(room.height, face.tall * scale, rows, 20), fill };
  }
  return best;
}

/* ------------------------------------------- the game being played ------------------------------------------- */

export interface PlayingValue { key: string; label: string; value: string; unit?: string }

/** What a card shows of the game being played. All in px. */
export interface PlayingPlan {
  /** The picture stands at the text's right, above it or, a small cover, beside the name with the numbers below both
   * ("none": no room to recognise it); its size; the cover (2 : 3) or the wide picture. */
  place: "right" | "top" | "corner" | "none"; picture: CardSize; poster: boolean;
  /** The text's margins at the sides, above and below; between the name and the numbers. */
  pad: number; above: number; apart: number;
  /** "flat": the numbers beside the name; "inline": below it, each label beside its number; "row": the labels below the
   * numbers; "lines", "columns": the frame rate, below it the others as lines or side by side. */
  form: "flat" | "inline" | "row" | "lines" | "columns";
  /** How many values, most important first; whether the words in place of them have room. */
  values: number; words: boolean;
  /** Letters of the name and its lines, of the frame rate, of the other numbers, of the labels. */
  name: number; lines: number; value: number; rest: number; small: number;
  /** The line "Du spielst", where it has room in one line; the height of the frames' line (0: none); how much of the name is
   * read (1: all of it). */
  head: boolean; curve: number; read: number;
}
/** `scale`: the person's text size, taken back where there would otherwise be fewer numbers or less of the name; `frames`:
 * there is a line of the last frames; `why`: what stands in place of the numbers when there are none; `wide`: the game has a
 * wide picture; `say`: the line above the name; `em`, `bold`: how wide the name and the numbers are. */
export interface PlayingHas { scale?: number; frames?: boolean; why?: string; wide?: boolean; say?: string; em?: Measure; bold?: Measure }

/** In one row: the other numbers' letters and the space between two values, as parts of the frame rate's letters. Below each
 * other: the space between two columns (px), a line of label and number in the label's letters. Lines. */
const OTHERS = .64, SPACE = .42, COLUMN = 8, ROW = 1.55, LINE = 1.2;
/** The least letters of the name (px), where they save a word of it; a name of usual length has at most so many letters; a
 * longer one is known by its first so many. */
const NAME = 13, USUAL = 24, KNOWN = 32;
/** The picture's least parts of the card that are tried, and the one from which on more of it says nothing more. */
const PARTS = [.26, .32, .38, .44, .5, .58], ENOUGH = .42;
/** The wide picture's proportions and a cover's; the least width of a cover in the corner (px). How much of a picture is seen in a
 * place. */
const WIDE = 3.1, COVER = 2 / 3, CORNER = 28;
const seen = (place: CardSize, picture: number) => { const shape = place.width / place.height; return Math.min(shape / picture, picture / shape); };
/** What of the picture a place shows, 0 where it would be a mere strip: the cover nearly whole (its own lettering would be
 * cut off), else more than a quarter of the wide picture, so there is one for every shape between the two. */
function sight(place: CardSize, wide: boolean): { poster: boolean; seen: number } {
  const cover = seen(place, COVER), whole = wide ? seen(place, WIDE) : 0;
  return cover >= .78 ? { poster: true, seen: cover } : { poster: false, seen: whole >= .275 && place.height >= 40 ? whole : 0 };
}

export function playingPlan(card: CardSize, title: string, values: readonly PlayingValue[], has: PlayingHas = {}): PlayingPlan {
  const scale = Math.max(1, has.scale ?? 1);
  let best = planAt(card, title, values, scale, has);
  // (What the smaller cards' letters are at most, design/cardText.css.)
  for (const letters of [1.2, 1.08]) if (letters < scale && (best.values < values.length || best.read < 1)) {
    const calm = planAt(card, title, values, letters, has);
    if (calm.values > best.values || calm.values === best.values && calm.read > best.read) best = calm;
  }
  // The name's own letters a little smaller, where that saves a part of it.
  if (best.read < 1) { const calm = planAt(card, title, values, Math.min(scale, 1.08), has, NAME); if (calm.values >= best.values && calm.read > best.read) best = calm; }
  return best;
}
function planAt(card: CardSize, title: string, values: readonly PlayingValue[], letters: number, { frames = true, why = "", wide = true, say = "", em = mean, bold = em }: PlayingHas, smallest = 14 * letters): PlayingPlan {
  const { width, height } = card, low = height < 92, count = values.length;
  const pad = between(8, Math.min(width, height) * .055, 20), above = low ? Math.min(6, height * .1) : pad, apart = low ? 2 : 6;
  const small = between(12, Math.min(width * .036, height * .045), 15) * letters, least = 18 * letters, ideal = Math.max(least, Math.min(width * .3, 10 + height * .2, 110) * letters), clear = between(14, Math.min(width, height) * .1, 30) * letters;
  const curve = height >= 340 && count > 0 && frames ? between(34, height * .13, 110) : 0, course = curve ? curve + small * 1.8 : 0;
  /** The line above the name with its sign, in the largest letters and with the largest margins of a card this wide. It stands
   * in one line, beside a cover of good size too, or not at all. */
  const saying = (em(say) + 1.7) * between(12, width * .036, 15) * letters, margin = between(10, width * .055, 20);
  const head = height >= 250 && saying <= (wide ? width - 2 * margin : width * (1 - ENOUGH) - 3 * margin), heading = head ? small * 1.6 : 0;
  const ems = values.map(({ value, unit, label }) => ({ number: bold(value), unit: unit ? em(unit) : 0, label: em(label) }));
  const number = (i: number, size: number) => ems[i].number * size + (ems[i].unit ? size * .2 + ems[i].unit * Math.max(small, size * .5) : 0);

  /** `n` values whose first has letters of `value` px, or the words in place of them: how wide and high they are. */
  const numbers = (form: PlayingPlan["form"], n: number, value: number, room: CardSize) => {
    const others = Array.from({ length: Math.max(0, n - 1) }, (_, i) => i + 1), beside = form === "inline";
    const rest = form === "lines" ? small * 1.12 : form === "columns" ? between(small * 1.3, value * .5, 40 * letters) : value * OTHERS;
    const labelled = (i: number, size: number) => number(i, size) + small * .35 + ems[i].label * small;
    let across = 0, down = value * LINE;
    if (!n) {
      const words = flow(why, room.width / small, lettersOf(1, em));
      if (words.long || words.lines.length > 4) return null;
      across = Math.max(0, ...words.lines.map(em)) * small; down = words.lines.length * small * LINE;
    } else if (form === "lines") { across = Math.max(labelled(0, value), ...others.map((i) => ems[i].label * small + COLUMN + number(i, rest))); down += others.length * small * ROW; }
    else if (form === "columns") {
      across = Math.max(labelled(0, value), others.length * Math.max(...others.map((i) => Math.max(number(i, rest), ems[i].label * small))) + (others.length - 1) * COLUMN);
      down += small * .5 + (rest + small) * LINE;
    } else {
      across = [0, ...others].reduce((sum, i) => sum + (beside ? labelled(i, i ? rest : value) : Math.max(number(i, i ? rest : value), ems[i].label * small)), others.length * value * SPACE);
      if (!beside) down += small * LINE;
    }
    return across > room.width || down > room.height ? null : { across, down, rest };
  };

  const broken = new Map<number, { lines: string[]; long: boolean; width: number }>();
  /** The name in lines of `room` em. */
  const inLines = (room: number) => {
    const key = Math.floor(room * 20) / 20;
    if (!broken.has(key)) { const { lines, long } = flow(title, key, lettersOf(1, em)); broken.set(key, { lines, long, width: Math.max(...lines.map(em)) }); }
    return broken.get(key)!;
  };
  /** The name in `room`, in letters of at most `wish` px; `whole`: how much of it is read. */
  const named = (room: CardSize, wish: number) => {
    // A long name has smaller letters before it takes a third line.
    const usual = 14 * letters, most = height < 140 ? 2 : height < 250 ? 3 : 4;
    let cut: { name: number; lines: number; high: number; wide: number; whole: number } | null = null;
    if (room.width >= 50) for (let name = Math.max(usual, Math.min(wish, 34 * letters)); name >= smallest; name = name > usual ? Math.max(usual, name - 1) : name - .5) {
      const has = Math.min(most, Math.floor(room.height / (name * LINE) + .005)), needs = inLines(room.width / name);
      if (has < 1 || name > usual && (needs.long || needs.lines.length > Math.min(has, 2))) continue;
      const lines = Math.min(has, needs.lines.length), shown = lines < needs.lines.length ? needs.lines.slice(0, lines).join(" ").length / title.length : 1, whole = needs.long ? Math.min(.4, shown) : shown;
      const fit = { name, lines, high: lines * name * LINE, wide: Math.min(room.width, needs.width * name), whole };
      if (whole === 1) return fit;
      cut ??= fit;
    }
    return cut;
  };

  const forms = (n: number): PlayingPlan["form"][] => low && n ? width >= 180 ? ["inline", "flat"] : ["inline"] : n > 1 ? ["row", "lines", "columns"] : ["row"];
  let found: { plan?: PlayingPlan; score: number } = { score: -Infinity };
  /** How good a plan looks: the whole name, in clear letters, large numbers, a picture of which much is seen. `share`: the
   * picture's part of the card; `whole`, `read`: how much of picture and name is seen; `free`: height left; `spread`: how
   * far the labels of lines stand from their numbers. */
  const rate = (plan: Pick<PlayingPlan, "place" | "picture" | "poster" | "form" | "values" | "name" | "lines" | "value" | "rest">, share: number, whole: number, read: number, free: number, spread: number) => {
    const large = plan.values ? Math.min(1, plan.value / ideal) : 1, picked = plan.place === "none" ? 0 : .95 * Math.min(1, share / ENOUGH) * (.4 + .6 * whole);
    const points = large - Math.max(0, .6 - large) * .8 + picked - (read < 1 ? .5 + 1.2 * (1 - Math.min(1, read * title.length / KNOWN)) : 0) - .3 * Math.max(0, 1 - plan.name / clear) + (plan.form === "columns" ? .08 : 0)
      - (plan.form === "lines" ? between(0, (spread - 50) / 500, .2) : 0) - (plan.form === "flat" && plan.lines > 1 ? .06 : 0);
    // What a high card has left goes to the frames' line.
    if (points > found.score) found = { score: points, plan: { ...plan, read, pad, above, apart, words: !plan.values && !!why, small, head, curve: curve && curve + Math.min(Math.max(0, free) * .6, curve * 1.2) } };
  };
  /** The frame rate's letters that are tried. */
  const sizes = (n: number) => { const all = [ideal]; while (n && all.at(-1)! > least) all.push(Math.max(least, all.at(-1)! * .92)); return all; };
  /** The picture at the right of the text or above it, at least `part` of the card. */
  const attempt = (place: PlayingPlan["place"], part: number, n: number) => {
    const right = place === "right", top = place === "top", gap = n || why ? apart : 0;
    const room = { width: (right ? width * (1 - part) : width) - 2 * pad, height: top ? height * (1 - part) - above * 1.6 : height - 2 * above };
    if (head && saying > room.width) return;
    for (const form of forms(n)) for (const value of sizes(n)) {
      const has = numbers(form, n, value, room);
      if (!has) continue;
      const flat = form === "flat", side = flat ? has.across + pad * 1.5 : 0;
      const name = named({ width: room.width - side, height: flat ? room.height : room.height - has.down - heading - course - gap }, Math.max(Math.min(room.width * .125, height * (flat ? .24 : .12)) * letters, value * .28));
      if (!name) continue;
      const needs = (flat ? side + name.wide : Math.max(has.across, name.wide, head ? saying : 0)) * 1.01 + 1, high = flat ? Math.max(name.high, has.down) : name.high + gap + has.down + heading + course;
      // The picture takes all the text leaves, or only as much as shows a cover whole.
      const left = width - needs - 2 * pad, over = height - high - above * 1.6;
      for (const picture of right ? [{ width: left, height }, { width: Math.min(left, height * COVER), height }] : [{ width, height: top ? Math.min(over, width / COVER) : height }]) {
        const { poster, seen: whole } = right || top ? sight(picture, wide) : { poster: false, seen: 1 };
        if (whole) rate({ place, picture, poster, form, values: n, name: name.name, lines: name.lines, value, rest: has.rest }, right ? picture.width / width : over / height, whole, name.whole,
          height - high - above * (top ? 1.6 : 2) - (top ? picture.height : 0), width - 2 * pad - (right ? picture.width : 0) - needs);
      }
    }
  };
  /** A cover `tall` px high beside the name, both above the numbers. */
  const corner = (tall: number, n: number) => {
    const side = tall * COVER, wide = width - 2 * pad - side - Math.max(10, pad), high = height - 2 * above - (n || why ? pad : 0) - course;
    if (side >= CORNER && !(head && saying > wide)) for (const form of forms(n)) for (const value of sizes(n)) {
      const has = numbers(form, n, value, { width: width - 2 * pad, height: high - tall });
      // (A long name may be higher than the cover.)
      const name = has && named({ width: wide, height: high - has.down - heading }, Math.max(wide * .13 * letters, value * .28));
      if (has && name) rate({ place: "corner", picture: { width: side, height: tall }, poster: true, form, values: n, name: name.name, lines: name.lines, value, rest: has.rest }, side / width, 1, name.whole,
        high - Math.max(tall, name.high + heading) - has.down, width - 2 * pad - has.across);
    }
  };
  // As many values as leave the picture a place in which it is recognised and a name of usual length whole, so a larger card
  // never has fewer.
  let best: PlayingPlan | undefined;
  for (let n = count; n >= Math.min(1, count) && !(best && (best.read === 1 || title.length > USUAL)); n--) {
    found = { score: -Infinity };
    for (const part of PARTS) {
      attempt("right", part, n);
      if (!low) attempt("top", part, n);
      if (!low && !wide) for (const tall of [(height - 2 * above) * part, width * part / COVER]) if (tall < height * .6) corner(tall, n);
    }
    if (found.plan && (!best || found.plan.read === 1)) best = found.plan;
  }
  for (let n = count; !best && n >= 0; n--) { attempt("none", 0, n); best = found.plan; }
  return best ?? { place: "none", picture: card, poster: false, pad, above, apart, form: "row", values: 0, words: false, name: 14 * letters, lines: 1, value: least, rest: least, small, head: false, curve: 0, read: 1 };
}
