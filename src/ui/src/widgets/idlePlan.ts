// The PC's media card while nothing plays (PanelMusic.tsx): where its parts stand and how large they are, from the room of the
// card alone, as mediaPlan.ts does for the player. A larger card never shows less: the parts come in one order (the levels
// below), and more room only adds the next one. Pure: no page.
import type { MediaRoom } from "./mediaPlan";

export interface IdlePlan {
  /** The cover beside the words and buttons or above them; "plain": no room for one. */
  look: "beside" | "tall" | "plain";
  art: number; near: number; gap: number;
  /** Letters of the state and of the line below it (0: no room; the state goes only where the buttons alone fill the height). */
  title: number; line: number;
  /** "Weiterhören" in words in a row of its own, or as a play button before the apps. */
  resume: "row" | "icon" | null;
  /** Apps with a button of their own, "⋯" for the others; with their names, and how many stand beside each other. */
  apps: number; more: boolean; named: boolean; across: number;
  /** The offer to show the weather meanwhile. */
  offer: boolean;
  button: number;
}
/** What there is to show. `apps`: how many, `name`: px the widest needs with its name, `label`: px of "Weiterhören", `lines` of
 * text below the state (the last title one, a player's error two), `words`: the state's width in em. */
export interface IdleParts { apps: number; name: number; resume: boolean; label: number; lines: 0 | 1 | 2; words: number; offer: boolean }

const SPACE = 8, LEAST = { beside: 56, tall: 64 }, MOST = 6;
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

export function idlePlan({ width, height, target = 44 }: MediaRoom, parts: IdleParts): IdlePlan {
  // Before the card is measured: a usual one.
  if (!width || !height) return idlePlan({ width: 460, height: 236, target }, parts);
  const bare = height < target + 23, letters = bare ? 0 : clamp(15, 4 + .1 * height, 30), small = parts.lines && height >= (parts.lines > 1 ? 120 : 92) ? clamp(13, (parts.lines > 1 ? .5 : .62) * letters, 19) : 0;
  const words = letters * 1.25 + (small ? 2 + small * 1.3 * parts.lines : 0), gap = bare ? 0 : clamp(4, .05 * height, 16), near = clamp(10, .03 * width, 24);
  // More apps than a hand can count are in the window behind "⋯".
  const places = Math.min(parts.apps, MOST);
  const rowsIn = (space: number) => Math.max(1, Math.floor((space - words - gap + SPACE) / (target + SPACE)));

  /** The buttons in `column` px and up to `rows` rows, and how far down the order that reaches. */
  const buttons = (column: number, rows: number, cover: boolean) => {
    const most = Math.max(1, Math.floor((column + SPACE) / (target + SPACE)));
    // "Weiterhören" gets its words where that costs no app its place.
    const own = cover && parts.resume && rows > 1 && parts.label <= column && most * (rows - 1) >= places, shared = parts.resume && !own, left = rows - Number(own), room = most * left - Number(shared), whole = room >= places;
    const beside = shared ? places : Math.min(places, Math.floor((column + SPACE) / (parts.name + SPACE)));
    const named = whole && cover && (!places || (shared ? target + places * (parts.name + SPACE) <= column : beside > 0 && Math.ceil(places / beside) <= left));
    const used = Number(own) + (places ? Math.ceil((named ? places : places + Number(shared)) / Math.max(1, named ? beside : most)) : Number(shared));
    const offer = parts.offer && named && rows > used, shown = whole ? places : Math.max(0, room);
    const more = parts.apps > shown || (whole && parts.apps > MOST), apps = more ? Math.max(0, shown - 1) : shown;
    // The order: the way on, the apps one after the other, the cover, the words of the way on, the names, the offer.
    const level = 16 * (whole ? places : apps) + 8 * Number(whole && cover) + 4 * Number(own) + 2 * Number(named) + Number(offer);
    return { level, resume: own ? "row" as const : shared ? "icon" as const : null, apps, more, named, across: Math.max(1, named ? beside : most), offer, used: used + Number(offer) };
  };
  const beside = (art: number) => buttons(width - art - near, rowsIn(height), true), tall = (art: number) => buttons(width, rowsIn(height - art - gap), true);
  // (Beside a cover the state still has its whole line.)
  const covers = { beside: height >= LEAST.beside && (bare || width - LEAST.beside - near >= 13 * parts.words), tall: height >= LEAST.tall + 2 * gap + words + target };
  const plain = buttons(width, rowsIn(height), false), side = covers.beside ? beside(LEAST.beside) : plain, above = covers.tall ? tall(LEAST.tall) : plain;
  const flat = width >= 1.35 * height, look = plain.level >= Math.max(side.level, above.level) ? "plain" : (flat ? side.level >= above.level : side.level > above.level) ? "beside" : "tall";
  const picked = look === "plain" ? plain : look === "beside" ? side : above;

  // The cover takes what they leave.
  let art = 0, set = picked;
  if (look === "tall") art = Math.min(width, 420, height - words - 2 * gap - picked.used * (target + SPACE) + SPACE);
  if (look === "beside") {
    art = Math.min(height, .36 * width, 420);
    while (art > LEAST.beside && (set = beside(art)).level < picked.level) art = Math.max(LEAST.beside, art - 4);
    set = beside(art);
  }
  const column = width - (look === "beside" ? art + near : 0), free = height - (look === "tall" ? art + gap : 0) - words - gap;
  // A little larger where the height is there and the row still holds them.
  const share = (space: number, n: number) => Math.floor((space + SPACE) / Math.max(1, n)) - SPACE, icons = set.apps + Number(set.more) + Number(set.resume === "icon");
  const button = clamp(target, Math.min(share(free, set.used), set.named ? Infinity : share(column, Math.min(set.across, icons))), target * 1.16);
  return { look, art: Math.floor(art), near, gap, title: bare ? 0 : Math.max(13, Math.min(letters, column / parts.words)), line: small,
    resume: set.resume, apps: set.apps, more: set.more, named: set.named, across: set.across, offer: set.offer, button };
}
