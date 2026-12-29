import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { textWidth } from "./textWidth";

/** The wording a card chose for a tile's name, knowing all its tiles and their room (widgets/direct/EvenTiles.tsx): shown
 * as it is where it is one of the options, on two lines too. */
export const ChosenWording = createContext<string | undefined>(undefined);

/** Index of the first option (longest first) whose width fits; the last option when none does. Without any tolerance: a text a
 * hundredth of a px wider than its room ends in "…" already. */
export function pickFitting(widths: number[], available: number): number {
  const index = widths.findIndex((w) => w <= available);
  return index < 0 ? widths.length - 1 : index;
}

const px = (value: string) => parseFloat(value) || 0;
/** A text's room to the fraction of a px. By `clientWidth`, a whole number, a text up to a px too wide counted as fitting
 * and ended in "…" though a shorter wording was there. */
function textRoom(element: HTMLElement, style: CSSStyleDeclaration): number {
  const width = px(style.width);
  return width ? width - (style.boxSizing === "border-box" ? px(style.paddingLeft) + px(style.paddingRight) : 0) : element.clientWidth;
}

/**
 * One line of text that shows the longest of several wordings that fits its space, e.g. "AMD Ryzen 7 7800X3D", then
 * "Ryzen 7 7800X3D", then "CPU". Measured again whenever the space changes (widget resized, window turned).
 */
export function FitLabel({ options, className, title, wraps = false, onShown }: { options: string[]; className?: string; title?: string;
  /** The text belongs to the element around it, which the stylesheet lets break onto a second line where it has the height:
   * the longest wording stays there, a shorter one shows only where it is held on one line too narrow for it. */
  wraps?: boolean;
  /** Says which wording shows (a control that has its own accessible name adds a short one to it), and which of the options it is. */
  onShown?: (text: string, at: number) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(0);
  const chosen = useContext(ChosenWording), given = chosen !== undefined && options.includes(chosen);
  const key = options.join("\u0000");
  useLayoutEffect(() => {
    const element = ref.current;
    const box = wraps ? element?.parentElement : element;
    if (!box) return;
    const measure = () => {
      const style = getComputedStyle(box), room = textRoom(box, style);
      // (Under 2 px it is there for screen readers only: a tile that shows nothing but its symbol.)
      if (wraps && (style.whiteSpace !== "nowrap" || room < 2)) { setIndex(0); return; }
      const closer = wraps ? px(style.letterSpacing) : 0;
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      setIndex(pickFitting(options.map((o) => textWidth(o, font) + closer * o.length), room));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    // One line or two is up to the button's height, which one short word does not follow.
    const button = wraps ? box.closest("button") : null;
    if (button) observer.observe(button);
    return () => observer.disconnect();
  }, [key, given, wraps]); // key stands for the options (a new array each render)
  const shown = given ? chosen : options[Math.min(index, options.length - 1)];
  useLayoutEffect(() => { onShown?.(shown, index); }, [onShown, shown, index]);
  return given ? shown : wraps ? <span ref={ref}>{shown}</span> : <span ref={ref} className={`fit-label ${className ?? ""}`} title={title}>{shown}</span>;
}
