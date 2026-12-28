import type { RemoteDeviceInfo } from "../commands";
import { fromDevice, oriented, type DeviceSizeId, type PreviewOrientation } from "../preview/deviceSizes";
import type { SetupDeviceKind } from "../types";
import { isAppClient } from "./appCodes";

/** The platform is what the device said (older pairings: only that it is the app), never a guess from its name, which
 * anybody may change. What was chosen in the setup (`kind`) counts only until the device has said something: one that told
 * its screen but no platform is neither. Undefined: not known. */
export function platformOf(device?: Pick<RemoteDeviceInfo, "viewport" | "lastClient"> | null, kind?: SetupDeviceKind): "ios" | "android" | undefined {
  const said = device?.viewport?.platform ?? (isAppClient(device?.lastClient) ? "android" : undefined);
  return said ?? (device?.viewport || !kind ? undefined : kind.startsWith("android") ? "android" : "ios");
}

/** Setup and editor use the same reported screen. A device that said nothing about its platform gets the neutral frame. */
export function displayOf(device?: RemoteDeviceInfo | null, kind?: SetupDeviceKind) {
  const measured = fromDevice(device?.viewport);
  const form = device?.form ?? (kind === "ipad" || kind === "android-tablet" ? "tablet" : "phone");
  const look = platformOf(device, kind);
  const typical: DeviceSizeId = form === "tablet" ? look === "android" ? "android-tablet" : "ipad" : look === "android" ? "android" : "iphone";
  const orientation: PreviewOrientation = device?.preferredOrientation ??
    (measured && device?.viewport && device.viewport.w > device.viewport.h ? "landscape" : "portrait");
  const rights = device ? { name: device.name, tier: device.tier, haScripts: device.haScripts, pcActions: device.pcActions,
    pcControl: device.pcControl === true, discordControl: device.discordControl === true, agentApprovals: device.agentApprovals === true,
    files: device.files === true } : undefined;
  return { typical, orientation, reported: measured ? oriented({ ...measured, form, look }, "portrait") : null, rights };
}
