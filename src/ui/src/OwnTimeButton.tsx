// The "Eigene Zeit" cell of both timers' preset grids (kitchen timer: extraWidgets.tsx, music sleep timer: SleepTimer.tsx):
// one component so the two cannot drift apart. It looks like a preset cell (same height, rounding, surface and text size;
// the rules are `.own-time-button` in new-widgets.css) with the timer symbol in front, and opens the picker (OwnDuration.tsx).
import { Timer } from "lucide-react";
import { t } from "./i18n";

export function OwnTimeButton({ disabled, onOpen }: { disabled?: boolean; onOpen: () => void }) {
  return <button type="button" className="own-time-button" aria-haspopup="dialog" disabled={disabled} onClick={onOpen}>
    <Timer size={16} aria-hidden="true" /><span>{t("Eigene Zeit")}</span>
  </button>;
}
