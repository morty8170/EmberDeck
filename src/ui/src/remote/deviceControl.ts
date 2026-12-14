// Whether the widgets on this page may change something on the PC that needs the tier "Bedienen" (RemoteCommands.cs:
// audio.set is a Control command). On the PC always; on a phone or tablet unless the PC said in `ready` that it may only
// look ("Nur ansehen"); in the preview and while the tier is not known yet the widget acts and the host decides. A widget
// that may not change shows its values read-only and says where to allow it, instead of sending a command the host
// refuses on every touch.
import { msg } from "../i18n";
import { hostRole } from "../transport";
import { useLinkState } from "./useLink";

/** Where to allow it (R43: the way on the PC). */
export const controlHint = msg("Lautstärke ändern ist für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → dieses Gerät → Rechte „Bedienen“ wählen.");

export function useMayControl(): boolean {
  const link = useLinkState();
  return hostRole() === "panel" || link?.tier !== "view";
}
