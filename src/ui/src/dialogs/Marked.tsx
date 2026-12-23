/** The way through a phone's menus breaks after an arrow, never before it. */
export const keepArrows = (text: string) => text.replaceAll(" → ", "\u00a0→ ");

/** A sentence with the words to look for on the phone in bold: "Öffne **Einstellungen**." The marks stay in the text (and
 * in its translation), so a word keeps its emphasis wherever a language puts it. */
export function Marked({ text }: { text: string }) {
  return <>{keepArrows(text).split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}</>;
}
