// Buttons of something that has just come up, a confirmation (dialogs/Dialog.tsx) or a question nobody here asked for (capture/CaptureLayers.tsx):
// they count only after a moment, and only for a press that began on them after it. The rule is the approvals' (approvalGuard.ts).
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { pressCounts } from "./approvalGuard";
import { confirmArmMs } from "./twoStep";

/** Counts how often the window got another shape: turned, or lower because of an on-screen keyboard. Its buttons stand somewhere else
 * then, and a finger on its way to one may come down on another: whatever was armed has to be armed anew. (A few pixels, as when a
 * phone's address bar goes, move nothing.) */
export function useShape(): number {
  const [turns, setTurns] = useState(0);
  useEffect(() => {
    let { innerWidth: width, innerHeight: height } = window;
    const look = () => {
      if (Math.abs(window.innerWidth - width) < 24 && Math.abs(window.innerHeight - height) < 24) return;
      ({ innerWidth: width, innerHeight: height } = window);
      setTurns((n) => n + 1);
    };
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, []);
  return turns;
}

/** `ms`: the moment, counted from when it stands there. `unasked`: it came by itself. The answer makes the attributes of a button that does `run`. */
export function useArmed(ms = confirmArmMs, unasked = false) {
  const [armed, setArmed] = useState(false), began = useRef<boolean | null>(null), shape = useShape();
  useEffect(() => {
    setArmed(false);
    // A press that is still down began before.
    if (began.current !== null) began.current = false;
    const arm = window.setTimeout(() => setArmed(true), ms);
    return () => window.clearTimeout(arm);
  }, [ms, shape]);
  // A press that ends without a click (scrolled away, dragged off the button) must not count for the next one.
  const forget = () => { began.current = null; };
  return (run: () => void) => ({
    "data-armed": armed, "aria-disabled": !armed,
    onPointerDown: () => { began.current = armed; }, onPointerCancel: forget, onPointerLeave: (event: PointerEvent) => { if (event.buttons) forget(); },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      // A held key repeats: only a new press confirms.
      if (event.repeat) event.preventDefault(); else began.current = armed;
    },
    onClick: (event: MouseEvent) => { if (pressCounts(armed, began.current, !unasked || !event.detail)) run(); forget(); },
  });
}
