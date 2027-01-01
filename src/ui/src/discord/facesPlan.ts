// How the people of a call share their room (Stage.tsx: the page, the window, the cards, a device's menu): round faces of one size, as
// large as the room lets them be in any number of rows, the name and what the person does below each; on a low card both stand beside
// the face, and where not even names fit the faces stand alone. A card with more people than places keeps the last one for "+N".
// Sizes in px. Pure: no page, tested in facesPlan.test.ts.

export interface Room { width: number; height: number }
export interface FacesPlan {
  /** How many beside each other, one place, the space between two rows. */
  cols: number; width: number; height: number; row: number;
  /** The face, the letters of the name (0: none) and of the line below it (0: none). */
  face: number; name: number; note: number;
  /** Name and line stand beside the face. */
  beside: boolean;
  /** What each name says; "für dich stumm" has no room, so "stumm" stands there. */
  names: string[]; short: boolean;
  /** People with a place, and how many are behind "+N". */
  shown: number; more: number;
}
export interface FacesOptions { /** The person's text size. */ scale?: number; /** A card: who has no place is behind "+N". */ chip?: boolean; /** The widest line below a name, and the widest of the short ones: where that is not whole there is no line. */ widest?: string; least?: string }

/** A finger's place; the space between two people and, at least, between two rows; the largest face, and the smallest one with a name. */
export const PLACE = 44, GAP = 4, ROW = 3;
const LARGEST = 200, NAMED = 30, SLACK = .5;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));
/** The letters below a face of this size. */
const nameOf = (face: number, scale: number) => clamp(13, 12 + .062 * face, 24) * scale, noteOf = (face: number, scale: number) => clamp(13, 12 + .026 * face, 17) * scale;
/** A face needs the room of its ring; the lines below it with the space above them. */
const RING = 1.1, LINE = 1.22, SMALL = 1.3, apart = (face: number) => Math.max(3, .1 * face - 1);

/** From this height on a row has the names below its faces. */
export const namedHeight = (scale: number) => NAMED * (RING + .1 + scale * .0757) + scale * 14.7 - 1;

/** A name for `room` px: whole, else without its last words (never ending in "of" or "von"), else the first half of a double one; null
 * when even that is wider. */
function shorter(name: string, room: number, px: (text: string) => number): string | null {
  const words = name.trim().split(/\s+/);
  for (let n = words.length; n; n--) {
    if (n > 1 && n < words.length && !/^[\p{Lu}\p{N}]/u.test(words[n - 1])) continue;
    const text = words.slice(0, n).join(" ");
    if (px(text) <= room) return text;
  }
  const [half] = words[0].split("-");
  return half.length > 2 && px(half) <= room ? half : null;
}

/** `names`: in their order; `em`: how wide a text is. null: the room is too small for them (without `chip`), so they scroll. */
export function facesPlan({ width: W, height: H }: Room, names: readonly string[], em: (text: string) => number, { scale = 1, chip, widest = "", least = "" }: FacesOptions = {}): FacesPlan | null {
  /** The best way for so many places, the last of them "+N" where not everybody has one. */
  const at = (places: number, shown: number): FacesPlan | null => {
    let best: FacesPlan | null = null, most = -1;
    const people = names.slice(0, shown);
    for (let cols = 1; cols <= places; cols++) {
      const rows = Math.ceil(places / cols), w = (W - (cols - 1) * GAP) / cols, h = (H - (rows - 1) * ROW) / rows;
      if (Math.min(w, h) < PLACE - SLACK) continue;
      const offer = (worth: number, plan: Pick<FacesPlan, "face" | "name" | "note" | "beside" | "names"> & { width: number; height: number }) => {
        // Rows that are full look calmer than one face below many.
        const calm = worth - .03 * plan.face * (cols * rows - places) / cols;
        if (calm <= most) return;
        most = calm;
        const high = Math.min(h, Math.max(PLACE, plan.height)), wide = Math.min(w, Math.max(PLACE, plan.width));
        best = { ...plan, cols, width: wide, height: high, row: clamp(ROW, (H - rows * high) / (rows + 1), 18), short: em(widest) * plan.note > (plan.beside ? wide - plan.face * RING - 12 : wide), shown, more: names.length - shown };
      };
      const fitted = (size: number, room: number) => {
        // The letters step back where a first name then stays whole.
        const whole = people.map((name) => room / em(name.trim().split(/\s+/)[0])).filter((each) => each >= 12.5), font = Math.max(12.5, Math.min(size, ...whole));
        return { font, names: people.map((name) => shorter(name, room, (text) => em(text) * font - .01) ?? name) };
      };
      for (const noted of [1, 0]) {
        const face = Math.min(LARGEST, w * .9, (h - scale * 14.7 - noted * Math.max(1, scale) * 15.6 + 1) / (RING + .1 + scale * .0757 + noted * Math.max(1, scale) * .0338));
        if (face < NAMED) continue;
        const { font, names: said } = fitted(nameOf(face, scale), w - 2), note = noted ? Math.min(Math.max(12, noteOf(face, scale)), w / Math.max(.1, em(least))) : 0, text = Math.max(...said.map(em)) * font + 6;
        if (noted && note < 12) continue;
        offer(face + 30 + noted * Math.min(64, .4 * face), { face, name: font, note, beside: false, names: said, width: Math.max(face * 1.42, text, em(widest) * note + 4), height: face * RING + apart(face) + font * LINE + note * SMALL });
      }
      const low = Math.min(64, h * .9), { font, names: said } = fitted(clamp(13, .28 * low, 16) * scale, w - low * RING - 15), text = Math.max(0, ...said.map(em)) * font;
      if (rows === 1 && H < 100 && font * LINE + 13 * scale * SMALL <= h && low * RING + 15 + Math.max(text, em(least) * 13 * scale) <= w)
        offer(low + 50, { face: low, name: font, note: 13 * scale, beside: true, names: said, width: low * RING + 24 + Math.max(text, em(widest) * 13 * scale), height: h });
      const bare = Math.min(w, h, 132) * .9;
      offer(bare, { face: bare, name: 0, note: 0, beside: false, names: [...people], width: bare * 1.2, height: bare * RING });
    }
    return best;
  };
  const all = names.length ? at(names.length, names.length) : null;
  if (all || !chip) return all;
  for (let shown = names.length - 1; shown > 0; shown--) { const plan = at(shown + 1, shown); if (plan) return plan; }
  return null;
}
