import type { ReactNode } from "react";

/** The way through a phone's menus breaks after an arrow, never before it. */
export const keepArrows = (text: string) => text.replaceAll(" → ", "\u00a0→ ");

/** A sentence with the words to look for on the phone in bold: "Öffne **Einstellungen**." The marks stay in the text (and
 * in its translation), so a word keeps its emphasis wherever a language puts it. `sign`: what the last of these words looks like
 * there, drawn beside it. */
export function Marked({ text, sign }: { text: string; sign?: ReactNode }) {
  const parts = keepArrows(text).split("**"), last = parts.length - 2;
  return <>{parts.map((part, i) => {
    const word = i % 2 ? <strong key={i}>{part}</strong> : part;
    return sign && i === last ? <span key={i} className="marked-sign">{word}{sign}</span> : word;
  })}</>;
}
