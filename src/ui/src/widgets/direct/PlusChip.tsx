// The shared "+N" of the direct controls ("Nur Blätter scrollen"): what does not fit a card becomes "+N", and tapping it
// opens the sheet with everything (widgets/sheet/WidgetSheet.tsx). How many entries fit is counted by the lists
// (FitList.tsx) and the even tiles (EvenTiles.tsx).
//   <PlusChip count onOpen ref? />   the "+N" button: at least 44 px, named „{n} weitere anzeigen“, its own control (a
//     plain button: inside a swipe or drag tile the tile still swipes from it, see README)
//   <AddChip label onAdd corner? />   the plus for a new entry
//   contentBox(el)   the room inside an element, as the lists count it
import type { ReactNode, Ref } from "react";
import { Plus } from "lucide-react";
import { t } from "../../i18n";
import { levelZoom, type CardSize } from "./controlStyle";
import "./plusChip.css";

/** The content box of an element in screen px (its padding taken off, its body's level counted in). */
export const contentBox = (el: HTMLElement): CardSize => {
  const s = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const zoom = levelZoom(el);
  return { width: (el.clientWidth - px(s.paddingLeft) - px(s.paddingRight)) * zoom, height: (el.clientHeight - px(s.paddingTop) - px(s.paddingBottom)) * zoom };
};

/** `pop`: its number jumps once (an entry came that the card does not show). */
export function PlusChip({ count, context, onOpen, pop, ref }: { count: number; context?: { title: string; icon: ReactNode }; onOpen: () => void; pop?: boolean; ref?: Ref<HTMLButtonElement> }) {
  const action = t("{n} weitere anzeigen", { n: count });
  const name = context ? `${context.title} · ${action}` : action;
  return <button ref={ref} type="button" className="plus-chip" aria-label={name} title={name} onClick={onOpen}>
    {context && <span className="plus-context" aria-hidden="true">{context.icon}</span>}{pop ? <span data-pop="">+{count}</span> : <>+{count}</>}
  </button>;
}

/** What a plus on a card or in a sheet's head adds, and what opens the form (it gets the button, for the way back). */
export interface AddEntry { label: string; onAdd: (opener: HTMLElement) => void }
/** The plus for a new entry: a circle in the accent colour, so it never looks like "+N" (a number on a grey surface).
 * `corner`: in the corner of a card whose only entry fills it. */
export function AddChip({ label, onAdd, corner }: AddEntry & { corner?: boolean }) {
  return <button type="button" className="add-chip" data-corner={corner || undefined} aria-label={label} title={label} onClick={(event) => onAdd(event.currentTarget)}><i aria-hidden="true"><Plus /></i></button>;
}
