// Opening the device centre ("Geräte & Layouts") and the pairing of a new device from anywhere (Einstellungen → Handy &
// Tablet, the notification area through shell/useHostEvents.ts): window events, like the settings' own
// (IntegrationGuide.tsx: openSettingsEvent). The device centre listens to both.

export const openDeviceCenterEvent = "emberdeck:open-device-center";
export const openPairingEvent = "emberdeck:open-pairing";

export const openDeviceEditorEvent = "emberdeck:open-device-editor";

/** Opens the device centre on a device and starts editing its layout in the preview ("Layout anpassen" with the usage
 * "Handy & Tablet" or "Beides"): an automatic layout is copied into own pages first ("Anpassen"). */
export const openDeviceEditor = (deviceId: string) => window.dispatchEvent(new CustomEvent(openDeviceEditorEvent, { detail: { deviceId } }));
/** Opens the device centre with the live preview and the per-device layouts. */
export const openDeviceCenter = () => window.dispatchEvent(new CustomEvent(openDeviceCenterEvent));
/** Opens the pairing of a new phone or tablet (QR code and code). */
export const openPairing = () => window.dispatchEvent(new CustomEvent(openPairingEvent));
