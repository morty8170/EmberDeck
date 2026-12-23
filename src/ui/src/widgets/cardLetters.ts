// The letters of a card on a phone or tablet: its text size and how wide words are in its font, for cards that reckon what
// has room before they draw it (games, Steam friends, GitHub).
import { useLayoutEffect, useState, type RefObject } from "react";
import { cardTextScale } from "../featureHooks";
import type { Measure } from "./direct/lines";
import { widthInEm } from "./letterWidths";

/** One measure per font and weight, so what it has measured is kept (direct/lines.ts). */
const rulers = new Map<string, Measure>();
function rulerOf(font: string, weight: number): Measure {
  const key = `${weight} ${font}`;
  if (!rulers.has(key)) rulers.set(key, (text) => widthInEm(text, weight, font, 14));
  return rulers.get(key)!;
}
/** The text size (design/cardText.css) and the letters at `ref`, read after every render: they may change without the card's
 * own component changing. `em`: a name (weight 620) and everything lighter, `bold`: a large number (650). A text has to be
 * drawn in the weight it is measured in: many fonts have no weight between, so the next one can be wider by a twentieth. */
export function useLetters(ref: RefObject<HTMLElement | null>): { scale: number; em: Measure; bold: Measure } {
  const [{ scale, font }, setLetters] = useState({ scale: 1, font: "" });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!ref.current) return;
    const next = { scale: cardTextScale(ref.current), font: getComputedStyle(ref.current).fontFamily };
    setLetters((old) => (old.scale === next.scale && old.font === next.font ? old : next));
  });
  return { scale, em: rulerOf(font, 620), bold: rulerOf(font, 650) };
}
