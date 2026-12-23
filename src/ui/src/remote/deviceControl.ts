// Whether the widgets on this page may change something on the PC that needs the tier "Bedienen" (RemoteCommands.cs:
// audio.set is a Control command). On the PC always; on a phone or tablet unless the PC said in `ready` that it may only
// look ("Nur ansehen"); in the preview and while the tier is not known yet the widget acts and the host decides. A widget
// that may not change shows its values read-only and says where to allow it, instead of sending a command the host
// refuses on every touch.
import { useContext } from "react";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { RefusalTextContext } from "../widgetContext";
import { useLinkState } from "./useLink";

/** Where to allow it (R43), in the words of every other refusal on the device: "Für dieses Gerät nicht freigegeben – am PC
 * unter Handy & Tablet → „<Gerät>“ → Einstellungen → Rechte → Bedienen freigeben." The phone page words it from its rights
 * (grants.ts through RefusalTextContext, so the panel never loads it); without that page (the panel, which may always
 * change it) the short refusal. */
export function useControlHint(): string {
  const refusal = useContext(RefusalTextContext);
  return refusal?.("audio.set") ?? t("Für dieses Gerät nicht freigegeben.");
}

export function useMayControl(): boolean {
  const link = useLinkState();
  return hostRole() === "panel" || link?.tier !== "view";
}
