// A tap belongs to what the finger came down on: headphones or a microphone that take over before it lifts are neither muted
// nor opened nor made louder. Used wherever a button acts on the device that happens to be the usual one.
import { useRef } from "react";

/** `down`: for the pointer that comes down on the buttons (or on what is around them); a second finger or the palm changes
 * nothing. `tap`: makes an onClick that does nothing when `target` has changed since. A click from the keyboard or a screen
 * reader has no such finger and always counts. */
export function useTapTarget(target: string | undefined) {
  const began = useRef<{ target?: string } | null>(null);
  return {
    down: ({ isPrimary }: { isPrimary: boolean }) => { if (isPrimary) began.current = { target }; },
    tap: (action: () => void) => ({ detail }: { detail: number }) => {
      const from = began.current;
      began.current = null;
      if (!detail || !from || from.target === target) action();
    },
  };
}
