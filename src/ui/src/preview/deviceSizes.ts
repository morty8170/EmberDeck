// Screen sizes for the device center's live preview: "Vorschau ohne Gerät" (typical phones and tablets) and "Größe: wie
// Gerät" (the CSS viewport a paired device reported). Sizes are CSS pixels in portrait; the preview frame gets exactly
// this viewport, so media queries, dialogs, text size and the grid behave as on the device.
import { t } from "../i18n";

export type DeviceForm = "phone" | "tablet";
export interface DeviceSize { width: number; height: number; form: DeviceForm }
export type DeviceSizeId = "iphone" | "iphone-max" | "android" | "android-small" | "ipad" | "ipad-pro" | "android-tablet";
export type PreviewOrientation = "portrait" | "landscape";

export const deviceSizes: Readonly<Record<DeviceSizeId, DeviceSize>> = {
  "iphone": { width: 390, height: 844, form: "phone" },
  "iphone-max": { width: 430, height: 932, form: "phone" },
  "android": { width: 412, height: 915, form: "phone" },
  "android-small": { width: 360, height: 800, form: "phone" },
  "ipad": { width: 820, height: 1180, form: "tablet" },
  "ipad-pro": { width: 1032, height: 1376, form: "tablet" },
  "android-tablet": { width: 800, height: 1280, form: "tablet" },
};
/** In the order of the device bar. */
export const deviceSizeIds = Object.keys(deviceSizes) as DeviceSizeId[];

/** Name in the device bar; product names stay as they are. */
export function deviceSizeLabel(id: DeviceSizeId): string {
  switch (id) {
    case "iphone": return "iPhone";
    case "iphone-max": return t("Großes iPhone");
    case "android": return "Android";
    case "android-small": return t("Kleines Android");
    case "ipad": return "iPad";
    case "ipad-pro": return t("Großes iPad");
    case "android-tablet": return t("Android-Tablet");
  }
}

/** The size turned to the orientation (landscape: the long side across). */
export function oriented(size: DeviceSize, orientation: PreviewOrientation): DeviceSize {
  const long = Math.max(size.width, size.height), short = Math.min(size.width, size.height);
  return orientation === "landscape" ? { ...size, width: long, height: short } : { ...size, width: short, height: long };
}

/** The viewport a device reported ({w, h, dpr}, CSS pixels), in portrait; null when it is missing or makes no sense. A
 * short side of 600 px or more is a tablet. */
export function fromDevice(viewport: { w: number; h: number; dpr?: number } | null | undefined): DeviceSize | null {
  if (!viewport || typeof viewport.w !== "number" || typeof viewport.h !== "number") return null;
  const short = Math.round(Math.min(viewport.w, viewport.h)), long = Math.round(Math.max(viewport.w, viewport.h));
  if (!Number.isFinite(short) || !Number.isFinite(long) || short < 240 || long > 4096) return null;
  return { width: short, height: long, form: short >= 600 ? "tablet" : "phone" };
}

/** Scale that fits the frame into the free space without ever enlarging it (0 while the space is not measured). */
export function fitScale(width: number, height: number, spaceWidth: number, spaceHeight: number): number {
  if (width <= 0 || height <= 0 || spaceWidth <= 0 || spaceHeight <= 0) return 0;
  return Math.min(1, spaceWidth / width, spaceHeight / height);
}
