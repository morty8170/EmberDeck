// The title line of the mixer card on the PC: its name opens the large mixer and says how many programs have no room on the
// card; the button beside it opens the list of programs (MixerApps.tsx).
import { useRef, useState, type CSSProperties } from "react";
import { AudioLines, ListChecks } from "lucide-react";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import type { Widget } from "../types";
import { MixerAppsPanel } from "./mixerAppsParts";
import { useMore } from "./mixerChannels";

export function MixerHead({ widget, label, onOpen }: { widget: Widget; label: string; onOpen: (widget: Widget) => void }) {
  const more = useMore(widget.id), [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null);
  return <>
    <button className="widget-heading widget-open" aria-label={more ? t("{name} öffnen, {n} weitere", { name: label, n: more }) : t("{name} öffnen", { name: label })} onClick={() => onOpen(widget)}>
      <AudioLines size={17} strokeWidth={1.7} /><span className="widget-heading-text" style={{ "--title": emWidth(600, 16)(label).toFixed(2) } as CSSProperties}>{label}</span>{more > 0 && <span className="mix-count">+{more}</span>}
    </button>
    <button ref={button} className="icon-button small widget-options" aria-label={t("Apps im Mixer wählen")} title={t("Apps im Mixer wählen")} aria-haspopup="dialog" aria-expanded={open}
      onClick={() => setOpen(true)}><ListChecks size={19} /></button>
    {open && <MixerAppsPanel id={widget.id} anchor={() => button.current?.closest(".widget") ?? null} onClose={() => setOpen(false)} />}
  </>;
}
