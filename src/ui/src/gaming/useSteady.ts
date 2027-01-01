import { useEffect, useRef } from "react";

/** A word that stays until the values have really left it: `say` gets the one shown now (rules.ts, `slack`). */
export function useSteady<T>(say: (before: T | null) => T | null): T | null {
  const before = useRef<T | null>(null), now = say(before.current);
  useEffect(() => { before.current = now; });
  return now;
}
