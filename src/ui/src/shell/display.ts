// Burn-in care in the Standby view, as values: a pixel shift that changes every minute and the night dimming.
import type { CSSProperties } from "react";
import type { Mode } from "../types";

/** Shifts the Standby content by a few pixels, a new position every minute. Burn-in care, not decoration, so it stays
 * with reduced motion (on by default): there the content jumps to its new place instead of gliding (CSS transition off). */
export function standbyShift(tick: Date, mode: Mode): CSSProperties | undefined {
  if (mode !== "standby") return undefined;
  return { "--shift-x": `${((tick.getMinutes() * 7) % 13) - 6}px`, "--shift-y": `${((tick.getMinutes() * 5) % 9) - 4}px` } as CSSProperties;
}

/** The optional slow drift of a Standby page (0.34, settings.standby.drift): a new target every minute on a long, never
 * repeating-looking path (37 and 23 minutes per swing), as fractions from -1 to 1 of the room the page leaves around
 * itself (standby/standby.css). Gliding there takes the whole minute (CSS), so the content wanders constantly and very
 * slowly; with reduced motion it jumps a few pixels once a minute, like the pixel shift, which stays on top of it. */
export function standbyDrift(tick: Date): CSSProperties {
  const minute = Math.floor(tick.getTime() / 60_000);
  const x = Math.sin((2 * Math.PI * minute) / 37);
  const y = Math.sin((2 * Math.PI * minute) / 23 + 1);
  return { "--drift-x": x.toFixed(3), "--drift-y": y.toFixed(3) } as CSSProperties;
}

/** Standby dims the content at night, from 22:00 to 7:00. */
export const nightDim = (tick: Date, mode: Mode) => mode === "standby" && (tick.getHours() >= 22 || tick.getHours() < 7);
