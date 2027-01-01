// Text of an agent or of another program, made safe to stand beside words of our own. Characters nobody sees, and those that
// turn the direction of what follows, can make a sentence or an address look like another one. In code they are shown as
// markers; in running text and in names they are left out here, at the one place every such text passes (one list for both:
// hiddenText.ts). Arabic and Hebrew need none of them, their letters carry their own direction; so that they never reorder a
// neighbour, each text stands in an isolated run (`apart` in a sentence, <bdi> or unicode-bidi in an element).
import { withoutHidden } from "../hiddenText";

export const readable = withoutHidden;

/** Letters that are written from right to left. */
const rightToLeft = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]|[\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
/** A name inside a sentence of ours: with such letters in a run of its own (first strong isolate), else as it is. */
export const apart = (text: string) => (rightToLeft.test(text) ? `\u2068${text}\u2069` : text);

/** Longer titles say nothing more in a list or a headline; the whole task stands in the conversation. */
const longest = 300;
/** A title, a folder, a step: one line of it. */
export function cleanLine(text: string | null | undefined): string {
  const line = readable((text ?? "").slice(0, longest * 4).replace(/\s+/g, " ")).trim();
  return line.length > longest ? `${line.slice(0, longest).trimEnd()}…` : line;
}
