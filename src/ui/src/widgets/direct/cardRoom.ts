// The room a widget has on a phone or tablet, for the ones that reckon their layout from it (SoloTile.tsx, the Discord card
// remote/DiscordCard.tsx): size, the person's text size and font, and how wide a text is in that font.
import { useCallback, useLayoutEffect, useState, type RefObject } from "react";
import { useProfile } from "../../DeckContext";
import { nameWidth } from "../../evenRow";
import { levelZoom } from "./controlStyle";

export interface CardRoom { width: number; height: number; scale: number; font: string }

/** The size of the box, in screen px whatever level the card's body has (controlStyle.ts levelZoom). Measured after every
 * render and whenever it changes. Until it is laid out: a usual card, so the first frame is never empty. */
export function useCardRoom(box: RefObject<HTMLElement | null>): CardRoom {
  // The text size may change without the card's size: the layout brings it.
  useProfile();
  const [room, setRoom] = useState<CardRoom>({ width: 160, height: 120, scale: 1, font: "sans-serif" });
  const measure = useCallback(() => {
    const el = box.current;
    if (!el?.clientWidth || !el.clientHeight) return;
    const zoom = levelZoom(el), style = getComputedStyle(el);
    const next = { width: el.clientWidth * zoom, height: el.clientHeight * zoom, scale: parseFloat(style.getPropertyValue("--text-user")) || 1, font: style.fontFamily };
    setRoom((old) => (Object.keys(next) as (keyof CardRoom)[]).every((key) => old[key] === next[key]) ? old : next);
  }, [box]);
  // After every render on purpose.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [box, measure]);
  return room;
}

export { linesOf } from "../../textWidth";

const known = new Map<string, number>();
let pen: CanvasRenderingContext2D | null | undefined;
/** The width of a text (em), measured once and at a small size, where it matters: a device may have any font. The page's
 * digits are all as wide as a zero (design/dashboard.css), and a browser may round every letter to whole pixels. */
export function textEm(text: string, weight: number, family: string): number {
  const font = `${weight} 12px ${family}`, key = `${font}|${text}`;
  let width = known.get(key);
  if (width === undefined) {
    pen ??= document.createElement("canvas").getContext("2d");
    if (pen) pen.font = font;
    // Names that change all day (channels, people) never fill the memory of a page that stays open.
    if (known.size > 500) known.clear();
    known.set(key, width = (pen ? pen.measureText(text.replace(/\d/g, "0")).width / 12 * 1.02 : 0) || nameWidth(text, 1));
  }
  return width;
}
