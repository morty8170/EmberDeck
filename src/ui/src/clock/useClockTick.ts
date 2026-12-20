// The one clock tick of every face: it wakes exactly at the next full minute, or at the next full second only while a
// face shows seconds, and plans again from there (setTimeout, no animation-frame loop). Faces animate with CSS
// transitions between two ticks, never by ticking faster.
import { useEffect, useState } from "react";

/** Milliseconds until just after the next full second or minute (time zones differ by whole minutes only). */
export const msUntilNextTick = (now: number, step: number) => step - (now % step) + 5;

/** The time to draw: `fixed` when given (previews, the editor's design picker), else now, renewed at each full minute
 * (`step` "minute") or second ("second"). One render per tick, none in between. */
export function useClockTick(step: "second" | "minute", fixed?: Date): Date {
  const [now, setNow] = useState(() => new Date());
  const frozen = fixed !== undefined;
  useEffect(() => {
    if (frozen) return;
    const ms = step === "second" ? 1000 : 60_000;
    let timer = 0;
    const plan = () => { timer = window.setTimeout(() => { setNow(new Date()); plan(); }, msUntilNextTick(Date.now(), ms)); };
    plan();
    return () => window.clearTimeout(timer);
  }, [step, frozen]);
  return fixed ?? now;
}
