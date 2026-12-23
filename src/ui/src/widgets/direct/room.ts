// The room of a card's content on a phone or tablet, for cards that choose their cells and letters themselves (LevelCells.tsx,
// PowerPlanDevice.tsx), and how wide texts are in the device's own font, whatever font that is.
import { useCallback, useLayoutEffect, useState, type RefObject } from "react";
import { nameWidth } from "../../evenRow";
import { cardTextScale } from "../../featureHooks";
import { levelZoom, type CardSize } from "./controlStyle";
import { contentBox } from "./PlusChip";

let pen: CanvasRenderingContext2D | null | undefined;
const rulers = new Map<string, (text: string) => number>();
/** The width of a text in em, measured at `px` (small letters are drawn a little wider). */
export function ruler(family: string, px = 20): (text: string) => number {
  const font = `620 ${px}px ${family}`;
  let em = rulers.get(font);
  if (!em) {
    const known = new Map<string, number>();
    rulers.set(font, em = (text) => {
      let width = known.get(text);
      if (width === undefined) {
        // Values change all day: they never fill the memory of a page that stays open.
        if (known.size > 499) known.clear();
        if (pen === undefined) pen = document.createElement("canvas").getContext("2d");
        if (pen) pen.font = font;
        known.set(text, width = pen ? pen.measureText(text).width / px : nameWidth(text, 1));
      }
      return width;
    });
  }
  return em;
}

/** In px (the level of the card's body counted in). `text`: the person's text size, `scale`: as much of it as this card
 * grants (design/cardText.css), `grown`: with the page's growth (--font-scale). `gap`: the element's own. */
export interface Room extends CardSize { text: number; scale: number; grown: number; font: string; gap: number }
export function useRoom(ref: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>({ width: 0, height: 0, text: 1, scale: 1, grown: 1, font: "sans-serif", gap: 0 });
  const measure = useCallback(() => {
    if (!ref.current) return;
    const style = getComputedStyle(ref.current), size = (name: string) => parseFloat(style.getPropertyValue(name)) || 1;
    const next: Room = { ...contentBox(ref.current), text: size("--text-user"), scale: cardTextScale(ref.current), grown: size("--font-scale"), font: style.fontFamily || "sans-serif",
      gap: (parseFloat(style.columnGap) || 0) * levelZoom(ref.current) };
    setRoom((old) => (Object.keys(next) as (keyof Room)[]).every((key) => old[key] === next[key]) ? old : next);
  }, [ref]);
  // After every render on purpose: the text size may change without the card's size.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref, measure]);
  return room;
}
