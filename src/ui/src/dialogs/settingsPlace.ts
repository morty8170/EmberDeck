// Where the settings window was left: the open section and how far it was scrolled. Opened again without a target (the
// gear, the tray menu), the window comes back there, so on a touch panel nobody has to find their way back each time. A
// targeted opening (tour, help links, "Problem melden", a card's link) goes to its own section at the top and replaces
// what was remembered. Kept for this app session only (module state, like the reopen after a language change in
// i18n.ts): after a restart the settings start at the beginning again, and nothing is written to storage.
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

export type SettingsPlace = { tab: string; top: number };
/** Target for a deliberate opening at the beginning (the tour's steps that show the section list or the overview). */
export const settingsStart = "start";
let place: SettingsPlace = { tab: "", top: 0 };

/** How long the place is kept after closing. */
const keepMs = 5 * 60_000;
// On the page's own clock: Windows setting the time (after sleep, summer time) neither shortens nor prolongs it.
let closedAt: number | undefined;
export function rememberedSettingsPlace(): SettingsPlace {
  const away = closedAt === undefined ? 0 : performance.now() - closedAt;
  return away >= 0 && away <= keepMs ? place : { tab: "", top: 0 };
}
export function rememberSettingsPlace(tab: string, top: number) { place = { tab, top: Math.max(0, Math.round(top)) }; }
/** Tests only: start from the beginning again. */
export function forgetSettingsPlace() { closedAt = undefined; place = { tab: "", top: 0 }; }

/** The element that scrolls the open section: the section pane itself on the PC layout, the dialog's content on small
 *  panels (there the whole window scrolls). */
export function scrollerOf(start: HTMLElement | null): HTMLElement | null {
  for (let element = start; element; element = element.parentElement) {
    const overflow = getComputedStyle(element).overflowY;
    if (overflow === "auto" || overflow === "scroll") return element;
    if (element.classList.contains("dialog-content")) return element;
  }
  return null;
}

// Sections load parts later (phone and tablet, the problem report) or read the host first: the remembered position is
// tried again on each frame until the content is tall enough, for at most this long.
const restoreMs = 1500;

/** Keeps the remembered place up to date while the window is open and, on opening, scrolls back to `restoreTop`.
 *  Any touch, wheel or key stops the restore at once, so it never pulls the section away from under a finger. */
export function useSettingsPlace(anchor: RefObject<HTMLElement | null>, current: string, compact: boolean, restoreTop: number) {
  // Measure absence from closing, never from the last scroll while the user is still reading.
  useLayoutEffect(() => {
    closedAt = undefined;
    return () => { closedAt = performance.now(); };
  }, []);
  const restoring = useRef(restoreTop > 0);
  const section = useRef(current);
  section.current = current;
  const target = useRef(restoreTop);
  // Scroll back once, right after the window is first laid out (later section changes are the user's own).
  useLayoutEffect(() => {
    const box = scrollerOf(anchor.current), top = target.current;
    if (!box || top <= 0) { restoring.current = false; return; }
    restoring.current = true;
    const started = performance.now();
    let frame = 0, live = true;
    const stop = () => {
      if (!live) return;
      live = false;
      restoring.current = false;
      window.cancelAnimationFrame(frame);
      for (const name of interrupts) document.removeEventListener(name, stop, true);
      rememberSettingsPlace(section.current, box.scrollTop);
    };
    const step = () => {
      if (!live) return;
      box.scrollTop = top;
      if (Math.abs(box.scrollTop - top) < 2 || performance.now() - started > restoreMs) stop();
      else frame = window.requestAnimationFrame(step);
    };
    // Captured on the document: a key goes to the focused dialog, not to the scrolling element.
    for (const name of interrupts) document.addEventListener(name, stop, { capture: true, passive: true });
    step();
    return stop;
  }, [anchor]);
  // The section shown now, with where it is scrolled (switching sections can keep or clamp the offset).
  useLayoutEffect(() => {
    if (!restoring.current) rememberSettingsPlace(current, scrollerOf(anchor.current)?.scrollTop ?? 0);
  }, [anchor, current, compact]);
  // Every scroll of the open section is remembered (passive: scrolling stays smooth).
  useEffect(() => {
    const box = scrollerOf(anchor.current);
    if (!box) return;
    const record = () => { if (!restoring.current) rememberSettingsPlace(section.current, box.scrollTop); };
    box.addEventListener("scroll", record, { passive: true });
    return () => box.removeEventListener("scroll", record);
  }, [anchor, current, compact]);
}
const interrupts = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
