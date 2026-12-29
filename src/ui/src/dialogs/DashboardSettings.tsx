// Settings, "Menüleiste": the targets of the menu bar. (The shortcuts: ShortcutPlaces.tsx.)
import "../locales/en-settings35";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GripVertical, Minus, Lock, Plus } from "lucide-react";
import { dockLabels, type DockItem } from "../types";
import { useDeckActions, useProfile } from "../DeckContext";
import { dockIcons } from "../shell/Dock";
import { useDockIconsOnly } from "../dockFit";
import { lastInputWasTouch } from "../inputKind";
import { language, t } from "../i18n";

export function DockSettings() {
  const { update } = useDeckActions();
  const profile = useProfile();
  const items = profile.settings.dockItems;
  function toggle(item: DockItem) {
    focusNext.current = [item, items.includes(item) ? "add" : "remove"];
    update(p => { p.settings.dockItems = items.includes(item) ? items.filter(x => x !== item) : [...items, item]; });
  }
  const [drag, setDrag] = useState<{ item: DockItem; target: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const bar = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  // A moved row loses the focus in the browser, and the button of an added or removed entry is gone: the focus follows
  // the entry to where it is now, so the next key press goes on from there.
  const root = useRef<HTMLElement>(null);
  const focusNext = useRef<[DockItem, "handle" | "position" | "add" | "remove"] | null>(null);
  useLayoutEffect(() => {
    if (!focusNext.current) return;
    const [item, control] = focusNext.current;
    focusNext.current = null;
    root.current?.querySelector<HTMLElement>(`[data-dock-item="${item}"] [data-dock-control="${control}"], [data-dock-item="${item}"][data-dock-control="${control}"]`)
      ?.focus({ preventScroll: lastInputWasTouch() });
  }, [items]);
  // Escape takes back only the drag. The sample bar cannot have the focus, so the key goes to the dialog: caught before it.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopImmediatePropagation();
      setDrag(null);
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  }, [dragging]);

  function reorder(item: DockItem, target: number) {
    const next = items.filter((x) => x !== item);
    next.splice(target, 0, item);
    return next;
  }
  function move(item: DockItem, target: number, control: "handle" | "position" = "handle") {
    if (target < 0 || target >= items.length || items[target] === item) return;
    focusNext.current = [item, control];
    update((p) => { p.settings.dockItems = reorder(item, target); });
    setAnnouncement(t("{name} · {pos} von {count}", { name: dockLabels[item], pos: target + 1, count: items.length }));
  }
  function slotAt(event: React.PointerEvent<HTMLElement>, area: HTMLElement | null) {
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-dock-slot]");
    return hit && area?.contains(hit) ? Number(hit.dataset.dockSlot) : -1;
  }
  // The sample bar and the list handles share the same drag behaviour. Commit only on release inside the same area.
  function dragEvents(container: React.RefObject<HTMLElement | null>) {
    return {
      onPointerDown(event: React.PointerEvent<HTMLElement>) {
        if (!event.isPrimary || event.button !== 0) return;
        const index = slotAt(event, container.current);
        if (index < 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({ item: items[index], target: index });
      },
      onPointerMove(event: React.PointerEvent<HTMLElement>) {
        if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const target = slotAt(event, container.current);
        if (target >= 0 && target !== drag.target) setDrag({ ...drag, target });
      },
      onPointerUp(event: React.PointerEvent<HTMLElement>) {
        if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        move(drag.item, slotAt(event, container.current));
        setDrag(null);
      },
      onLostPointerCapture: () => setDrag(null),
      onPointerCancel: () => setDrag(null),
    };
  }
  const visible = drag ? reorder(drag.item, drag.target) : items;
  const iconsOnly = useDockIconsOnly(bar, visible.join("/") + language());
  return <section ref={root} className="dock-designer">
    <h3 className="sr-only">{t("Deine Menüleiste")}</h3>
    <div ref={bar} className={iconsOnly ? "dock-sample icons-only" : "dock-sample"} aria-hidden="true" {...dragEvents(bar)}>
      {visible.map((item, index) => {
        const Icon = dockIcons[item];
        return <div key={item} data-dock-slot={index} title={dockLabels[item]} className={drag?.item === item ? "touch-action moving" : "touch-action"}>
          <Icon size={23} /><span>{dockLabels[item]}</span>
        </div>;
      })}
    </div>
    <p className="muted">{t("Symbol oder Griff ziehen oder Position wählen. 2 bis 7 Ziele sind möglich.")}</p>
    <div className="dock-columns">
      <section ref={list}>
        <h3>{t("In der Leiste")} · {items.length}/7</h3>
        {items.map((item, index) => {
          const Icon = dockIcons[item], name = dockLabels[item];
          return <div key={item} data-dock-slot={index} data-dock-item={item} className={`dock-line${drag?.target === index ? " over" : ""}${drag?.item === item ? " picked" : ""}`}>
            <button type="button" className="dock-handle" data-dock-control="handle" aria-label={t("{name} mit Pfeiltasten verschieben", { name })}
              {...dragEvents(list)} onKeyDown={(event) => {
                const positions: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: items.length - 1 };
                if (Object.hasOwn(positions, event.key)) { event.preventDefault(); move(item, positions[event.key]); }
              }}><GripVertical size={22} /></button>
            <Icon size={20} /><strong>{name}</strong>
            <select data-dock-control="position" aria-label={t("Position · {name}", { name })} value={index} onChange={(event) => move(item, Number(event.target.value), "position")}>
              {items.map((_, n) => <option key={n} value={n}>{n + 1}</option>)}
            </select>
            {item === "settings"
              ? <span className="fixed-slot" title={t("Immer sichtbar")}><Lock size={16} /><span className="sr-only">{t("Immer sichtbar")}</span></span>
              : <button data-dock-control="remove" aria-label={t("Entfernen · {name}", { name })} disabled={items.length <= 2} onClick={() => toggle(item)}><Minus size={20} /></button>}
          </div>;
        })}
      </section>
      <section>
        <h3>{t("Verfügbar")}</h3>
        {(Object.keys(dockLabels) as DockItem[]).filter((item) => !items.includes(item)).map((item) => {
          const Icon = dockIcons[item];
          return <button key={item} className="dock-add" data-dock-item={item} data-dock-control="add" aria-label={t("Hinzufügen · {name}", { name: dockLabels[item] })}
            disabled={items.length >= 7} onClick={() => toggle(item)}>
            <Icon size={20} /><strong>{dockLabels[item]}</strong><Plus size={20} />
          </button>;
        })}
      </section>
    </div>
    <span className="sr-only" role="status">{announcement}</span>
  </section>;
}
