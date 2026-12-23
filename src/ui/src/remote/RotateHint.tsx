// A layout with a fixed orientation on a device held the other way (orientation.ts): a calm full-screen card that says
// where to turn it and where the orientation is chosen, instead of the other raster squeezed into the screen. It goes
// as soon as the device is turned. It lies under the connection state, its cards, the device sheet and standby, so
// none of them is hidden by it.
import { Smartphone, Tablet } from "lucide-react";
import { t } from "../i18n";
import type { Platform } from "./device";
import { deviceLabel } from "./grants";
import type { Shape } from "./orientation";
import { useDeviceName } from "./useLink";

/** The extra line for a device that may not turn: the rotation lock of its platform. An iPhone's lock only holds
 * portrait, so it matters only on the way to landscape. */
function lockLine(platform: Platform, to: Shape): string | null {
  if (platform === "iphone") return to === "landscape" ? t("Dreht sich nichts? Im Kontrollzentrum die Hochformatsperre ausschalten.") : null;
  if (platform === "ipad") return t("Dreht sich nichts? Im Kontrollzentrum die Ausrichtungssperre ausschalten.");
  if (platform === "android") return t("Dreht sich nichts? In den Schnelleinstellungen „Automatisch drehen“ einschalten.");
  return t("Dreht sich nichts? Die Drehsperre des Geräts ausschalten.");
}

export function RotateHint({ to, form, platform, still = false }: {
  /** The orientation the layout asks for. */
  to: Shape;
  form: "phone" | "tablet";
  platform: Platform;
  /** The profile's reduced motion: the device does not turn in the picture. */
  still?: boolean;
}) {
  const Icon = form === "tablet" ? Tablet : Smartphone;
  // The name the PC stores for this device (the way leads to its settings on the PC, R43); before the PC said it, the
  // device's form. The first sentence names the choice as it stands there ("Beim Drehen").
  const name = useDeviceName();
  const device = name ? deviceLabel(name) : form === "tablet" ? t("dieses Tablet") : t("dieses Handy");
  const lock = lockLine(platform, to);
  return <div className="remote-rotate" role="status" aria-live="polite" data-to={to} data-still={still || undefined}>
    <div className="remote-rotate-card">
      <span className="remote-rotate-icon" aria-hidden="true"><Icon size={46} strokeWidth={1.4} /></span>
      <strong>{to === "landscape" ? t("Ins Querformat drehen") : t("Ins Hochformat drehen")}</strong>
      <p>{to === "landscape"
        ? t("Dieses Gerät steht auf „Immer quer“. Ändern lässt sich das am PC unter Handy & Tablet → {device} → Einstellungen → Aussehen.", { device })
        : t("Dieses Gerät steht auf „Immer hoch“. Ändern lässt sich das am PC unter Handy & Tablet → {device} → Einstellungen → Aussehen.", { device })}</p>
      {lock && <p className="remote-rotate-lock">{lock}</p>}
    </div>
  </div>;
}
