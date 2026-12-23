// One line of the small menus the studio's bars open: a symbol, what it does and, where that needs a word more, a second
// line (what comes of it, or why it is off).
import { useId } from "react";
import type { Icon } from "./ui";

export function MenuItem({ icon: Symbol, label, note, disabled = false, danger = false, autoFocus = false, onClick }: {
  icon: Icon; label: string; note?: string; disabled?: boolean; danger?: boolean; autoFocus?: boolean; onClick: () => void;
}) {
  const id = useId();
  return <button type="button" className={danger ? "st-menu-item st-danger" : "st-menu-item"} aria-labelledby={`${id}-name`} aria-describedby={note ? `${id}-note` : undefined} aria-disabled={disabled || undefined}
    data-autofocus={autoFocus || undefined} onClick={() => { if (!disabled) onClick(); }}>
    <Symbol size={19} aria-hidden="true" /><span><span id={`${id}-name`}>{label}</span>{note && <small id={`${id}-note`}>{note}</small>}</span></button>;
}
