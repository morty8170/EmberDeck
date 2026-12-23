// The choices of a device's settings, laid out by how wide their words are in the font the person sees. evenRow.ts only
// estimates that, always a little too much. In this narrow column it decides whether three answers stand beside each other
// and whether the name of a choice has room beside them (deviceSettings.css), in every language alike.
import type { CSSProperties, ReactNode } from "react";
import { ChoiceChips } from "../../../dialogs/controls";
import { emWidth } from "../../../textWidth";

type Em = (text: string) => number;
/** An answer longer than "Automatisch" may take two lines, broken at a space, as in evenRow.ts. */
function answerWidth(answer: string, em: Em): number {
  const words = answer.split(" ");
  if (answer.length <= 12 || words.length < 2) return em(answer);
  return Math.min(...words.slice(1).map((_, i) => Math.max(em(words.slice(0, i + 1).join(" ")), em(words.slice(i + 1).join(" ")))));
}
/** The widest of these texts in em, a little more than measured because the browser rounds. */
function widest(texts: readonly string[], width: (text: string, em: Em) => number): string {
  const em = emWidth(600, 14);
  return (1.02 * Math.max(...texts.map((text) => width(text, em)))).toFixed(2);
}
const room = (vars: Record<string, string>) => vars as CSSProperties;

/** The app's chips; the answers stand below each other only where they really do not fit beside each other. */
export function Choice<T extends string | number>({ options, ...choice }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void; columns?: number;
}) {
  return <div style={room({ "--row-answer": widest(options.map(([, answer]) => answer), answerWidth) })}><ChoiceChips options={options} {...choice} /></div>;
}

/** What everyone looks for first: choices below each other, all equally wide. In a low window their names stand beside them
 * where both have room, so the group they are in can be open from the start (openGroup.ts). */
export function Rows({ names, answers, children }: { names: readonly string[]; answers: readonly string[]; children: ReactNode }) {
  return <div className="device-settings-rows" style={room({ "--row-name": widest(names, (name, em) => em(name)), "--row-answer": widest(answers, answerWidth) })}>{children}</div>;
}
