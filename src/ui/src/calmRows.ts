// A list somebody looks at while the host takes entries out of it (requests decided elsewhere, notices whose occasion has
// passed): an entry folds away instead of letting the others jump, nothing moves while a finger is down, and the keyboard
// focus goes on to the neighbour. The rows carry the class (styles/banners.css), a button inside a cover of its own; what
// the user deletes goes at once, as before.
import { useEffect, useLayoutEffect, useState } from "react";

/** How long a row folds away (the transition of .calm-row.going, a little longer). */
export const foldMs = 240;
export const calmRow = (going: boolean) => (going ? "calm-row going" : "calm-row");

/** The entries as they are drawn: one that is gone from `items` stays in its place for the moment it folds away
 * (`going`). */
export function useCalmRows<T>(items: readonly T[], id: (item: T) => string): { item: T; going: boolean }[] {
  const ids = items.map(id).join("\n");
  const [known, setKnown] = useState(ids), [drawn, setDrawn] = useState<readonly T[]>(items);
  const [held, setHeld] = useState(false);
  if (known !== ids && !held) {
    const next = [...items], here = new Set(items.map(id));
    // What is gone keeps its place: behind the entry it stood behind.
    drawn.forEach((row, i) => { if (!here.has(id(row))) next.splice(i ? next.findIndex((other) => id(other) === id(drawn[i - 1])) + 1 : 0, 0, row); });
    setKnown(ids);
    setDrawn(next);
  }
  const listed = new Set(known.split("\n")), fresh = new Map(items.map((item) => [id(item), item]));
  const rows = drawn.map((row) => ({ item: fresh.get(id(row)) ?? row, going: !listed.has(id(row)) }));
  const folding = rows.some((row) => row.going);
  useEffect(() => {
    const down = () => setHeld(true), up = () => setHeld(false);
    window.addEventListener("pointerdown", down, true);
    for (const end of ["pointerup", "pointercancel"]) window.addEventListener(end, up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      for (const end of ["pointerup", "pointercancel"]) window.removeEventListener(end, up, true);
    };
  }, []);
  useEffect(() => {
    if (!folding) return;
    const timer = window.setTimeout(() => setDrawn((now) => now.filter((row) => new Set(known.split("\n")).has(id(row)))), foldMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folding, known]);
  useLayoutEffect(() => {
    const at = document.activeElement?.closest(".calm-row.going");
    if (!at) return;
    const rows = [...at.parentElement!.children].filter((row) => row === at || row.matches(".calm-row:not(.going)")), i = rows.indexOf(at);
    ((rows[i + 1] ?? rows[i - 1])?.querySelector("button") ?? at.closest<HTMLElement>('[role="dialog"]'))?.focus();
  }, [known]);
  return rows;
}
