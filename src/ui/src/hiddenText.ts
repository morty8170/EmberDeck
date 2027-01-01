// Signs nobody sees in a text, in one list for every place that shows what an agent or another program wrote: the approval
// dialog and code in an answer show each as a marker (revealHidden), running text and names leave it out (withoutHidden).
//
// The list is Unicode's own, so it cannot forget one: everything a font draws as nothing (Default_Ignorable_Code_Point: zero
// width, fillers, variation selectors, tag characters), everything that turns the direction of the text (Bidi_Control),
// control and format characters (Cc, Cf) and the two separators of lines and paragraphs. Checked over every character that
// exists (hiddenText.test.ts).
//
// Two things pass. Tab and line feed, and the few format characters that everybody sees: number signs of Arabic, Syriac and
// Kaithi. And an ordinary emoji as a whole: a warning sign or a family is written with a variation selector (U+FE0F) and joiners
// (U+200D), but only there – one more, or one behind a letter, is hidden text like any other.

const person = String.raw`\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?`;
const emoji = String.raw`${person}(?:\u200D${person})*|[0-9#*]\uFE0F\u20E3`;
const seen = String.raw`[\t\n\u0600-\u0605\u06DD\u070F\u0890\u0891\u08E2\u{110BD}\u{110CD}]`;
const unseen = String.raw`(?!${seen})[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cc}\p{Cf}\u2028\u2029]`;
const either = new RegExp(`(${unseen})|${emoji}`, "gu"), any = new RegExp(unseen, "u");

/** The text with every sign nobody sees shown as ⟦U+XXXX⟧, and whether there was one. */
export function revealHidden(text: string): { text: string; hidden: boolean } {
  if (!any.test(text)) return { text, hidden: false };
  let hidden = false;
  const shown = text.replace(either, (found, sign: string | undefined) => {
    if (sign === undefined) return found;
    hidden = true;
    return `⟦U+${sign.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟧`;
  });
  return { text: shown, hidden };
}

/** Scripts in which a joiner between two letters is part of the spelling (Persian, the languages of India). */
const joining = String.raw`[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}]`;
const spelled = new RegExp(`(${joining}[\\u200C\\u200D](?=${joining}))|(${unseen})|${emoji}`, "gu");
/** The text without them, for sentences, names and labels: what is read is then what is written. */
export const withoutHidden = (text: string): string =>
  any.test(text) ? text.replace(spelled, (found, _letter: string | undefined, sign: string | undefined) => (sign === undefined ? found : "")) : text;
