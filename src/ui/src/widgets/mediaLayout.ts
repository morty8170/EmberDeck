// Which form and which parts the media card of a phone or tablet gets in a card of a given size: the player
// (MediaDirect.tsx) and the card while nothing plays (DeviceMusic.tsx) share the forms, so the card keeps its look when
// the music starts or ends. mediaDirect.css has one block per form.
import { nameWidth } from "../evenRow";
import type { CardSize } from "./direct/controlStyle";

/** How the parts stand in the card:
 * "stack" cover beside the buttons, the title below (the smallest cards) · "row" cover beside names over buttons, the
 * timeline between them · "below" the same with the timeline under both · "foot" the timeline and the buttons under cover
 * and names · "bar" cover, names, buttons side by side, the timeline under the names · "large" everything beside a large
 * cover · "tall" one column. */
export type MediaForm = "stack" | "row" | "below" | "foot" | "bar" | "large" | "tall";
export interface MediaLayout {
  form: MediaForm;
  time: boolean;
  /** Shuffle, repeat and the album. */
  modes: boolean;
  /** With buttons, while Spotify plays: its heart and library beside the rest (else in the sheet). */
  extras: boolean;
  /** Spotify's next titles too. */
  next: boolean;
  /** Two rows of buttons: previous and next large, the others below. */
  split: boolean;
  /** Room for two buttons only: previous steps out of sight (the swipe and the sheet do the same). */
  tuck: boolean;
  /** Room for the one-time hint in the artist's line. */
  hint: boolean;
}

/** The player's layout in a card of this size (its inner box in px). `timeline`: the title has a length (a radio station
 * has none). A card that is larger both ways shows at least the same parts (mediaLayout.test.ts). */
export function mediaLayout({ width, height }: CardSize, buttons: boolean, { timeline = true, spotify = false } = {}): MediaLayout {
  const ratio = width / height, wide = width >= 560;
  const extras = spotify && buttons && (width >= 710 ? height >= 236 : width >= 460 ? height >= 300 : width >= 376 && height >= 560);
  // One column, once its cover is about as large as beside the names, which then have the whole width.
  const tall = height >= 172 && (width < 188 || ratio < (width < 276 ? 1.06 : timeline ? .87 : 1.2));
  // Nearly square: the timeline and the buttons over the whole width, so the cover stays large and nothing is left empty
  // (Spotify's two buttons more would take the cover's room beside it on wider cards too).
  const square = !timeline ? height >= 172 && ratio < 1.55 : wide && extras ? height >= 236 && width - height < 280
    : buttons || wide ? height >= 236 && ratio < 1.42 : height >= 196 && ratio < 1.35;
  const form: MediaForm = tall ? "tall" : width < 188 ? "stack"
    : width < 276 || square || (!wide && height >= 300) || (buttons && width < 372 && height >= 163) ? "foot"
    : wide ? (height >= 236 ? "large" : height < 168 || width >= 780 ? "bar" : "row")
    : !buttons && width >= 438 && height < 196 ? "bar" : timeline && height >= 196 ? "below" : "row";
  const time = timeline && (wide || form === "bar" ? height >= 98 : width < 276 ? height >= 300
    : height >= 236 || (width >= (buttons ? 372 : 276) && height >= 196) || (width >= (buttons ? 372 : 340) && height >= 168));
  // (On narrow cards they take a second row of buttons: not before the cover has the whole width above both.)
  const modes = wide ? height >= 236 : height >= (width < 276 ? 430 : 300);
  // Very tall: the buttons grow into a second row instead of leaving a hole.
  const split = (tall && modes && (height >= 2.2 * width || (!buttons && width < 276))) || (extras && width < 460);
  return { form, time, modes, extras, next: extras && height >= (width < 500 ? 760 : 640), split,
    tuck: form === "stack", hint: tall || (width >= 276 && height >= 140) };
}

/** The width in em a title needs to stand whole on `lines` lines; without them that of its longest word, which the title
 * is never too large for (mediaDirect.css: --one, --two, --three, --word). A line ends after a space or a hyphen, in a file
 * name after "_" too. */
export function titleWidth(title: string, lines = Infinity): number {
  const em = (text: string) => nameWidth(text.replace(/\s/g, "\u00a0"));
  // Each part up to the next place a line may end: with the space after it, and as wide as it is at the end of a line.
  const parts = (title.match(/[^\s_-]*[\s_-]*/g) ?? []).filter((part) => part.trim()).map((part) => [em(part), em(part.trimEnd())]);
  const fits = (room: number) => {
    let line = 1, used = 0;
    for (const [whole, seen] of parts) {
      if (used && used + seen > room) { line++; used = 0; }
      used += whole;
    }
    return line <= lines;
  };
  let low = Math.max(1, ...parts.map(([, seen]) => seen)), high = parts.reduce((sum, [whole]) => sum + whole, low);
  if (fits(low)) high = low;
  while (high - low > .005) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle; else low = middle;
  }
  return Math.round(high * 100) / 100;
}

/** The form while nothing plays: the player's without a timeline; the apps' buttons stand under the names where the
 * player's stand beside them, which leaves room for their names. `row`: there are buttons at all. */
export function idleForm(size: CardSize, buttons: boolean, row: boolean): MediaForm {
  const { form } = mediaLayout(size, buttons, { timeline: false });
  if (!row) return size.width < Math.max(276, 1.45 * size.height) ? "tall" : form === "large" ? form : "row";
  return form === "bar" ? "row" : form;
}
