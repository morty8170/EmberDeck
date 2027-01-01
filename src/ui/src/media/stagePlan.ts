// The player as a whole page, window or sheet (Stage.tsx): where its parts stand, how large they are and which of them a size
// has room for. From the room alone, so nothing moves from one title to the next. Pure: no page.
//
// "wide": the record at the left; beside its middle title, buttons and volume, above them the players, below them what comes next.
// "small": the same for a low window: no album, the apps as signs without their names.
// "bar": a long flat screen: next title and apps in a column of their own at the right edge, the volume beside the buttons.
// "tall": one below the other (a phone held upright, an upright panel).
// The volume is one low row in all of them, below the buttons and never wider than they are: it belongs to the player, it is no second
// main thing.
export type StageLook = "wide" | "small" | "bar" | "tall";
/** px at the normal text size; `target`: the least side of a button (48 px on the screen, so less of these with large letters). */
export interface StageRoom { width: number; height: number; target?: number }
export interface StageWants {
  /** Something plays or is paused; else only going on with the last title. */
  live: boolean;
  /** A wide picture (a video) with its timeline below it instead of the record. */
  screen?: boolean;
  /** There is a next title (or the way to connect Spotify). */
  next?: boolean;
  /** Music apps to open beside the players: the width of all of them with their names (parts.tsx shelfWidth), 0 without any. */
  apps?: number;
}
export interface StagePlan {
  look: StageLook;
  /** Space around and between the parts. */
  pad: number; gap: number;
  /** The record's side, or the width of the wide picture. */
  plate: number;
  /** Width of the column with title and buttons, for the title's letters. */
  text: number;
  /** The volume's row, and in it the button with the output's name. */
  loud: number; out: number;
  /** "bar": the volume stands beside the buttons, not below them. */
  beside: boolean;
  /** Very low: players, volume and next title in rows as high as a finger. */
  tight: boolean;
  /** "bar": the column with the next title and the apps. */
  column?: number;
  /** The largest letters of the title, and its lines at most. */
  title: number; lines: 1 | 2 | 3;
  album: boolean; clock: boolean; next: boolean;
  /** Next title with its artist. */
  nextBy: boolean;
  /** How many of the next titles have room (1: only the very next one). */
  queue: number;
  /** "tall": height of the record, or of the wide picture with what stands below it. */
  high: number;
  /** "tall": more space between record, title, buttons and volume where the page has it; what is left then lies around them. */
  air: number;
  /** With their names, as signs, or none: then a button in the head opens them. */
  apps: "named" | "signs" | null;
  /** The buttons beside play, play itself, and those in the corners of the record. */
  key: number; play: number; corner: number;
  /** Below a wide picture: the buttons of the corners in a row of their own, else beside its timeline. */
  row: boolean;
}

const TITLE = 1.14, TEXT = 1.35, TIME = 48, SCREEN = 9 / 16;
/** How much smaller the title gets for its second line. */
const LESS = .84;
/** One more of the next titles. */
const ROW = 60;
/** The rows with buttons and names: the players, the volume, the next title, the apps. */
export const rows = (target = 48, tight = false) => ({ head: tight ? target : Math.max(target + 8, 50), volume: Math.max(target, tight ? 46 : 54), next: tight ? Math.max(target, 50) : Math.max(target + 14, 58), named: Math.max(target, 44) + 56, signs: target + 4 });
/** The button with the output's name in a volume row this wide; in a very narrow one its sign alone (OUT_NAMED). */
const outOf = (loud: number, target: number) => loud < 225 ? Math.max(target, 48) : clamp(108, .4 * loud, 172);
export const OUT_NAMED = 100;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

/** Heights of title, artist and what stands below them. */
export const wordsHeight = ({ title, lines, album, clock }: Pick<StagePlan, "title" | "lines" | "album" | "clock">) => title * TITLE * lines + artistSize(title) * TEXT + (album ? 16 * TEXT : 0) + (clock ? 24 * TEXT + 10 : 0) + 8;
/** The title's letters: as few lines as let it stay large, else the lines there are. `em`: how wide it is on so many lines. */
export function titleSize({ title, lines, text }: Pick<StagePlan, "title" | "lines" | "text">, em: (lines: number) => number): number {
  const size = (n: number) => Math.min(title, text / em(n));
  for (let n = 1; n < lines; n++) if (size(n) >= .62 * title) return size(n);
  return Math.max(18, size(lines));
}
export const artistSize = (title: number) => clamp(15, title * .44, 24);

/** The words as many as the room takes: first a second line for the title, then the time, the album, a third line. */
function words(largest: number, room: number, live: boolean) {
  let shown: Pick<StagePlan, "title" | "lines" | "album" | "clock"> = { title: largest, lines: 1, album: false, clock: false };
  // One line has no room in these letters: smaller ones.
  if (wordsHeight(shown) > room) shown.title = clamp(18, (room - 8 - 15 * TEXT) / TITLE, largest);
  const add = (more: Partial<typeof shown>) => { const next = { ...shown, ...more }; if (wordsHeight(next) <= room) shown = next; };
  add({ lines: 2 });
  // Two lines in letters a little smaller are better than one that cuts a long title.
  if (shown.lines === 1) add({ lines: 2, title: Math.min(shown.title, Math.max(LESS * largest, 24)) });
  add({ clock: live });
  add({ album: shown.clock });
  add({ lines: 3 });
  return shown;
}

/** How much larger than drawn everything is on a large screen, so that a page seen from farther away stays one picture instead of
 * small letters beside a huge record. */
export function pageScale({ width, height }: StageRoom): number {
  const ratio = width / (height || 1), [w, h] = ratio < 1.12 ? [820, 1120] : ratio >= 2.9 ? [1860, 400] : [1260, 700];
  return clamp(1, Math.min(width / w, height / h), 1.8);
}

/** One below the other: a page about as high as it is wide, or higher. */
export const isTall = ({ width, height }: StageRoom) => width / height < 1.12;

export function stagePlan({ width, height, target = 48 }: StageRoom, { live, screen = false, next = false, apps = 0 }: StageWants): StagePlan {
  // Before it is measured: a usual screen.
  if (!width || !height) return stagePlan({ width: 1240, height: 680, target }, { live, screen, next, apps });
  const ratio = width / height, tall = isTall({ width, height }), bar = ratio >= 2.9 && width >= 1000, look: StageLook = tall ? "tall" : bar ? "bar" : height < 520 ? "small" : "wide";
  const pad = clamp(8, .035 * Math.min(width, height), 26), gap = clamp(8, (tall ? .016 : .022) * height, 20);
  const inner = height - 2 * pad, base = { look, pad, gap }, { head, volume, next: nextRow, named, signs } = rows(target);
  if (tall) {
    const across = width - 2 * pad, play = live ? clamp(target * 1.25, Math.min(.22 * across, .13 * height), 100) : target + 10, key = clamp(target, Math.min(.16 * across, (across - play) / 4), 62), largest = clamp(24, .083 * across, 46);
    /** What the record gets with these parts. */
    const left = (more: { next: boolean; apps: StagePlan["apps"]; row: boolean }, text: ReturnType<typeof words>) => inner - head - wordsHeight(text) - play - volume - (more.next ? nextRow + gap : 0) - (more.apps ? (more.apps === "named" ? named : signs) + gap : 0) - (screen ? TIME + gap + (more.row ? target + gap : 0) : 0) - 4 * gap;
    let text: ReturnType<typeof words> = { title: largest, lines: 1, album: false, clock: false }, more: { next: boolean; apps: StagePlan["apps"]; row: boolean } = { next, apps: null, row: screen };
    // The record keeps a size worth looking at: before that the next title goes.
    const least = Math.min(across, 210) * (screen ? SCREEN : 1), whole = screen ? across * SCREEN : across;
    if (left(more, text) < least) more = { ...more, row: false };
    if (left(more, text) < least) more = { ...more, next: false };
    const kind = apps <= across ? "named" : "signs";
    if (apps && left({ ...more, apps: kind }, text) >= (live ? Math.min(.92 * whole, 380) : .55 * whole)) more = { ...more, apps: kind };
    for (const plus of [{ clock: live && !screen }, { lines: 2 as const }, { album: live }]) { const next = { ...text, ...plus }; if (left(more, next) >= Math.min(whole, screen ? whole : .78 * whole)) text = next; }
    const plate = clamp(90, Math.min(across, left(more, text) / (screen ? SCREEN : 1)), 900);
    // A very high page (a panel in portrait) has room left when the record is as wide as it: the titles after the next one.
    const spare = left(more, text) - plate * (screen ? SCREEN : 1), queue = more.next ? 1 + clamp(0, Math.floor((spare - 40) / ROW), 7) : 1, air = clamp(0, (spare - ROW * (queue - 1)) / 5, 40);
    return { ...base, plate, text: across, loud: across, out: outOf(across, target), beside: false, tight: false, ...text, next: more.next, nextBy: queue > 1, queue, air, high: screen ? plate * SCREEN + TIME + gap + (more.row ? target + gap : 0) : plate, apps: more.apps, row: more.row, key, play, corner: clamp(Math.min(target, 48), .16 * plate, 56) };
  }
  const low = look === "small", row = screen && !low && !bar;
  // The record is as high as the page; the column beside it keeps room for its five buttons.
  const least = 5.3 * target, room = width - 2 * pad - 2 * gap;
  const plate = screen ? Math.min((inner - TIME - gap - (row ? target + gap : 0)) / SCREEN, .5 * width, bar ? .3 * width : Infinity, room - least) : Math.min(inner, .52 * width - pad, room - least);
  const text = room - plate, key = clamp(target, Math.min(.135 * text, .1 * height), 62), corner = clamp(Math.min(target, 48), .094 * plate, 60);
  const play = live ? clamp(target * 1.25, Math.min(.2 * text, (low ? .165 : .13) * height), 104) : target + 10;
  // As wide as the buttons are (Stage.tsx sets them from the title's edge on); in a narrow column all of it.
  const keys = 3 * key + play + 2.8 * gap + 28, whole = Math.max(keys, 340), below = (column: number) => column < 1.25 * whole ? column : whole;
  if (bar) {
    const column = clamp(300, .32 * width, 560), own = text - column - 2 * gap, beside = own >= keys + 2 * gap + 280, loud = beside ? Math.min(360, own - keys - 2 * gap, (keys + 12) / .6) : below(own);
    return { ...base, plate, text: own, column, loud, out: outOf(loud, target), beside, tight: false, ...words(clamp(26, .062 * own, 60), inner - head - play - 2 * gap - (beside ? 0 : volume + gap), live && !screen), next, nextBy: true, queue: 1, high: 0, air: 0, apps: apps ? (apps <= column ? "named" : "signs") : null, row, key, play, corner };
  }
  /** What title, artist, time and album get with these parts. (Very low the rows stand closer, too: mediaStage.css.) */
  const left = (more: { next: boolean; apps: StagePlan["apps"]; tight: boolean }) => { const high = rows(target, more.tight); return inner - high.head - play - high.volume - (more.next ? high.next + (low ? 0 : 12) + gap : 0) - (more.apps ? high[more.apps] + gap : 0) - (more.tight ? 1.7 * gap - 6 : 3 * gap); };
  const largest = clamp(24, .108 * text, low ? 34 : 64), of = (title: number, lines: 1 | 2 = 1, clock = false) => wordsHeight({ title, lines, album: false, clock });
  // The apps' names never cost a long title its second line or the time; very low the title and play get smaller before the next one goes.
  const one = of(largest), spared = play - Math.min(play, 1.1 * target), needs = (parts: typeof last) => parts.tight && parts.next ? of(24) - spared : parts.apps === "named" ? of(largest, 2, live && !screen) : parts.apps ? of(LESS * largest, 2) : one;
  // From the most to the least: names of the apps, their signs, none of them; then closer rows, and only then no next title either.
  const kinds = apps ? [...(low || apps > text ? [] : ["named" as const]), "signs" as const, null] : [null], last: { next: boolean; apps: StagePlan["apps"]; tight: boolean } = { next: false, apps: null, tight: true };
  const more = [...kinds.map((kind) => ({ next, apps: kind, tight: false })), { next, apps: null, tight: true }, { ...last, tight: false }].find((parts) => left(parts) >= needs(parts)) ?? last;
  const lent = more.tight && more.next ? clamp(0, of(24) - left(more), spared) : 0;
  return { ...base, plate, text, loud: below(text), out: outOf(below(text), target), beside: false, tight: more.tight, ...words(largest, left(more) + lent, live && !screen), next: more.next, nextBy: !low, queue: 1, high: 0, air: 0, apps: more.apps, row, key, play: play - lent, corner };
}
