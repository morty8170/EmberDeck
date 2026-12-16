// "Layout anpassen" when the answer is not obvious (editTarget.ts): with both screens, or with several devices, "Was
// möchtest du anpassen?" lists the PC screen and every phone or tablet; with a device-only usage and no device yet it says
// to pair first. The choice is handed to App, which starts the editor of that place.
import { Monitor, Pencil, Plus, Smartphone, Tablet } from "lucide-react";
import { Dialog } from "../dialogs";
import { t } from "../i18n";
import type { EditTarget } from "./editTarget";

export function EditTargetDialog({ target, onPanel, onDevice, onPair, onClose }: {
  target: Extract<EditTarget, { kind: "choose" | "pair-first" }>;
  onPanel: () => void;
  onDevice: (id: string) => void;
  onPair: () => void;
  onClose: () => void;
}) {
  if (target.kind === "pair-first") {
    return <Dialog icon={<Pencil size={24} />} title={t("Handy-Layout anpassen")} onClose={onClose}>
      <p>{t("Koppel zuerst ein Gerät – dann passt du sein Layout direkt in der Vorschau an.")}</p>
      <div className="button-row">
        <button className="primary-button" onClick={onPair}><Plus size={18} aria-hidden="true" />{t("Gerät koppeln")}</button>
        <button className="secondary-button" onClick={onClose}>{t("Abbrechen")}</button>
      </div>
    </Dialog>;
  }
  return <Dialog icon={<Pencil size={24} />} title={t("Was möchtest du anpassen?")}
    subtitle={t("Der PC-Bildschirm und jedes Handy oder Tablet haben ihr eigenes Layout.")} onClose={onClose}>
    <div className="view-choices" role="group" aria-label={t("Was möchtest du anpassen?")}>
      {target.panel && <button onClick={onPanel}><Monitor size={30} aria-hidden="true" /><span>{t("PC-Bildschirm")}</span></button>}
      {target.devices.map((device) => {
        const Icon = device.form === "tablet" ? Tablet : Smartphone;
        const name = device.form === "tablet" ? t("Tablet „{name}“", { name: device.name }) : t("Handy „{name}“", { name: device.name });
        return <button key={device.id} onClick={() => onDevice(device.id)}><Icon size={30} aria-hidden="true" /><span>{name}</span></button>;
      })}
      {target.devices.length === 0 && <button onClick={onPair}><Plus size={30} aria-hidden="true" /><span>{t("Gerät koppeln")}</span></button>}
    </div>
  </Dialog>;
}
