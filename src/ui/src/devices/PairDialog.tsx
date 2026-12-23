// "Gerät koppeln", wherever it is chosen: one dialog that first asks which device it is and then shows one step after the
// other, with a picture and one sentence. An iPhone or iPad comes over the Wi-Fi with a QR code (valid for 120 seconds, once)
// and a short code for the Home Screen app (10 minutes); an Android device gets the EmberDeck app over the USB cable, never
// the browser. The PC admits a device only after its own Windows dialog with the comparison code. Then the device is in the
// list: it gets its name and its first pages here, and the dialog leads on to designing it. Closing earlier ends the pairing.
// The steps live in devices/pair; this is only their frame.
import { Dialog } from "../dialogs";
import { PairPane } from "./pair/PairPane";
import { usePairing } from "./pair/usePairing";
import { useRemoteStatus } from "./useRemoteStatus";

export function PairDialog({ onClose, onSetUp }: { onClose: () => void; onSetUp: (deviceId: string) => void }) {
  const remote = useRemoteStatus();
  const { close, question, ...view } = usePairing({ remote, onSetUp, onLeave: onClose });
  return <Dialog className="pair-dialog" icon={view.icon} title={view.title} subtitle={view.subtitle} onClose={() => { close(); onClose(); }}>
    <PairPane view={view} />
    {question}
  </Dialog>;
}

// Loaded when first opened (lazy.tsx).
export default PairDialog;
