// Starting a saved shortcut tile by its id only (host command "shortcut.start"): the host reads target, arguments and
// start folder from the saved profile and ignores whatever else a sender adds. The panel may use it; on a phone or tablet
// (through the bridge's socket transport) it works only with the tier "Programme starten" (over USB and Wi-Fi, R44), and
// tiles the PC would ask about first stay on the PC ("Nur am PC möglich."). The phone's shortcut tiles use it.
import { call } from "../bridge";
import type { Shortcut } from "../types";

export const startShortcut = (id: Shortcut["id"]) => call("shortcut.start", { id });
