// Typed wrappers for the host's "Handy & Tablet" commands (commands.ts: remote.*; host: MainWindow.Remote.cs). Panel only:
// a remote device never sends these. Each function answers with the status the host holds after the change.
import { call, subscribe } from "../bridge";
import type { RemoteScopeName, RemoteStatus, RemoteTierName, RemoteUsageName } from "../commands";

export const remoteStatus = () => call("remote.status");
export const setRemoteUsage = (usage: RemoteUsageName) => call("remote.usage", { usage });
export const configureRemote = (opts: { port?: number; interfaceId?: string | null; startHidden?: boolean; enabled?: boolean }) => call("remote.configure", opts);
export const remoteFirewall = (action: "add" | "remove") => call("remote.firewall", { action });
export const startPairing = () => call("remote.pair.start");
export const cancelPairing = () => call("remote.pair.cancel");
export const setRemoteDevice = (change: { id: string; name?: string; tier?: RemoteTierName; scopes?: RemoteScopeName[]; haScripts?: boolean; pcActions?: boolean; layoutId?: string | null }) => call("remote.device.set", change);
export const identifyRemoteDevice = (id: string) => call("remote.device.identify", { id });
export const removeRemoteDevice = (id: string) => call("remote.device.remove", { id });
export const removeAllRemoteDevices = () => call("remote.device.removeAll");
/** "Per USB (Android)" on or off. */
export const setRemoteUsb = (enabled: boolean) => call("remote.usb", { enabled });
/** "adb-Ordner wählen": the host's folder dialog (the status is unchanged when it was cancelled). */
export const chooseAdbFolder = () => call("remote.adb.choose");
/** The automatic diagnosis: `run` starts the checks (results follow through onRemoteStatus); else the last result. */
export const diagnoseRemote = (run = false) => (run ? call("remote.diagnose", { run: true }) : call("remote.diagnose"));

/** The status after every change; returns the function that stops listening. */
export const onRemoteStatus = (fn: (status: RemoteStatus) => void) => subscribe("remote", fn);
/** The notification area asks to open the pairing, the device centre or the settings. */
export const onRemoteOpen = (fn: (open: { target: "pair" | "center" | "settings" }) => void) => subscribe("remote.open", fn);
