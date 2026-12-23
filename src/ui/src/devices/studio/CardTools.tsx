// The chosen card's tools, always at the same place in the bar below: its name, its size, its settings, removing it, and
// under "Mehr" a copy and the way to another page. Without a card one sentence says what to do.
import "../../locales/en-library34";
import "../../locales/en-studio";
import "../../locales/en-studio-bars";
import "../../locales/en-studio-shelf";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { Copy, Ellipsis, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { maxDeviceLayoutPages } from "../../deviceLayouts";
import { t, tIn } from "../../i18n";
import { useRadioGroup } from "../../radioGroup";
import type { Widget } from "../../types";
import { WidgetIcon } from "../../widgets";
import { widgetName } from "../HiddenWidgets";
import { placeOf } from "../layout/follow";
import { possiblePresets, widgetOf } from "../layout/model";
import { presetAt, presetNames, type PresetId } from "../layout/sizes";
import { MenuItem } from "./barMenu";
import { useNameFace } from "./barRoom";
import { PageBlocks } from "./parts";
import { useStudioRoomContext } from "./store";
import { Popover } from "./ui";

const presets: readonly PresetId[] = ["small", "medium", "large"];
/** Where the words have no room: a card on its page, small to large. */
const signs: Record<PresetId, { width: number; height: number }> = { small: { width: 6, height: 5 }, medium: { width: 12, height: 5 }, large: { width: 12, height: 11 } };
const SizeFace = ({ preset }: { preset: PresetId }) => <><svg className="st-size-sign" width="20" height="22" viewBox="0 0 20 22" fill="currentColor" aria-hidden="true">
  <rect x="1" y="1" width="18" height="20" rx="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="4" y="4" {...signs[preset]} rx="1.6" /></svg><span>{t(presetNames[preset])}</span></>;
const setUp = () => tIn("card", "Einstellen");
const SetUpFace = () => <><SlidersHorizontal size={19} aria-hidden="true" /><span>{setUp()}</span></>;
const RemoveFace = () => <><Trash2 size={19} aria-hidden="true" /><span>{t("Entfernen")}</span></>;

/** `tucked`: the bar has no room for the button that removes the card, "Mehr" has it instead. */
export function CardTools({ tucked = false }: { tucked?: boolean }) {
  const { studio, half } = useStudioRoomContext();
  const widget = studio.selected ? widgetOf(studio.set, studio.selected) : undefined, room = useRef<HTMLDivElement>(null);
  return <div ref={room} className="st-tools" tabIndex={-1} data-tour="device-tools">
    {half !== "design" ? <p className="st-tip">{t("Hier siehst du jede Änderung sofort.")}</p>
      : !widget ? <p className="st-tip"><span className="st-tip-long">{t("Tippe auf eine Karte oder zieh ein Widget auf das Gerät.")}</span><span className="st-tip-short">{t("Tippe auf eine Karte, um sie zu ändern.")}</span></p>
      // The focus stays in the bar when the card and with it its tools are gone.
      : <Card key={widget.id} widget={widget} tucked={tucked} onRemove={() => { studio.remove(widget.id); room.current?.focus({ preventScroll: true }); }} />}
  </div>;
}

function Card({ widget, tucked, onRemove }: { widget: Widget; tucked: boolean; onRemove: () => void }) {
  const { studio } = useStudioRoomContext();
  const { set, page, side, device, configuring } = studio, { id } = widget, name = widgetName(widget);
  const shown = placeOf(set.pages[page], widget, side);
  const size = shown && presetAt(widget.kind, device.form, side, shown, !!set.pages[page].fine);
  const possible = useMemo(() => possiblePresets(set, id, side), [set, id, side]);
  const group = useRadioGroup(presets, size ?? undefined);
  const more = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), named = useNameFace(name);
  return <div className="st-card" role="group" aria-label={t("Karte „{name}“", { name })}>
    <span ref={named} className="st-card-name" title={name}><WidgetIcon kind={widget.kind} /><strong>{name}</strong></span>
    {/* A size of its own: none of the three is marked. */}
    <div className="st-sizes st-glide" role="radiogroup" aria-label={t("Größe")} data-none={!size || undefined} style={{ "--n": presets.length, "--at": Math.max(0, presets.indexOf(size ?? "small")) } as CSSProperties} onKeyDown={group.onKeyDown}>
      {presets.map((preset, i) => { const free = possible[preset] || preset === size, label = t(presetNames[preset]);
        // A tap on a size without room says so and changes nothing (store.ts); the tooltip and screen readers know it before.
        return <button key={preset} type="button" role="radio" className="st-field" aria-label={label} aria-checked={preset === size} aria-disabled={!free || undefined} tabIndex={group.tabIndex(i)} title={free ? label : `${label}: ${t("Dafür ist auf dieser Seite kein Platz.")}`}
          onClick={() => { if (preset !== size) studio.resize(id, preset); }}><SizeFace preset={preset} /></button>; })}
    </div>
    <div className="st-card-buttons">
      <button type="button" className="st-card-button" aria-pressed={configuring === id} aria-label={setUp()} title={setUp()} onClick={() => studio.configure(configuring === id ? null : id)}><SetUpFace /></button>
      {!tucked && <button type="button" className="st-card-button st-danger" aria-label={t("Entfernen")} title={t("Entfernen")} onClick={onRemove}><RemoveFace /></button>}
    </div>
    <button ref={more} type="button" className="st-card-button st-card-more" aria-label={t("Mehr")} title={t("Mehr")} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><Ellipsis size={20} aria-hidden="true" /></button>
    <Popover open={open} anchor={more} label={t("Karte „{name}“", { name })} placement="top" className="st-menu st-menu-card" onClose={() => setOpen(false)}>
      <CardMenu widget={widget} name={name} onRemove={tucked ? onRemove : undefined} onDone={() => setOpen(false)} />
    </Popover>
  </div>;
}

/** Its words once more, to see how much room they need (BottomBar.tsx). */
export const CardToolsCopy = () => <div className="st-card">
  <span className="st-card-name" />
  <div className="st-sizes st-glide">{presets.map((preset) => <span key={preset} className="st-field"><SizeFace preset={preset} /></span>)}</div>
  <div className="st-card-buttons"><span className="st-card-button"><SetUpFace /></span><span className="st-card-button st-danger"><RemoveFace /></span></div>
  <span className="st-card-button st-card-more" />
</div>;

/** "Mehr": a copy of the card, and its way to another page – each one with a small picture, a full one says so. */
function CardMenu({ widget, name, onRemove, onDone }: { widget: Widget; name: string; onRemove?: () => void; onDone: () => void }) {
  const { studio } = useStudioRoomContext();
  const { set, page: here, side, device } = studio;
  const long = 58, short = device.form === "phone" ? 32 : 42, [width, height] = side === "portrait" ? [short, long] : [long, short];
  const go = (index: number) => { onDone(); studio.moveToPage(widget.id, index); };
  return <>
    <h3>{name}</h3>
    <MenuItem icon={Copy} label={t("Duplizieren")} autoFocus onClick={() => { onDone(); studio.duplicate(widget.id); }} />
    {onRemove && <MenuItem icon={Trash2} label={t("Entfernen")} danger onClick={() => { onDone(); onRemove(); }} />}
    <h4>{t("Auf andere Seite")}</h4>
    <div className="st-menu-pages">
      {set.pages.map((page, index) => {
        if (index === here) return null;
        const free = studio.hasRoom(widget.kind, index);
        return <button key={page.id} type="button" aria-disabled={!free || undefined} onClick={() => { if (free) go(index); }}>
          <span className="st-menu-page"><PageBlocks page={page} side={side} width={width} height={height} /></span>
          <span>{page.name || t("Seite {v}", { v: index + 1 })}</span>{!free && <small>{t("Kein Platz")}</small>}</button>;
      })}
      {set.pages.length < maxDeviceLayoutPages && <button type="button" onClick={() => go(set.pages.length)}>
        <span className="st-menu-page"><span className="st-menu-new" style={{ width, height }}><Plus size={18} aria-hidden="true" /></span></span><span>{t("Neue Seite")}</span></button>}
    </div>
  </>;
}
