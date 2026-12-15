// "Es klappt nicht?" where a phone or tablet may not connect (Einstellungen → Handy & Tablet, its USB part, the pairing
// dialog, the device centre's hints): the button and the help dialog (RemoteTroubleshoot.tsx), which loads the first
// time it is opened (lazyPart.tsx), so it never counts to a start. A slow load or a missing file shows in a frame of the
// same name that can be closed. Opened from inside the setup (the USB assistant there), it lies above the setup like the
// other dialogs a setup step opens (DESIGN_SYSTEM "Ebenen": setup-backdrop). The PC's only: the loader refuses on a
// phone (notOnPhone.ts).
import { createContext, useContext, useState, type ReactNode } from "react";
import { LifeBuoy } from "lucide-react";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { Dialog } from "./Dialog";
import type { Symptom, TroubleDevice, TroubleVia } from "./troubleshootRules";

const FrameContext = createContext<{ close: () => void; backdrop?: string }>({ close: () => undefined });
function Frame({ children }: { children: ReactNode }) {
  const { close, backdrop } = useContext(FrameContext);
  return <Dialog title={t("Es klappt nicht?")} backdropClassName={backdrop} onClose={close}>{children}</Dialog>;
}
const Troubleshoot = lazyPart(notOnPhone("dialogs/RemoteTroubleshoot.tsx", () => import("./RemoteTroubleshoot").then((m) => m.RemoteTroubleshoot)), {
  frame: (content, state) => (state === "waiting" ? null : <Frame>{content}</Frame>),
});

export function TroubleshootButton({ symptom, device, via, label, className = "secondary-button" }: {
  symptom?: Symptom; device?: TroubleDevice; via?: TroubleVia;
  /** A screen reader name that says more where two such buttons are near each other (the visible text stays the same). */
  label?: string; className?: string;
}) {
  const [open, setOpen] = useState<{ backdrop?: string } | null>(null);
  const close = () => setOpen(null);
  return <>
    <button className={`${className} trouble-open`} aria-label={label}
      onClick={(event) => setOpen({ backdrop: event.currentTarget.closest(".setup") ? "setup-backdrop" : undefined })}>
      <LifeBuoy size={16} aria-hidden="true" />{t("Es klappt nicht?")}</button>
    {open && <FrameContext.Provider value={{ close, backdrop: open.backdrop }}>
      <Troubleshoot onClose={close} symptom={symptom} device={device} via={via} backdropClassName={open.backdrop} />
    </FrameContext.Provider>}
  </>;
}
