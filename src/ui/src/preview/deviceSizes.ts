// Screen sizes for the live preview of a phone or tablet: typical ones, and the one a paired device reported ("Wie das
// Gerät"). Sizes are CSS pixels in portrait; the preview frame gets exactly this viewport, so media queries, dialogs, text
// size and the grid behave as on the device. The look of the frame drawn around it (bezel.ts) comes from the device's
// reported platform and screen (deviceScreen.ts), or from the chosen test size.
import "../locales/en-remote-pc";
import type { DeviceScreenInfo } from "../commands";
import { t } from "../i18n";
import { screenView } from "./deviceScreen";

export type DeviceForm = "phone" | "tablet";
/** The look of the drawn frame: generic shapes in the style of the platform, never a product (ruling R34). */
export type DeviceLook = "ios" | "android";
export interface DeviceSize {
  width: number; height: number; form: DeviceForm; look?: DeviceLook;
  /** What the device said about its screen, for each way it has been held; a typical size has none. */
  screen?: DeviceScreenInfo;
}
export type DeviceSizeId = "iphone" | "iphone-max" | "android" | "android-small" | "ipad" | "ipad-pro" | "android-tablet";
export type PreviewOrientation = "portrait" | "landscape";

export const deviceSizes: Readonly<Record<DeviceSizeId, DeviceSize>> = {
  "iphone": { width: 390, height: 844, form: "phone", look: "ios" },
  "iphone-max": { width: 430, height: 932, form: "phone", look: "ios" },
  "android": { width: 412, height: 915, form: "phone", look: "android" },
  "android-small": { width: 360, height: 800, form: "phone", look: "android" },
  "ipad": { width: 820, height: 1180, form: "tablet", look: "ios" },
  "ipad-pro": { width: 1032, height: 1376, form: "tablet", look: "ios" },
  "android-tablet": { width: 800, height: 1280, form: "tablet", look: "android" },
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

/** The page of this size in the orientation: as the device reported it, else turned (landscape: the long side across). */
export function oriented(size: DeviceSize, orientation: PreviewOrientation): DeviceSize {
  const { width, height } = screenView(size, orientation);
  return { ...size, width, height };
}

/** The viewport a device reported ({w, h, dpr}, CSS pixels), in portrait, with what it said about its screen; null when it
 * is missing or makes no sense. A short side of 600 px or more is a tablet. */
export function fromDevice(viewport: { w: number; h: number; dpr?: number; screen?: DeviceScreenInfo | null } | null | undefined): DeviceSize | null {
  if (!viewport || typeof viewport.w !== "number" || typeof viewport.h !== "number") return null;
  const short = Math.round(Math.min(viewport.w, viewport.h)), long = Math.round(Math.max(viewport.w, viewport.h));
  if (!Number.isFinite(short) || !Number.isFinite(long) || short < 240 || long > 4096) return null;
  return { width: short, height: long, form: short >= 600 ? "tablet" : "phone", ...(viewport.screen ? { screen: viewport.screen } : {}) };
}

/** Scale that fits a drawing (the device with its frame, bezel.ts) into the free space without ever enlarging it (0
 * while the space is not measured). */
export function fitScale(width: number, height: number, spaceWidth: number, spaceHeight: number): number {
  if (width <= 0 || height <= 0 || spaceWidth <= 0 || spaceHeight <= 0) return 0;
  return Math.min(1, spaceWidth / width, spaceHeight / height);
}
