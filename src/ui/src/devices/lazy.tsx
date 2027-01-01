// The window "Handy & Tablet" (studio/) and the pairing dialog load when they are first needed (lazyPart.tsx, the
// interface's one way to do that): their live preview, settings and styles do not count to the panel's start
// (bundleBudget.ts). What App keeps at start is only this, the window events (openDeviceCenter.ts) and the usage
// (useDeviceCenter.ts). With the usage "devices" or "both" the window is the main view or one tap away, so it is loaded
// ahead (preloadDeviceCenter). Both are the PC's only: they refuse on a phone (notOnPhone.ts) and do not count to the phone
// page's start either.
import { createContext, useContext, type ReactNode } from "react";
import { TabletSmartphone } from "lucide-react";
import { Dialog } from "../dialogs";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";

/** The studio in its place (the main view, or the dialog's content); a slow load shows the usual loading line. */
export const LazyDeviceCenter = lazyPart(notOnPhone("devices/studio/Studio.tsx", () => import("./studio/Studio").then((m) => m.PhoneStudio)));
export const preloadDeviceCenter = () => LazyDeviceCenter.preload();

/** The studio as a dialog over the whole window (usage "panel" or "both"): the frame is there at once, the studio loads
 * inside and draws its own top bar beside the close button (studio.css). */
export function LazyDeviceCenterDialog({ onClose, prefer, openCount }: { onClose: () => void; prefer?: string | null; openCount?: number }) {
  return <Dialog bare className="phone-studio-dialog" icon={<TabletSmartphone size={24} />} title={t("Handy & Tablet")} onClose={onClose}>
    <LazyDeviceCenter prefer={prefer} openCount={openCount} />
  </Dialog>;
}

// The pairing dialog draws its own frame once loaded. A slow load or a missing file shows in a frame of the same name
// that can be closed (the loading line or the message with "Erneut versuchen").
const PairClose = createContext<() => void>(() => undefined);
function PairFrame({ children }: { children: ReactNode }) {
  const close = useContext(PairClose);
  return <Dialog icon={<TabletSmartphone size={24} />} title={t("Gerät koppeln")} onClose={close}>{children}</Dialog>;
}
const Pair = lazyPart(notOnPhone("devices/PairDialog.tsx", () => import("./PairDialog").then((m) => m.PairDialog)), {
  frame: (content, state) => (state === "waiting" ? null : <PairFrame>{content}</PairFrame>),
});

export function LazyPairDialog(props: { onClose: () => void; onSetUp: (deviceId: string) => void }) {
  return <PairClose.Provider value={props.onClose}><Pair {...props} /></PairClose.Provider>;
}
