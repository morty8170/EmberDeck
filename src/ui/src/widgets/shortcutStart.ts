// Starting a saved shortcut tile by its id only (host command "shortcut.start"): the host reads type, target, arguments,
// start folder, script, keys and steps from the saved profile and ignores whatever else a sender adds. The panel may use
// it; on a phone or tablet (through the bridge's socket transport) it works only with the tier "Programme starten" (over
// USB and Wi-Fi, R44), for every kind of tile (lane L8b). A tile the PC marked to ask first answers with a question
// (DeviceAsk); after the person confirms on the device, the same id goes again with `confirmed`.
import { call } from "../bridge";
import type { Shortcut } from "../types";

export const startShortcut = (id: Shortcut["id"], confirmed = false) => call("shortcut.start", confirmed ? { id, confirmed: true } : { id });
