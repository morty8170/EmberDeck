// What a paired phone or tablet is, as precisely as it says itself – by its platform and its screen, never by its name,
// which anybody may change – and the word for it. One that has not said its platform is a phone or a tablet.
import "../locales/en-device-frame";
import "../locales/en-remote-pc";
import type { RemoteDeviceInfo } from "../commands";
import { t } from "../i18n";
import { formOf, frontOf } from "../preview/deviceScreen";
import { fromDevice } from "../preview/deviceSizes";
import { platformOf } from "./displayOf";
import { formLabel } from "./labels";

export type DeviceKind = "iphone" | "ipad" | "android-phone" | "android-tablet" | RemoteDeviceInfo["form"];

export function deviceKind(device: Pick<RemoteDeviceInfo, "form" | "viewport" | "lastClient">): DeviceKind {
  const look = platformOf(device), size = fromDevice(device.viewport);
  // Its screen knows better than the pairing, which keeps what it was then: an iPhone that asked for desktop pages counted
  // as a tablet. A phone folded open is as large as one and stays a phone.
  const form = !size?.screen ? device.form : frontOf({ ...size, look }).open ? "phone" : formOf(size);
  return look === "ios" ? (form === "tablet" ? "ipad" : "iphone") : look ? `android-${form}` : form;
}

export function deviceKindName(kind: DeviceKind): string {
  switch (kind) {
    case "iphone": return "iPhone";
    case "ipad": return "iPad";
    case "android-phone": return t("Android-Handy");
    case "android-tablet": return t("Android-Tablet");
    default: return formLabel(kind);
  }
}
/** The word to stand beside the device's name; null when the name says it already ("Annas iPhone"). */
export function kindBeside(name: string, kind: DeviceKind): string | null {
  const word = deviceKindName(kind);
  return name.toLowerCase().includes(word.toLowerCase()) ? null : word;
}
