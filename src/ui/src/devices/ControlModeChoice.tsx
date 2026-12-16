// „Bedienung“ of a phone or tablet in the device centre (DevicePanel.tsx, section „Anzeige“; lane L9a, ruling R24).
// Stored in the device's layout (DeviceLayout.controlMode, profile.deviceLayouts): the device gets it with its layout and
// the live preview shows it at once, because both draw from that layout. What the three choices do on the device is
// decided in widgets/direct/controlStyle.ts; this only offers them, with what "automatic" means for this device's form.
// The PC's own screen (the panel) never uses it. Its English loads with the device centre (en-remote-pc.ts).
import "../locales/en-remote-pc";
import { controlModes } from "../deviceLayouts";
import { ChoiceList } from "../dialogs/controls";
import { t, tIn } from "../i18n";
import type { ControlMode, DeviceLayout } from "../types";

export function ControlModeChoice({ layout, onChange }: { layout: DeviceLayout; onChange: (mode: ControlMode) => void }) {
  const stored = layout.controlMode;
  const value: ControlMode = stored !== undefined && (controlModes as readonly unknown[]).includes(stored) ? stored : "auto";
  const tablet = layout.form === "tablet";
  // „Bedienung“ here is the device's setting ("Controls"); the widget settings' section of the same German word stays
  // "Interaction" on the panel.
  return <ChoiceList<ControlMode> label={tIn("device", "Bedienung")} value={value} onChange={onChange} options={[
    { value: "auto", label: t("Automatisch (nach Gerät)"),
      detail: tablet ? t("Auf diesem Tablet: Knöpfe wie am PC. Wird eine Karte dafür zu klein, wird sie direkt bedient.")
        : t("Auf diesem Handy: direkt auf Avatar, Cover oder Lampe tippen und ziehen. Sehr große Karten zeigen die Knöpfe.") },
    { value: "direct", label: t("Direkt (für kleine Bildschirme)"), detail: t("Der Inhalt selbst ist der Knopf. Was nicht in die Karte passt, öffnet sich in einem Blatt.") },
    { value: "buttons", label: t("Knöpfe wie am PC"), detail: t("Solange sie in die Karte passen; sonst wird die Karte direkt bedient.") },
  ]} />;
}
