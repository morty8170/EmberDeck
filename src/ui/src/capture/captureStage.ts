// Which key on the page answers a capture that no key on it stands for: one taken with a keyboard shortcut, a button of another
// card or a phone. The first key of the first capture card does, and only if no other card on the page has the right one. A capture
// of a key that is there is answered by exactly that key.
import { useCallback, useEffect, useId, useSyncExternalStore } from "react";

let cards: readonly { id: string; keys: readonly string[] }[] = [];
const listeners = new Set<() => void>();
const set = (next: typeof cards) => { cards = next; for (const listener of [...listeners]) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Whether a capture card is on the page: it says how a capture ends, else the deck's message has to. */
export const captureCardShown = () => cards.length > 0;

/** Puts a card with these keys on the page's stage and says, for each key, which captures it answers. `off`: a picture of a card
 * (the widget library) answers nothing. */
export function useCaptureStage(keys: readonly string[], off = false): (key: string) => (asked: string) => boolean {
  const id = useId(), list = keys.join(" ");
  useEffect(() => {
    if (off) return;
    set([...cards.filter((card) => card.id !== id), { id, keys: list.split(" ") }]);
    return () => set(cards.filter((card) => card.id !== id));
  }, [id, list, off]);
  const stage = useSyncExternalStore(subscribe, () => cards);
  return useCallback((key) => (asked) => !off && (asked === key || (stage[0]?.id === id && stage[0].keys[0] === key && !stage.some((card) => card.keys.includes(asked)))), [stage, id, off]);
}
