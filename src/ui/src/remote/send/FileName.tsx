// The name of a photo or file in one line. A long one loses its middle, never its last letters: they hold its number and its
// ending. Measured in the letters it is written in, because a cut made by the style leaves a gap behind the dots.
import { useLayoutEffect, useRef, useState } from "react";
import { textWidth } from "../../textWidth";

const TAIL = 9;
/** `name` as far as it fits into `room` px. */
export function middle(name: string, room: number, width: (text: string) => number): string {
  const letters = [...name];
  if (letters.length <= TAIL + 1 || width(name) <= room) return name;
  const cut = (head: number) => `${letters.slice(0, head).join("").trimEnd()}…${letters.slice(-TAIL).join("")}`;
  let fits = 1, most = letters.length - TAIL - 1;
  while (fits < most) {
    const head = Math.ceil((fits + most) / 2);
    if (width(cut(head)) <= room) fits = head; else most = head - 1;
  }
  return cut(fits);
}

/** One observer for all rows: their width changes together, their height with the text size. */
const fitting = new WeakMap<Element, () => void>();
let observer: ResizeObserver | null | undefined;
function onResize(element: Element, fit: () => void): () => void {
  observer ??= typeof ResizeObserver === "function" ? new ResizeObserver((entries) => { for (const { target } of entries) fitting.get(target)?.(); }) : null;
  fitting.set(element, fit);
  observer?.observe(element);
  return () => { fitting.delete(element); observer?.unobserve(element); };
}

export function FileName({ name }: { name: string }) {
  const box = useRef<HTMLSpanElement>(null), [shown, setShown] = useState(name);
  useLayoutEffect(() => {
    const element = box.current!;
    const fit = () => {
      const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(element), font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
      setShown(middle(name, element.clientWidth, (text) => textWidth(text, font)));
    };
    fit();
    return onResize(element, fit);
  }, [name]);
  // Whole for whoever hears it, and on touching it with a mouse.
  return <span ref={box} className="send-name" title={name}>{shown === name ? name : <><span aria-hidden="true">{shown}</span><span className="sr-only">{name}</span></>}</span>;
}
