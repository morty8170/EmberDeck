// The hardware detail views load the first time one opens (lazyPart.tsx), so neither the panel's start nor a phone's
// first view carries them; the hardware card preloads them a moment after it shows, so a tap opens at once. A slow or
// failed load shows the usual line (in the dialog's place on the PC, in a calm panel at the bottom on a phone).
import { lazyPart } from "../../lazyPart";
import { pendingSheetFrame } from "../InfoCover";
import { closeHardwareDetail, useHardwareDetail } from "./detailTarget";

const load = () => import("./HardwareDetail");
export const HardwareDetailDialog = lazyPart(() => load().then((m) => m.HardwareDetailDialog), { frame: pendingSheetFrame });
export const HardwareDetailSheet = lazyPart(() => load().then((m) => m.HardwareDetailSheet), { frame: pendingSheetFrame });

/** The PC's detail dialog, opened by a row of a hardware card or the network card (openHardwareDetail). Mounted once in
 * the dialog layer (shell/PanelDialogs.tsx). */
export function HardwareDetailHost() {
  const target = useHardwareDetail();
  return target ? <HardwareDetailDialog target={target} onClose={closeHardwareDetail} /> : null;
}
