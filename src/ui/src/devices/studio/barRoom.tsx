// How much the studio's bars say is decided by what fits, not by a width in pixels: a copy that nobody sees is drawn with
// less and less until it has room. So it is right in every language, text size and window, and it is the same for every
// device, side and card. The copy is only there for that moment: nothing in the window exists twice.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

const ownRoom = (bar: HTMLElement) => bar.clientWidth;
/** "snug" leaves nothing out, it only has less air. */
const said = (step: string) => step.replace(" snug", "");

/** The first of these steps whose copy fits into the room, or the last one. A step is a list of what is left out (data-less,
 * see bars.css). The copy holds everything that may ever stand there, so the step never depends on what does; `words` says
 * what it is made of, and it is drawn again when that changes. `least`: what the bar has in this window and in every wider
 * one, where that is not the same (BottomBar.tsx): a wider window never says less. */
export function useStep<Room extends HTMLElement>(steps: readonly string[], words: string, least = ownRoom) {
  const room = useRef<Room>(null), row = useRef<HTMLDivElement>(null), letters = useRef<HTMLElement>(null);
  const [sizes, setSizes] = useState(""), [found, setFound] = useState({ step: steps[0], from: "" });
  const now = `${sizes} ${words}`;
  useLayoutEffect(() => {
    const bar = room.current, copy = row.current;
    if (!bar || !copy) return;
    const fitting = (px: number) => steps.find((less) => { copy.dataset.less = less; return copy.offsetWidth <= px; }) ?? steps[steps.length - 1];
    const here = fitting(bar.clientWidth), steady = fitting(least(bar));
    setFound({ step: said(here) === said(steady) ? here : steady, from: now });
  }, [steps, now, least]);
  useLayoutEffect(() => {
    const bar = room.current, sign = letters.current;
    if (!bar || !sign || typeof ResizeObserver === "undefined") return;
    // Another room or text size: measured before the next picture, so nobody sees the bar with more than fits.
    const size = new ResizeObserver(() => flushSync(() => setSizes(`${bar.clientWidth} ${sign.offsetWidth}`)));
    size.observe(bar);
    size.observe(sign);
    return () => size.disconnect();
  }, []);
  const copy = (className: string, children: ReactNode) => <div className="st-copy" aria-hidden="true"><i ref={letters}>Mm</i>{found.from !== now && <div ref={row} className={className}>{children}</div>}</div>;
  return { room, step: found.step, copy };
}

/** As much of the chosen card's name as its room holds (`data-face`, see bars.css): with its symbol, alone, on one line where
 * a word of it is too long, and where hardly a word fits only the symbol. The room itself is the same for every card. */
export function useNameFace(name: string) {
  const room = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = room.current, words = el?.querySelector("strong");
    if (!el || !words) return;
    // Letters stand a little out of their line, the more the larger they are: only a whole line more is too much.
    const wide = () => words.scrollWidth > words.clientWidth, whole = (face: string) => { el.dataset.face = face; return !wide() && words.scrollHeight < words.clientHeight * 1.3; };
    const fit = () => {
      const letters = el.clientWidth / parseFloat(getComputedStyle(el).fontSize);
      if (letters >= 4.5 && (whole("both") || whole("name"))) return;
      el.dataset.face = letters >= 5.5 ? wide() ? "line" : "name" : el.clientWidth >= 20 ? "sign" : "none";
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const size = new ResizeObserver(fit);
    size.observe(el);
    return () => size.disconnect();
  }, [name]);
  return room;
}
