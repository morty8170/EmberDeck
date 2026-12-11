import { useLayoutEffect, useRef, useState } from "react";

let canvas: HTMLCanvasElement | undefined;
function textWidth(text: string, font: string): number {
  const context = (canvas ??= document.createElement("canvas")).getContext("2d");
  if (!context) return 0;
  context.font = font;
  return context.measureText(text).width;
}

/** Index of the first option (longest first) whose width fits; the last option when none does. */
export function pickFitting(widths: number[], available: number): number {
  const index = widths.findIndex((w) => w <= available + 0.5);
  return index < 0 ? widths.length - 1 : index;
}

/**
 * One line of text that shows the longest of several wordings that fits its space, e.g. "AMD Ryzen 7 7800X3D", then
 * "Ryzen 7 7800X3D", then "CPU". Measured again whenever the space changes (widget resized, window turned).
 */
export function FitLabel({ options, className, title }: { options: string[]; className?: string; title?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [index, setIndex] = useState(0);
  const key = options.join("\u0000");
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const font = getComputedStyle(element).font;
      setIndex(pickFitting(options.map((o) => textWidth(o, font)), element.clientWidth));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [key]); // key stands for the options (a new array each render)
  return <span ref={ref} className={`fit-label ${className ?? ""}`} title={title}>{options[Math.min(index, options.length - 1)]}</span>;
}
