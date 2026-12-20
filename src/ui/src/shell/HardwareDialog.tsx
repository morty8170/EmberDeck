import { HardwareDetailDialog } from "../widgets/hardware/hardwareDetailParts";

/** "Sensorstatus" (the settings' actions): the hardware details at the temperatures, which keep the sensor status – the
 * last reading, why the CPU temperature is missing and "Dienst starten" (widgets/hardware/HardwareDetail.tsx). */
export function HardwareDialog({ onClose }: { onClose: () => void }) {
  return <HardwareDetailDialog target={temperatures} onClose={onClose} />;
}
const temperatures = { section: "temps" } as const;
