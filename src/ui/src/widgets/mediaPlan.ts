// The player on the PC (MediaPanel.tsx): where the parts of the card stand and how large they are, from the room of the
// card alone, so nothing moves from one title to the next. A larger card never shows less: what a size shows (cover,
// timeline, shuffle, the Spotify buttons) every wider or higher one shows too. Pure: no page.

/** "beside": the cover fills the height, everything else stands beside it; "stack": cover and title above the timeline and
 * the buttons; "tall": one below the other; "bar": cover, title and controls in three parts of a long flat card. */
export type MediaLook = "beside" | "stack" | "tall" | "bar";
/** The buttons of a card beside play and next. */
interface Buttons { previous: boolean; modes: boolean; heart: boolean; library: boolean }
/** Sizes in px at the normal text size. */
export interface MediaPlan extends Buttons {
  look: MediaLook;
  /** The cover's side (0: no room), the space beside it and between the rows. */
  art: number; near: number; gap: number;
  /** Letters of the title (with its lines), of the artist (0: no room) and of the album (0: only high cards have it). */
  title: number; lines: number; artist: number; album: number;
  /** A row of its own, or in the row of the buttons. */
  timeline: "row" | "inline" | null;
  button: number; play: number; space: number;
  /** Shuffle, repeat and the Spotify buttons in a second row. */
  split: boolean;
  /** Spotify's next titles. */
  queue: boolean;
}
/** The card's content box at the normal text size; `target`: the least side of a button. */
export interface MediaRoom { width: number; height: number; target?: number }

const TITLE = 1.16, TEXT = 1.3, INLINE = 230, COVER = 56, LEAST = 4;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Buttons in the row besides play, next among them. */
const count = (set: Buttons) => 1 + Number(set.previous) + 2 * Number(set.modes) + Number(set.library) + Number(set.heart);
/** What goes when the row is full: shuffle and repeat, the library, the heart, last the way back. */
const choices = (modes: boolean, spotify: boolean): Buttons[] => [
  { previous: true, modes, library: spotify, heart: spotify }, { previous: true, modes: false, library: spotify, heart: spotify },
  { previous: true, modes: false, library: false, heart: spotify }, { previous: true, modes: false, library: false, heart: false },
  { previous: false, modes: false, library: false, heart: false }];

/** `spotify`: it plays and its account is connected (heart, library, next titles). */
export function mediaPlan({ width, height, target = 44 }: MediaRoom, spotify = false): MediaPlan {
  // Before the card is measured: a usual one.
  if (!width || !height) return mediaPlan({ width: 460, height: 236, target }, spotify);
  const ratio = width / height, low = height < 110, gap = low ? 4 : clamp(8, .045 * height, 20), lead = low ? 1 : 3;
  const row = (width >= 200 && height >= 300) || (width >= 560 && height >= 210), inline = !row && width >= 560;
  const queue = spotify && width >= 340 && height >= 580, rest = (row ? target + gap * .3 : 0) + (queue ? 4 * Math.max(44, target) + gap : 0);

  const sets = choices(row, spotify), playSize = (button: number) => low ? button : Math.round(button * 1.13);
  const least = (set: Buttons) => count(set) * (target + LEAST) + target * 1.13;
  const fitting = (room: number) => sets.find((set) => least(set) <= room) ?? sets[4]!;
  /** `n` buttons and play in `room` px, up to `most` px each: they come closer before they get smaller. */
  const most = low ? target : height < 200 ? 46 : Math.floor(clamp(52, 52 + (height - 236) * .04, 64));
  const sized = (room: number, n: number, largest = most) => {
    const button = clamp(target, Math.floor(room / (n * 1.16 + 1.13)), largest), play = playSize(button);
    return { button, play, space: clamp(LEAST, Math.floor((room - play) / n - button), Math.round(button * .28)) };
  };

  /** Title at up to `largest` px, artist and on high cards the album in `space` px of height: the title in two lines if its
   * letters stay about as large, so that a long one is not cut, in three if they keep their size (`keep`: that share of it). */
  const words = (largest: number, space: number, keep = 1) => {
    const small = low ? 12 : 13, album = height >= 300 && row;
    for (let lines = 3; lines; lines--) {
      const room = space - lead * (album ? 2 : 1), ems = .64 * TEXT * (album ? 1.84 : 1);
      let title = room / (lines * TITLE + ems);
      if (.64 * title < small) title = (room - (small + (album ? 12 : 0)) * TEXT) / (lines * TITLE);
      title = Math.min(largest, title);
      if (title < (lines > 1 ? Math.max(16, (lines > 2 ? keep : .72) * largest) : 14)) continue;
      const artist = clamp(small, .64 * title, 30);
      return { title, lines, artist, album: album ? Math.max(12, .84 * artist) : 0 };
    }
    // One line of each has no room: the title alone.
    return { title: clamp(14, space / TITLE, largest), lines: 1, artist: 0, album: 0 };
  };
  const type = (column: number) => clamp(15, 10 + .08 * column, height < 236 ? 22 + .045 * height : Math.min(32.6 + (height - 236) * .15, 60));
  const plan = (look: MediaLook, art: number, near: number, set: Buttons, size: ReturnType<typeof sized>, text: ReturnType<typeof words>, split = false): MediaPlan =>
    ({ look, art: Math.floor(art), near: art ? near : 0, gap, ...text, timeline: row ? "row" : inline ? "inline" : null, ...set, ...size, split, queue });

  if (ratio >= 4.5 && width >= 860 && height >= 2.13 * target + 4) {
    const controls = Math.min(.44 * width, 680), near = clamp(16, .02 * width, 32), column = width - height - controls - 2 * near, set = fitting(controls);
    return plan("bar", height, near, set, sized(controls, count(set), clamp(target, (height - target) / 1.13 - 2, 56)), words(clamp(16, 10 + .07 * column, Math.min(16 + .2 * height, 48)), height));
  }
  const beside = () => {
    const near = clamp(8, .03 * width, 24), room = width - near - (inline ? INLINE : 0), half = Math.min(height, .5 * width);
    // The way back comes before the cover, the cover before the other buttons; then it takes what comfortable buttons leave.
    const set = sets.slice(0, 4).find((set) => Math.min(half, room - least(set)) >= COVER), size = Math.min(most, 50);
    const largest = set ? Math.min(half, room - least(set)) : 0, art = set && clamp(Math.min(.34 * width, largest), room - count(set) * size * 1.16 - playSize(size), largest);
    // Without a cover no extra button either: a wider card would give its place to the cover.
    const shown = set ?? sets[least(sets[3]!) <= room + near ? 3 : 4]!, buttons = sized(art ? room - art : room + near, count(shown));
    return plan("beside", art ?? 0, near, shown, buttons, words(art ? type(width - art - near) : Math.min(type(width), 20), height - buttons.play - gap * .6 - rest));
  };
  const flat = ratio >= 2 || (height < 190 && ratio >= 1.45) ? beside() : null;

  // High cards have room for a second row.
  const one = fitting(width), split = one !== sets[0] && row && height >= 420, set = split ? sets[0]! : one, buttons = sized(width, split ? 2 : count(set));
  const below = buttons.play + gap * .7 + rest + (split ? target + gap * .5 : 0), side = Math.min(.46 * width, height - below);
  // The flat form, unless this one shows more: a larger cover, one more button.
  if (flat && (side < 48 || (flat.art >= side && count(flat) >= count(set)))) return flat;
  // One below the other where the cover gets clearly larger that way.
  const above = clamp(16, 10 + .045 * width, 52), artist = clamp(13, .64 * above, 30);
  const text = (row ? 2 : 1) * above * TITLE + (artist + (height >= 300 && row ? Math.max(12, .84 * artist) : 0)) * TEXT + 2 * lead;
  const high = Math.min(width, height - text - below - gap);
  if (high > 1.15 * side) return plan("tall", high, 0, set, buttons, words(above, height - high - below - gap), split);
  return plan("stack", side, gap * 1.4, set, buttons, words(type(width - side - gap * 1.4), side, .72), split);
}
