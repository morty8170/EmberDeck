// The safe area of the device center's preview (remote.html#preview). The panel draws a phone or tablet around the page
// (preview/DeviceBezel.tsx); its camera cut-out and bars would cover content that a device keeps clear with its safe
// area, and the PC's frame has none (env(safe-area-inset-*) is 0 there). The panel sends the frame's insets
// ({t:"insets"}, preview/previewHost.ts); they go to --preview-safe-* on the page's root, and remote.css takes them for
// --safe-* only while the root carries data-preview-safe. Only the preview link calls this (remoteLink.ts): on a phone or
// tablet the safe area stays env(safe-area-inset-*).
import type { Insets } from "../shell/useSwipes";

/** The part of the page's root this needs (document.documentElement). */
export interface InsetsRoot {
  style: { setProperty(name: string, value: string): void };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

const sides = ["top", "right", "bottom", "left"] as const;
/** More than any device's safe area: anything larger is no inset. */
const MAX_INSET = 200;

/** The insets in a frame (each side 0 to 200 CSS pixels), null when it holds anything else. */
export function parseInsets(value: unknown): Insets | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const given = value as Record<string, unknown>;
  const out = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const side of sides) {
    const v = given[side];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > MAX_INSET) return null;
    out[side] = v;
  }
  return out;
}

/** The edges only an iPhone's Home Screen app has, held upright: its status bar with the camera, and its home bar. The picture then
 * follows the same rules as that app (remote.css, data-home-app). */
export const iphoneHomeApp = ({ top, bottom }: Insets) => top >= 44 && bottom === 34;

/** Puts the insets on the root; false (and the root unchanged) when the frame holds no insets. */
export function applyPreviewInsets(root: InsetsRoot | null | undefined, value: unknown): boolean {
  const insets = parseInsets(value);
  if (!root || !insets) return false;
  for (const side of sides) root.style.setProperty(`--preview-safe-${side}`, `${insets[side]}px`);
  root.setAttribute("data-preview-safe", "");
  if (iphoneHomeApp(insets)) root.setAttribute("data-home-app", "iphone"); else root.removeAttribute("data-home-app");
  return true;
}
