// Home Assistant domains a phone or tablet may switch: the host's HaToggleDomains, scripts and scenes with the device's
// grant (HaScriptDomains); remoteContract.test.ts compares both with RemoteCommands.cs. Everything else – thermostats too
// (ruling R40) – a device and the preview show read-only (extraWidgets.tsx). Its own small module: the panel's start
// bundle carries it with the switch tiles, nothing else of the phone page.
export const remoteHaDomains: ReadonlySet<string> = new Set(["light", "switch", "input_boolean", "fan", "cover", "media_player", "scene", "script"]);
