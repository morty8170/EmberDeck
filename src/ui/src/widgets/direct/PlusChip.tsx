// The shared "+N" of the direct controls (lane L9a fix round 2, rule 2 "Nur Blätter scrollen"): what does not fit a
// card becomes "+N", and tapping it opens the sheet with everything (widgets/sheet/WidgetSheet.tsx).
//
// API
//   fitCount(content, itemSize, gap, count): { shown, hidden, capacity }     pure
//   useFitCount(containerRef, itemSize, gap, count): { shown, hidden, capacity }
//     Measures the CONTENT box of the container (clientWidth/clientHeight minus its padding; on a smaller level of a
//     device card's body in screen px, levelZoom, so every level counts the same) and says how many entries
//     of `itemSize` (CSS px, with `gap` px between them, across and down) fit. When not all fit, the last place belongs
//     to "+N": shown = places − 1, hidden = count − shown. A container narrower than one entry still has one column (the
//     entry shrinks to the width – let it, e.g. grid `minmax(min(100%, <width>), 1fr)`); with only one place the entry
//     shows and "+N" shares that place (shown + 1 > capacity: put the chip beside the entry). Not laid out yet (0 × 0):
//     everything, so the first frame is never empty. Follows the container's size (ResizeObserver, window resize); the
//     element may appear later.
//   <PlusChip count onOpen ref? />   the "+N" button: at least 44 px, named „{n} weitere anzeigen“, its own control (a
//     plain button: inside a swipe or drag tile the tile still swipes from it, see README)
//
// Example:
//   const { shown, hidden } = useFitCount(listRef, { width: 52, height: 52 }, 8, people.length);
//   {people.slice(0, shown).map(…)}
//   {hidden > 0 && <PlusChip ref={moreRef} count={hidden} onOpen={() => setOpen(true)} />}
//   {open && <WidgetSheet title={…} returnFocus={moreRef} onClose={() => setOpen(false)}>…everyone…</WidgetSheet>}
import { useLayoutEffect, useState, type Ref, type RefObject } from "react";
import { t } from "../../i18n";
import { levelZoom, type CardSize } from "./controlStyle";
import "./plusChip.css";

export interface FitCount { shown: number; hidden: number; capacity: number }

export function fitCount(content: CardSize, itemSize: CardSize, gap: number, count: number): FitCount {
  if (!(content.width > 0) || !(content.height > 0)) return { shown: count, hidden: 0, capacity: 0 };
  // A container narrower than one entry still has one column: the entry shrinks to its width (an iPhone card at 3
  // columns has about 85 px); only the height decides whether a row fits.
  const cols = Math.max(1, Math.floor((content.width + gap) / (itemSize.width + gap)));
  const rows = Math.max(0, Math.floor((content.height + gap) / (itemSize.height + gap)));
  const capacity = cols * rows;
  if (count <= capacity) return { shown: count, hidden: 0, capacity };
  // The last place belongs to "+N" – unless that would leave no entry: with one place the entry shows and the chip
  // shares that place (shown + 1 > capacity; the widget puts the chip beside the entry).
  const shown = capacity === 1 ? 1 : Math.max(0, capacity - 1);
  return { shown, hidden: count - shown, capacity };
}

const contentBox = (el: HTMLElement): CardSize => {
  const s = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const zoom = levelZoom(el);
  return { width: (el.clientWidth - px(s.paddingLeft) - px(s.paddingRight)) * zoom, height: (el.clientHeight - px(s.paddingTop) - px(s.paddingBottom)) * zoom };
};

export function useFitCount(containerRef: RefObject<HTMLElement | null>, itemSize: CardSize, gap: number, count: number): FitCount {
  const [box, setBox] = useState<CardSize>({ width: 0, height: 0 });
  // The container, looked for after every render (it may appear later); setEl changes nothing while it stays.
  const [el, setEl] = useState<HTMLElement | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { setEl((before) => (before === containerRef.current ? before : containerRef.current)); });
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const next = contentBox(el);
      setBox((old) => (old.width === next.width && old.height === next.height ? old : next));
    };
    measure();
    window.addEventListener("resize", measure);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver === "function") { observer = new ResizeObserver(measure); observer.observe(el); }
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, [el]);
  return fitCount(box, itemSize, gap, count);
}

export function PlusChip({ count, onOpen, ref }: { count: number; onOpen: () => void; ref?: Ref<HTMLButtonElement> }) {
  const name = t("{n} weitere anzeigen", { n: count });
  return <button ref={ref} type="button" className="plus-chip" aria-label={name} title={name} onClick={onOpen}>+{count}</button>;
}
