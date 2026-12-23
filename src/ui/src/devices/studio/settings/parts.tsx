// The calm frame of a device's settings: groups that say what they are set to, one of them open at a time, and the rarer
// choices of a group one tap away. The controls inside are the app's own (dialogs/controls.tsx).
import "../../../locales/en-devices35";
import "../../../locales/en-studio";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Unlink, type LucideIcon } from "lucide-react";
import type { RemoteDeviceInfo } from "../../../commands";
import { t } from "../../../i18n";
import type { DeviceEdit } from "../../deviceLayoutEdit";

/** `value`: what the group is set to right now, also while it is closed. `tour`: its data-tour name. `byItself`: nobody has
 * opened or closed a group yet (openGroup.ts). */
export function SettingsGroupCard({ title, value, icon: Icon, tour, open, byItself = false, onToggle, children }: {
  title: string; value: string; icon: LucideIcon; tour: string; open: boolean; byItself?: boolean; onToggle: () => void; children: ReactNode;
}) {
  const id = useId(), card = useRef<HTMLElement>(null);
  // Only what a press opens fades in: a group that is open from the start simply stands there.
  const [pressed, setPressed] = useState(false);
  // Opened by its button, by a way that leads here ("… → Einstellungen → Rechte") or before: all of it is in view, from the
  // first moment.
  useLayoutEffect(() => { if (open && !byItself) card.current?.scrollIntoView?.({ block: "nearest" }); }, [open, byItself]);
  return <section ref={card} className="device-settings-group" data-open={open || undefined} data-tour={tour}>
    <h3><button type="button" aria-expanded={open} aria-controls={open ? `${id}-body` : undefined} aria-labelledby={`${id}-title ${id}-value`} onClick={() => { setPressed(true); onToggle(); }}>
      <Icon size={21} aria-hidden="true" />
      <span><strong id={`${id}-title`}>{title}</strong><small id={`${id}-value`}>{value}</small></span>
      <ChevronDown size={19} aria-hidden="true" />
    </button></h3>
    {open && <div id={`${id}-body`} className="device-settings-body" data-pressed={pressed || undefined} role="group" aria-labelledby={`${id}-title`}>{children}</div>}
  </section>;
}

/** The rarer choices of a group. */
export function More({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false), id = useId();
  return <>
    <button type="button" className="text-button device-settings-more" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
      <ChevronDown size={18} aria-hidden="true" />{open ? t("Weniger anzeigen") : t("Mehr anzeigen")}</button>
    {open && <div id={id} className="device-settings-rest">{children}</div>}
  </>;
}

/** A control with one quiet line under it. */
export const Noted = ({ note, children }: { note: ReactNode; children: ReactNode }) =>
  <div className="device-settings-noted">{children}<p className="device-settings-note">{note}</p></div>;

/** A part of a group without a control of its own that carries its name. */
export function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <div className="device-settings-part" role="group" aria-labelledby={id}><span id={id} className="field-label">{title}</span>{children}</div>;
}

/** "Gilt für 2 Geräte": said before anything is changed that other devices share, with the way to a copy of its own. */
export function SharedNote({ others, edit }: { others: readonly RemoteDeviceInfo[]; edit: DeviceEdit }) {
  if (!others.length) return null;
  return <div className="device-settings-shared" role="note">
    <p><strong>{t("Gilt für {n} Geräte", { n: others.length + 1 })}</strong>{" "}
      <span>{t("Was du hier änderst, ändert sich auch auf {names}.", { names: others.map((other) => t("„{name}“", { name: other.name })).join(", ") })}</span></p>
    <button type="button" className="secondary-button" onClick={() => edit.ownCopy()}>
      <Unlink size={18} aria-hidden="true" />{t("Nur für dieses Gerät")}</button>
  </div>;
}
