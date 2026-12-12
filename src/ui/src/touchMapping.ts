import type { Monitor } from "./types";

/**
 * Whether the touch of this PC lands on the chosen screen (Windows "Tablet PC settings → Setup").
 * - "none": no touch digitizer, nothing to say
 * - "ok": the chosen screen has the touch
 * - "elsewhere": the touch is mapped to another screen: taps on the panel would land there
 * - "unknown": a digitizer exists but Windows names no screen for it (some drivers); only the general hint
 */
export type TouchMapping = "none" | "ok" | "elsewhere" | "unknown";

export function touchMapping(monitors: Monitor[], selectedId: string | undefined, touchPresent: boolean | undefined): TouchMapping {
  if (!touchPresent) return "none";
  if (!monitors.some((m) => m.touch)) return "unknown";
  return monitors.find((m) => m.id === selectedId)?.touch ? "ok" : "elsewhere";
}
