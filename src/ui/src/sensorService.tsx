// "Dienst starten": the CPU sensor service is installed but stopped (an update or Windows left it so). The host
// (CpuSensorControl.cs, "sensor.startService") asks Windows (UAC) to start exactly that service with sc.exe and reads
// the state back; the next sensor update shows the temperature again. Loaded when first shown (sensorServiceHint.tsx,
// the "Problem melden" finding SENS-CPU-STOPPED). Only on the PC: the host refuses it from a phone anyway.
import { useState } from "react";
import { Play } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { t } from "./i18n";
import { hostRole } from "./transport";

/** The host's answer: running, the Windows confirmation declined, or not running yet after a while. */
export type SensorServiceResult = "running" | "declined" | "pending";

/** What the interface says after the host's answer; null when the host reported an error (already shown) or nothing. */
export function sensorServiceMessage(result: unknown): string | null {
  if (result === "running") return t("Der CPU-Sensordienst läuft wieder.");
  if (result === "declined") return t("Nicht gestartet: Die Windows-Bestätigung wurde abgelehnt.");
  if (result === "pending") return t("Der CPU-Sensordienst startet noch.");
  return null;
}

/** The button: asks the host once and says how it went. Nothing on a phone or in the preview. */
export function SensorServiceButton() {
  const { run, toast } = useDeckActions();
  const [busy, setBusy] = useState(false);
  if (hostRole() !== "panel") return null;
  const start = async () => {
    setBusy(true);
    try {
      const message = sensorServiceMessage(await run("sensor.startService"));
      if (message) toast(message);
    } finally { setBusy(false); }
  };
  return <button className="secondary-button" disabled={busy} onClick={() => void start()}><Play size={18} aria-hidden="true" />{busy ? t("Windows fragt nach der Freigabe …") : t("Dienst starten")}</button>;
}
