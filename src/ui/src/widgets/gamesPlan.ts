// Where everything stands on the card of the game being played on a phone or tablet, reckoned before it is drawn (GamesDirect.tsx). Pure: px, the
// widths of texts in em as `em` measures them (on a device in the card's own font), lines as direct/lines.ts breaks them (never inside a word).
//
// - The game being played: playingPlan gives the picture a place of its own at the right of the text or above it, where it is
//   recognised (a cover without a wide picture also in the corner, beside the name), and the text the rest. A larger card
//   never shows fewer numbers.
import { nameWidth } from "../evenRow";
import type { CardSize } from "./direct/controlStyle";
import { flow, lettersOf, type Measure } from "./direct/lines";

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Without a font to measure: the mean widths of evenRow.ts and a little more. */
const mean: Measure = (text) => nameWidth(text, 1) * 1.05;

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
