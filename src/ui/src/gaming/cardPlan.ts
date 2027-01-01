// How the game card of the PC uses its box while a game runs: the same picture as the Gaming page in small, the frame rate on the horizon and
// the game's name on the ground below it. Nothing is ever cut or covered: what has no room is left out, the frame rate last. Pure:
// cardPlan.test.ts.

export interface CardAsk {
  width: number; height: number;
  /** The person's text size (1: as designed). */
  text: number;
  /** Digits of the frame rate, 0: there is none; how wide one is and how wide the 1 % low with its name is, 0: none (em). */
  digits: number; digit: number; words: number;
}
export interface CardPlan {
  /** "scene": the horizon with the ground below it. "line": a flat card, everything in the picture. */
  form: "scene" | "line";
  /** Heights: from the horizon's highest point to the ground's top, and the ground. */
  land: number; ground: number;
  /** Letter sizes: the number, its unit and the 1 % low; the name and the small line. */
  mega: number; unit: number; word: number; title: number; small: number;
  /** Lines of the name, and whether the small line below it and the line above it ("Du spielst") have room. */
  lines: number; under: boolean; above: boolean;
  /** Where the 1 % low stands: beside the number, in the small line, nowhere. */
  low: "beside" | "under" | null;
  /** The lowest point has its time and value below it. */
  axis: boolean;
  pad: number;
  /** Up to which part of the width the picture has to stay dark (0 to 1). */
  dark: number;
}
const within = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
/** How high a digit is, and a line of the name and of small words (em). */
const TALL = .74, NAME = 1.2, SMALL = 1.32;

export function cardPlan({ width: w, height: h, text, digits, digit, words }: CardAsk): CardPlan {
  const pad = within(8, Math.min(w * .045, h * .06), 24), small = Math.max(12.5, within(12.5, Math.min(w * .046, h * .062), 18) * text), title = Math.max(14, within(15, Math.min(w * .078, h * .11), 34) * text);
  if (!digits) {
    // Only the game: its name large in the picture, as before.
    const large = Math.max(15, within(16, Math.min(w * .09, h * .17), 48) * text), room = h - pad * 2, under = room >= large * NAME + small * SMALL, lines = room - (under ? small * SMALL : 0) >= large * NAME * 2 ? 2 : 1;
    return { form: "line", land: 0, ground: 0, mega: 0, unit: 0, word: 0, title: large, small, lines, under, above: room >= large * NAME * lines + small * SMALL * 2 + 6, low: null, axis: false, pad, dark: .7 };
  }
  const unitOf = (mega: number) => Math.max(12.5, mega * .27), beside = (mega: number, word: number, low: boolean) => Math.max(unitOf(mega) * 2.1, low ? word * (words + .2) : 0) + mega * .1;
  /** The largest number beside its words in a room of this height. */
  const fit = (room: number, low: boolean, word: number) => {
    let mega = Math.min(room / TALL, w * .4, 190);
    for (; mega > 20 && mega * digits * digit + beside(mega, word, low) > w - pad * 2; mega -= 1);
    return mega;
  };
  // With its words the line needs room below it, without them only as much as a drop is deep.
  const word = Math.max(12.5, small * 1.08), axis = h * .15 >= 42 && w >= 260, land = axis ? Math.min(h * .15, 74) : within(12, h * .085, 26);
  for (const [lines, under] of [[2, true], [1, true], [1, false]] as const) {
    const ground = title * NAME * lines + (under ? small * SMALL + 2 : 0) + pad * 1.1, room = h - ground - land - pad * 1.5;
    // The number stays the largest thing: two lines of a name only where that costs it nothing.
    if (room < Math.max(title * 1.5, 30) || (lines === 2 && room < h * .3)) continue;
    const whole = fit(room, true, word), alone = fit(room, false, word), low = words > 0 && whole >= alone * .72 && room >= word * 2.6 ? "beside" : under ? "under" : null, mega = low === "beside" ? whole : alone;
    return { form: "scene", land, ground, mega, unit: unitOf(mega), word, title, small, lines, under, above: false, low, axis, pad, dark: within(.35, (pad + mega * digits * digit + beside(mega, word, low === "beside")) / w, .95) };
  }
  // Flat: the number and the name beside or below each other, in the picture.
  const flat = Math.min(title, h * .34), under = h - pad * 2 >= flat * NAME + small * SMALL, mega = Math.min((h - pad * 2) / TALL, w * .24, 64);
  return { form: "line", land: 0, ground: 0, mega, unit: Math.max(12, mega * .34), word, title: Math.max(13, flat), small, lines: 1, under, above: false, low: under ? "under" : null, axis: false, pad, dark: .9 };
}
