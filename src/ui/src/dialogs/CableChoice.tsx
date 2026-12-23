// Several phones on the USB cable: only the person knows which one is meant, so nothing is chosen before. The pairing
// (devices/pair/androidViews.tsx) and the checklist in the settings (RemoteUsb.tsx) ask the same way.
import { ChoiceList } from "./controls";
import type { CableDevice } from "./usbAssistant";

export function CableChoice({ label, phones, picked, onPick }: {
  label: string;
  /** The ones that allowed the PC already. */
  phones: readonly CableDevice[];
  picked: string | null; onPick: (serial: string) => void;
}) {
  // Two of the same model are told apart by their serial numbers.
  const twin = (phone: CableDevice) => !!phone.model && phones.some((other) => other !== phone && other.model === phone.model);
  return <ChoiceList label={label} value={picked ?? ""} onChange={onPick}
    options={phones.map((phone) => ({ value: phone.serial, label: phone.model ?? phone.serial, detail: twin(phone) ? phone.serial : undefined }))} />;
}
