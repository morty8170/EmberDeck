// Where the CPU temperature hint is shown at start (the sensor status): only the check whether "Dienst starten" applies
// lives here; the button itself (sensorService.tsx) loads when it is first shown, so it does not count to the start
// (bundleBudget.ts). Only on the PC: a phone or the device centre's preview never offers it.
import { lazyPart } from "./lazyPart";
import { hostRole } from "./transport";

/** The host's hint for a stopped service (CpuSensorAccess.ServiceStopped); a C# test keeps both texts equal. */
export const CPU_SENSOR_STOPPED = "Der CPU-Sensordienst ist gestoppt. „Dienst starten“ startet ihn wieder.";

/** True when the hint is the one "Dienst starten" can help with, and this is the PC's panel. */
export function offersServiceStart(issue: string | null | undefined): boolean {
  return issue === CPU_SENSOR_STOPPED && hostRole() === "panel";
}

const Button = lazyPart(() => import("./sensorService").then((m) => m.SensorServiceButton));

/** The button "Dienst starten" under a sensor hint; shows itself only for a stopped service on the PC. */
export function SensorServiceStart({ issue }: { issue: string | null | undefined }) {
  return offersServiceStart(issue) ? <div className="help-actions"><Button /></div> : null;
}
