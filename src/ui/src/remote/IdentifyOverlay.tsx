// "Identifizieren" in the device center: the device shows its name large for 5 seconds, so it can be told apart from the
// others on the shelf; an Android phone also vibrates briefly (iOS has no vibration for web pages).
import { useEffect, useState } from "react";
import { BrandMark } from "../Splash";
import { t } from "../i18n";
import { useLinkState } from "./useLink";

export const IDENTIFY_MS = 5000;

export function IdentifyOverlay() {
  const identify = useLinkState()?.identify ?? null;
  const [shown, setShown] = useState<string | null>(null);
  const at = identify?.at;
  const name = identify?.name ?? "";
  useEffect(() => {
    if (!at) return;
    setShown(name);
    try { navigator.vibrate?.(200); } catch { /* no vibration on this device */ }
    const timer = window.setTimeout(() => setShown(null), IDENTIFY_MS);
    return () => window.clearTimeout(timer);
  }, [at, name]);
  if (shown === null) return null;
  return <div className="remote-identify" role="status" aria-live="assertive">
    <BrandMark size={56} />
    <strong>{shown || t("Dieses Gerät")}</strong>
  </div>;
}
