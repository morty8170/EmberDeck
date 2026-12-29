// How an editor comes and goes: the card flies out of its place in the dashboard and back, and the keyboard goes on where it came
// from. And where the focus goes inside, only while the keyboard is in use. Shared by both editors.
import { useEffect, useEffectEvent, useRef } from "react";

export const layerOf = () => document.querySelector<HTMLElement>(".we-layer");
/** The keyboard moves about the page now (inputKind.ts): only then the focus goes along with what opens and closes. */
export const byKeyboard = () => document.documentElement.hasAttribute("data-ring");
export const calm = () => !!document.querySelector(".app.reduce-motion, .app.game-running") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
export const focusOn = (selector: string) => { if (byKeyboard()) window.setTimeout(() => document.querySelector<HTMLElement>(`.we-layer ${selector}`)?.focus()); };
export const focusPart = (id: string | undefined) => focusOn(id ? `[data-part="${CSS.escape(id)}"]` : ".we-search input");
/** A step back or forth may take the part the keyboard stands on: then it stands on the one at the same place, or in the
 * search when none is left. */
export function keepFocus() {
  if (!byKeyboard()) return;
  const all = () => [...document.querySelectorAll<HTMLElement>(".we-layer [data-part]")], at = all().indexOf(document.activeElement as HTMLElement);
  window.setTimeout(() => {
    const now = document.activeElement, list = all();
    if (now && now !== document.body && !now.matches(".we-layer, :disabled")) return;
    (list[Math.min(Math.max(0, at), list.length - 1)] ?? document.querySelector<HTMLElement>(".we-layer .we-search input"))?.focus();
  });
}

/** `id`: the card. `from`: what had the focus before. `slot`: its empty place in the dashboard. Gives back whether it leaves already,
 * and what makes it leave. */
export function useWay({ id, from, slot, onClose }: { id: string; from?: Element | null; slot: () => HTMLElement | null; onClose: () => void }) {
  const leaving = useRef(false), keyboard = useRef(byKeyboard());
  const fly = (back: boolean): Animation | null => {
    const card = layerOf()?.querySelector<HTMLElement>(".we-card"), place = slot()?.getBoundingClientRect(), own = card?.getBoundingClientRect();
    if (!card?.animate || !place?.width || !own?.width || calm() || keyboard.current) return null;
    const there = { transform: `translate(${place.left - own.left}px, ${place.top - own.top}px) scale(${place.width / own.width}, ${place.height / own.height})` }, here = { transform: "none" };
    return card.animate(back ? [here, there] : [there, here], { duration: back ? 190 : 260, easing: "cubic-bezier(.23,1,.32,1)", fill: back ? "forwards" : "none" });
  };
  const leave = () => {
    layerOf()?.toggleAttribute("data-leaving", true);
    const way = fly(true);
    if (!way) { onClose(); return; }
    // Once: a second call would close an editor that was opened again right after.
    let over = false;
    const end = () => { if (!over) { over = true; onClose(); } };
    way.onfinish = way.oncancel = end;
    window.setTimeout(end, 400);
  };
  const enter = useEffectEvent(() => { fly(false); if (!keyboard.current) layerOf()?.focus({ preventScroll: true }); });
  useEffect(() => {
    enter();
    return () => {
      // The keyboard goes on where it came from; the card itself is there again, drawn anew.
      window.setTimeout(() => {
        const item = document.querySelector(`.workspace [gs-id="${CSS.escape(id)}"]`), back = from instanceof HTMLElement && from.isConnected && from !== document.body ? from : item?.querySelector<HTMLElement>(".card-pencil") ?? item?.querySelector<HTMLElement>(":scope > .widget");
        if (!back || (document.activeElement && document.activeElement !== document.body)) return;
        if (back.tabIndex < 0 && !back.hasAttribute("tabindex")) back.tabIndex = -1;
        back.focus({ preventScroll: true });
      });
    };
  }, [from, id]);
  return { leaving, leave };
}
