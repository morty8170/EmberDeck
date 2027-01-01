// The orientation of a phone or tablet layout (its settings: "Beim Drehen"). "Automatisch" – also a layout that never chose
// one – follows the screen; the panel's own setting (settings.orientation) never applies to a device.
// A page cannot turn the screen itself (iOS Safari has no orientation lock), so a fixed orientation the device is not
// held in is said with a hint (RotateHint.tsx) instead of squeezing the other raster into the screen.
import { useEffect, useMemo, useState } from "react";
import { pageSize } from "../pageSize";
import { resolveOrientation } from "../portrait";
import type { DeviceLayout, Orientation } from "../types";
import { appBridge } from "./appBridge";

export type Shape = "landscape" | "portrait";

/** The orientation a device layout asks for: its own choice, else "auto". */
export const layoutOrientation = (layout: Pick<DeviceLayout, "orientation"> | null | undefined): Orientation => layout?.orientation ?? "auto";

/** The shape of a screen, by the grid's rule (portrait.ts): portrait when clearly taller than wide. */
export const screenShape = (width: number, height: number): Shape => resolveOrientation("auto", width, height);

/** Where to turn the device: the layout's fixed orientation while the screen has the other shape; null for "auto" and
 * when the shapes match. */
export function turnTo(orientation: Orientation | undefined, shape: Shape): Shape | null {
  if (orientation !== "landscape" && orientation !== "portrait") return null;
  return shape === orientation ? null : orientation;
}

/** In the Android app the layout's orientation is held by the app itself (the screen turns, "auto" follows the sensor
 * again). True: the app takes care of it, so the page needs no "turn your device" hint. False in a browser. */
export function useAppOrientation(orientation: Orientation): boolean {
  const bridge = useMemo(() => appBridge(), []);
  useEffect(() => {
    if (!bridge) return;
    bridge.setOrientation(orientation);
    return () => bridge.setOrientation("auto");
  }, [bridge, orientation]);
  return !!bridge;
}

const read = (): Shape => { const { width, height } = pageSize(); return screenShape(width, height); };
/** The shape of this window, renewed on every turn (resize, orientationchange and the orientation media query: iOS
 * reports a turn by one of them only, sometimes before the new size is there; read once more in the next frame). */
export function useScreenShape(): Shape {
  const [shape, setShape] = useState<Shape>(read);
  useEffect(() => {
    let frame = 0;
    const update = () => { setShape(read()); window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => setShape(read())); };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    let query: MediaQueryList | null = null;
    try { query = typeof matchMedia === "function" ? matchMedia("(orientation: portrait)") : null; } catch { query = null; }
    query?.addEventListener?.("change", update);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      query?.removeEventListener?.("change", update);
    };
  }, []);
  return shape;
}
