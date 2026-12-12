// Burn-in care in the Standby view, as values: a pixel shift that changes every minute and the night dimming.
import type { CSSProperties } from "react";
import type { Mode } from "../types";

/** Shifts the Standby content by a few pixels, a new position every minute (not with reduced motion). */
export function standbyShift(tick: Date, mode: Mode, reducedMotion: boolean): CSSProperties | undefined {
  if (mode !== "standby" || reducedMotion) return undefined;
  return { "--shift-x": `${((tick.getMinutes() * 7) % 13) - 6}px`, "--shift-y": `${((tick.getMinutes() * 5) % 9) - 4}px` } as CSSProperties;
}

/** Standby dims the content at night, from 22:00 to 7:00. */
export const nightDim = (tick: Date, mode: Mode) => mode === "standby" && (tick.getHours() >= 22 || tick.getHours() < 7);
