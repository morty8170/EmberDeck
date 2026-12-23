import "../locales/en-devices35";
import "../locales/en-remote-pc";
import type { RemoteDeviceInfo, RemoteStatus } from "../commands";
import { useDeckActions } from "../DeckContext";
import { ChoiceChips } from "../dialogs/controls";
import { t } from "../i18n";
import type { Orientation } from "../types";
import "./orientationPreference.css";

/** Which side of a device the PC shows first: the question of its settings (studio/settings/LookGroup.tsx) in the same
 * words, for the phone just paired in the USB checklist (dialogs/RemoteUsb.tsx). Saved for this pairing only, at once. A
 * shared layout's optional rotation lock is a separate setting. */
export function OrientationPreference({ device, take }: { device: RemoteDeviceInfo; take: (status: RemoteStatus | undefined) => unknown }) {
  const { run } = useDeckActions();
  const value = device.preferredOrientation ?? "auto";
  const choose = async (choice: Orientation) => {
    if (choice === value) return;
    const updated = await run("remote.device.set", { id: device.id, preferredOrientation: choice === "auto" ? null : choice });
    if (updated) take(updated);
  };
  return <div className="orientation-preference">
    <ChoiceChips<Orientation> label={t("Hier am PC zuerst zeigen")} value={value}
      options={[["auto", t("Wie das Gerät")], ["portrait", t("Hochformat")], ["landscape", t("Querformat")]]}
      onChange={(choice) => void choose(choice)} />
    <small className="muted">{value === "auto" ? t("Die Vorschau folgt der Ausrichtung des Geräts.")
      : t("Die Vorschau am PC startet in diesem Format. Das Gerät dreht sich weiter mit.")}</small>
  </div>;
}
