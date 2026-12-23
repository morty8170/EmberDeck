// Opening the window "Handy & Tablet" and the pairing of a new device from anywhere (the settings, a hint, the notification
// area through shell/useHostEvents.ts): window events, like the settings' own (IntegrationGuide.tsx: openSettingsEvent).
// App listens to both (useDeviceCenter.ts). A certain place in it, or a certain device: studio/openAt.ts.

export const openDeviceCenterEvent = "emberdeck:open-device-center";
export const openPairingEvent = "emberdeck:open-pairing";

/** Opens "Handy & Tablet" as it was left. */
export const openDeviceCenter = () => window.dispatchEvent(new CustomEvent(openDeviceCenterEvent));
/** Opens the pairing of a new phone or tablet (QR code and code). */
export const openPairing = () => window.dispatchEvent(new CustomEvent(openPairingEvent));
