// The player on the PC (MediaPanel.tsx): where the parts of the card stand and how large they are, from the room of the
// card alone, so nothing moves from one title to the next. A larger card never shows less: what a size shows (cover,
// timeline, shuffle, the Spotify buttons) every wider or higher one shows too. Pure: no page.

/** "beside": the cover fills the height, everything else stands beside it; "stack": cover and title above the timeline and
 * the buttons; "tall": one below the other; "bar": cover, title and controls in three parts of a long flat card. */
export type MediaLook = "beside" | "stack" | "tall" | "bar";
/** The buttons of a card beside play and next. `skip`: 5 seconds back and forward, `more`: "⋯" to the window with players and
 * apps (the cover opens it, too; low cards have only that). */
interface Buttons { previous: boolean; skip: boolean; modes: boolean; heart: boolean; library: boolean; more: boolean }
/** Sizes in px at the normal text size. */
export interface MediaPlan extends Buttons {
  look: MediaLook;
  /** The side of the cover with the music around it (media/RoundCover.tsx; 0: no room), the space beside it and between the rows. */
  art: number; near: number; gap: number;
  /** Letters of the title (with its lines), of the artist (0: no room) and of the album (0: only high cards have it). */
  title: number; lines: number; artist: number; album: number;
  /** A row of its own, or in the row of the buttons. */
  timeline: "row" | "inline" | null;
  button: number; play: number; space: number;
  /** Shuffle, repeat, the Spotify buttons and "⋯" in a second row. */
  split: boolean;
  /** The row stands in the middle, and as "⋯" has nothing opposite a place stays free at its left: play keeps the middle. */
  free: boolean;
  /** Spotify's next titles. */
  queue: boolean;
}
/** The card's content box at the normal text size; `target`: the least side of a button. */
export interface MediaRoom { width: number; height: number; target?: number }

const TITLE = 1.16, TEXT = 1.3, INLINE = 230, COVER = 56, LEAST = 4;
/** From this height on "⋯" stands among the buttons; below it back, play and next have the row for themselves. */
const MORE = 210;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));
/** Buttons in the row besides play, next among them. */
const count = (set: Buttons) => 1 + Number(set.previous) + 2 * Number(set.skip) + 2 * Number(set.modes) + Number(set.library) + Number(set.heart) + Number(set.more);
/** What goes when the row is full: "⋯", shuffle and repeat (then "⋯" may have their place), the library, the heart, the 5
 * seconds, last the way back. */
function choices(modes: boolean, spotify: boolean, skip: boolean, more: boolean): Buttons[] {
  const least: Buttons = { previous: false, skip: false, modes: false, heart: false, library: false, more: false }, sets = [least];
  for (const next of [{ previous: true }, { skip }, { heart: spotify }, { library: spotify }, { more }, { more: false, modes }, { more }]) sets.unshift({ ...sets[0]!, ...next });
  return sets;
}

/** `spotify`: it plays and its account is connected (heart, library, next titles). `skip`: the person wants the buttons for 5
 * seconds, and the player lets one jump. */
export function mediaPlan({ width, height, target = 44 }: MediaRoom, wanted: { spotify?: boolean; skip?: boolean } = {}): MediaPlan {
  const { spotify = false, skip = false } = wanted;
  // Before the card is measured: a usual one.
  if (!width || !height) return mediaPlan({ width: 460, height: 236, target }, wanted);
  const ratio = width / height, low = height < 110, gap = low ? 4 : clamp(8, .045 * height, 20), lead = low ? 1 : 3;
  const row = (width >= 200 && height >= 300) || (width >= 560 && height >= 210);
  const queue = spotify && width >= 340 && height >= 580, rest = (row ? target + gap * .3 : 0) + (queue ? 4 * Math.max(44, target) + gap : 0);

  const sets = choices(row, spotify, skip, height >= MORE), bare = sets.at(-1)!, playSize = (button: number) => low ? button : Math.round(button * 1.13);
  const needs = (set: Buttons) => count(set) * (target + LEAST) + target * 1.13;
  // Beside the buttons only where it takes none of their places.
  const inline = !row && width >= 560 && width - 24 - INLINE - COVER >= needs(sets[1]!);
  const fitting = (room: number) => sets.find((set) => needs(set) <= room) ?? bare;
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
  const controls = Math.min(.44 * width, 680);
  const plan = (look: MediaLook, art: number, near: number, set: Buttons, size: ReturnType<typeof sized>, text: ReturnType<typeof words>, split = false): MediaPlan => {
    const middle = look !== "beside" || row, room = look === "bar" ? controls : look === "beside" ? width - art - near : width;
    return { look, art: Math.floor(art), near: art ? near : 0, gap, ...text, timeline: row ? "row" : inline ? "inline" : null, ...set, ...size, split, queue,
      free: set.more && !split && middle && (count(set) + 1) * (size.button + size.space) + size.play <= room };
  };
  if (ratio >= 4.5 && width >= 860 && height >= 2.13 * target + 4 && needs(sets[0]!) <= controls) {
    const near = clamp(16, .02 * width, 32), column = width - height - controls - 2 * near, set = fitting(controls);
    return plan("bar", height, near, set, sized(controls, count(set), clamp(target, (height - target) / 1.13 - 2, 56)), words(clamp(16, 10 + .07 * column, Math.min(16 + .2 * height, 48)), height));
  }
  const beside = () => {
    const near = clamp(8, .03 * width, 24), room = width - near - (inline ? INLINE : 0), half = Math.min(height, .5 * width);
    // The way back comes before the cover, the cover before the other buttons ("⋯" only where it leaves the cover its size); then
    // it takes what comfortable buttons leave.
    const set = sets.slice(0, -1).find((set) => half >= COVER && room - needs(set) >= (set.more ? Math.max(COVER, .3 * (inline ? width - INLINE : width)) : COVER)), size = Math.min(most, 50);
    const largest = set ? Math.min(half, room - needs(set)) : 0, art = set && clamp(Math.min(Math.max(COVER, .34 * width), largest), room - count(set) * size * 1.16 - playSize(size), largest);
    // Without a cover no extra button either: a wider card would give its place to the cover.
    const back = sets.at(-2)!, shown = set ?? (needs(back) <= room + near ? back : bare), buttons = sized(art ? room - art : room + near, count(shown));
    return plan("beside", art ?? 0, near, shown, buttons, words(art ? type(width - art - near) : Math.min(type(width), 20), height - buttons.play - gap * .6 - rest));
  };
  const flat = ratio >= 2 || (height < 170 && ratio >= 1.45) ? beside() : null;

  // High cards have room for a second row.
  const one = fitting(width), split = one !== sets[0] && row && height >= 420, first = { ...bare, previous: true, skip };
  const set = split ? { ...sets[0]!, skip: skip && needs(first) <= width, more: (spotify ? 5 : 3) * (target + LEAST) <= width } : one, buttons = sized(width, split ? (set.skip ? 4 : 2) : count(set));
  // The second row has its own number of buttons in the same spaces.
  if (split) { const below = 1 + 2 * Number(spotify) + Number(set.more); buttons.space = Math.min(buttons.space, Math.floor((width - (below + 1) * target) / below)); }
  const below = buttons.play + gap * .7 + rest + (split ? target + gap * .5 : 0), side = Math.min(.46 * width, height - below);
  // The flat form, unless this one shows more: a larger cover, one more button ("⋯" counts only beside a cover about as large).
  const others = (set: Buttons) => count({ ...set, more: false });
  // (The timeline beside the buttons belongs to the flat form alone.)
  if (flat && (inline || side < 48 || (flat.art >= side && others(flat) >= others(set) && (flat.more || !set.more || flat.art > side + 2)))) return flat;
  // One below the other where the cover gets clearly larger that way.
  const above = clamp(16, 10 + .045 * width, 52), artist = clamp(13, .64 * above, 30);
  const text = (row ? 2 : 1) * above * TITLE + (artist + (height >= 300 && row ? Math.max(12, .84 * artist) : 0)) * TEXT + 2 * lead;
  const high = Math.min(width, height - text - below - gap);
  if (high > 1.15 * side) return plan("tall", high, 0, set, buttons, words(above, height - high - below - gap), split);
  return plan("stack", side, gap * 1.4, set, buttons, words(type(width - side - gap * 1.4), side, .72), split);
}
