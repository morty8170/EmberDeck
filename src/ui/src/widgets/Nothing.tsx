// A card with nothing to show: still being read, nothing there, or an outage. The PC's panel shows the usual empty state
// with its button; a phone or tablet one that fits every size (direct/DeviceEmpty.tsx, loaded only there) and sets nothing up.
import { CircleHelp, type LucideIcon } from "lucide-react";
import { inCard, lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import { Empty } from "./Basics";

const DeviceEmpty = lazyPart(() => import("./direct/DeviceEmpty").then((m) => m.DeviceEmpty), inCard);

/** `help`: words that say more is known, and what they open: a button below on the panel, the whole card on a device. */
export function Nothing({ action, actionLabel, actionIcon, help, onHelp, ...says }: { icon: LucideIcon; title: string; detail?: string; action?: () => void; actionLabel?: string; actionIcon?: LucideIcon;
  help?: string; onHelp?: () => void }) {
  if (hostRole() !== "panel") return <DeviceEmpty {...says} help={help} onHelp={onHelp} />;
  const empty = <Empty {...says} action={action} actionLabel={actionLabel} actionIcon={actionIcon} />;
  return onHelp ? <>{empty}<button className="text-button battery-help-link" onClick={onHelp}><CircleHelp size={15} />{help}</button></> : empty;
}
