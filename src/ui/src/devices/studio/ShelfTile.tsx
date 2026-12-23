// One widget on the shelf: the real one as a still picture at the size it will have, its name below. A tap adds it, a pull
// picks it up (Studio.lift; less than that stays a tap). Small signs on the corner of the picture say that it is on the
// device already, and that something has to be set up before it shows more (their tooltips tell what); a line below the name,
// that the page shown has no room for it any more. A template of the widget builder has a menu beside its name.
import "../../locales/en-studio-shelf";
import { memo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Check, Ellipsis, Trash2, Unplug } from "lucide-react";
import type { Template } from "../../dialogs/libraryCatalog";
import { useRemoveTemplate } from "../../dialogs/removeTemplate";
import { t } from "../../i18n";
import type { Side } from "../layout/types";
import { MenuItem } from "./barMenu";
import type { StudioDevice } from "./contract";
import { stillGap, StillWidget } from "./Still";
import type { Placed, ShelfItem } from "./shelfItems";
import { Popover } from "./ui";

export interface ShelfTileProps extends Omit<Placed, "size"> {
  device: StudioDevice;
  side: Side;
  /** Its cells on a page of the device. */
  w: number;
  h: number;
  /** It is on the device already: on the page shown, or on another one. */
  there: "here" | "elsewhere" | null;
  full: boolean;
  /** It is in the hand right now. */
  taken: boolean;
  onAdd: (item: ShelfItem) => void;
  onLift: (event: PointerEvent<HTMLElement>, item: ShelfItem, picture: HTMLElement) => void;
}

/** The three dots beside the name of a template: they delete it. As large to touch as every button. */
function TemplateMenu({ template, x, y, shift }: { template: Template } & NonNullable<Placed["menu"]>) {
  const { name } = template, label = t("Weitere Aktionen für „{name}“", { name });
  const dots = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), removeTemplate = useRemoveTemplate();
  const remove = () => {
    // Its tile goes with it: the keyboard goes on at the next one, or in the search that found only this.
    const own = dots.current!, tiles = [...own.parentElement!.querySelectorAll<HTMLElement>(".shelf-tile")], at = tiles.indexOf(own.previousElementSibling as HTMLElement);
    setOpen(false);
    removeTemplate(template);
    (tiles[at + 1] ?? tiles[at - 1] ?? own.closest(".shelf")?.querySelector("input"))?.focus({ preventScroll: true });
  };
  return <>
    <button ref={dots} type="button" className="shelf-more" aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open} style={{ translate: `${x}px ${y}px` }}
      onClick={() => setOpen(!open)}><i style={{ translate: `${shift}px` }}><Ellipsis size={17} aria-hidden="true" /></i></button>
    <Popover open={open} anchor={dots} label={label} className="st-menu shelf-menu" onClose={() => setOpen(false)}>
      <h3>{name}</h3>
      <MenuItem icon={Trash2} label={t("Vorlage löschen")} note={t("Karten, die du schon hast, bleiben.")} danger autoFocus onClick={remove} />
    </Popover>
  </>;
}

export const ShelfTile = memo(function ShelfTile({ item, name, missing, device, side, w, h, scale, x, y, width, height, note, sign, menu, there, full, taken, onAdd, onLift }: ShelfTileProps) {
  const picture = useRef<HTMLSpanElement>(null);
  const known = there && (there === "here" ? t("Schon auf dieser Seite") : t("Schon auf einer anderen Seite"));
  const needs = missing && t(missing);
  const says = [t("{name} hinzufügen", { name: item.name }), known, full && t("Kommt auf eine andere Seite"), needs].filter(Boolean).join(". ");
  return <><button type="button" className="shelf-tile" data-kind={item.kind} data-full={full || undefined} data-taken={taken || undefined}
    aria-label={says} title={name === item.name ? item.about : `${item.name}: ${item.about}`} style={{ width, height, translate: `${x}px ${y}px` }}
    onClick={() => onAdd(item)} onPointerDown={(event) => { if (picture.current) onLift(event, item, picture.current); }}>
    <span className="shelf-tile-card" style={{ "--sign": `${sign}px` } as CSSProperties}>
      <span ref={picture} className="shelf-tile-picture" style={{ margin: stillGap * scale / 2 }}>
        <StillWidget device={device} kind={item.kind} config={item.config} size={{ w, h }} side={side} scale={scale} />
      </span>
      {(needs || known) && <span className="shelf-tile-signs">
        {needs && <span data-needs="" title={needs}><Unplug strokeWidth={2.4} aria-hidden="true" /></span>}
        {known && <span className="shelf-tile-tick" title={known}><Check strokeWidth={3.2} aria-hidden="true" /></span>}
      </span>}
    </span>
    <span className="shelf-tile-name"><span>{name}</span>{full && <small style={{ fontSize: note }}>{t("nächste Seite")}</small>}</span>
  </button>
    {item.template && menu && <TemplateMenu template={item.template} x={x + menu.x} y={y + menu.y} shift={menu.shift} />}</>;
});
