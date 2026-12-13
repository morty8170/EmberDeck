// Burn-in care in the Standby view, as values: a pixel shift that changes every minute and the night dimming.
import type { CSSProperties } from "react";
import type { Mode } from "../types";

/** Shifts the Standby content by a few pixels, a new position every minute. Burn-in care, not decoration, so it stays
 * with reduced motion (on by default): there the content jumps to its new place instead of gliding (CSS transition off). */
export function standbyShift(tick: Date, mode: Mode): CSSProperties | undefined {
  if (mode !== "standby") return undefined;
  return { "--shift-x": `${((tick.getMinutes() * 7) % 13) - 6}px`, "--shift-y": `${((tick.getMinutes() * 5) % 9) - 4}px` } as CSSProperties;
}

/** Standby dims the content at night, from 22:00 to 7:00. */
export const nightDim = (tick: Date, mode: Mode) => mode === "standby" && (tick.getHours() >= 22 || tick.getHours() < 7);
