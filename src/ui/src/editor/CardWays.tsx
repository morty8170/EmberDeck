// The ways into an editor that stand on a card of the PC (Grid.tsx): the small menu of a long press or a right click, the pencil
// while the layout is arranged, and what an empty card says.
import "../locales/en-editors";
import { useLayoutEffect, useRef, useState } from "react";
import { AppWindow, Clock, Gauge, Globe, Keyboard, Music, Pencil, Plus, Settings2, Thermometer, Wifi, type LucideIcon } from "lucide-react";
import { useElementSize } from "../featureHooks";
import { msg, t } from "../i18n";
import type { EditorKind } from "./entrances";
import type { MenuAt } from "./lazyEditor";
import { Menu } from "./Menu";
import "./cardWays.css";

export function CardMenu({ at, onClose, onEdit, onSettings }: { at: MenuAt; onClose: () => void; onEdit: () => void; onSettings: () => void }) {
  const go = (then: () => void) => () => { onClose(); then(); };
  return <Menu anchor={() => new DOMRect(at.x, at.y, 0, 0)} label={at.name} onClose={onClose} className="card-menu">
    <strong className="card-menu-name" aria-hidden="true">{at.name}</strong>
    <button type="button" data-autofocus onClick={go(onEdit)}><Pencil size={20} aria-hidden="true" />{at.kind === "shortcuts" ? t("Shortcuts bearbeiten") : t("Widget bearbeiten")}</button>
    <button type="button" onClick={go(onSettings)}><Settings2 size={20} aria-hidden="true" />{t("Einstellungen dieser Karte")}</button>
  </Menu>;
}
export function CardPencil({ label, onEdit }: { label: string; onEdit: () => void }) {
  // On a small card its circle is smaller, so nothing of the card lies below it; the place a finger hits stays as large.
  const name = t("{name} bearbeiten", { name: label }), card = useRef<HTMLElement | null>(null), { width, height } = useElementSize(card), small = width > 0 && Math.min(width, height) < 190;
  return <button ref={(element) => { card.current = element?.parentElement ?? null; }} type="button" className="card-pencil" data-small={small || undefined} aria-label={name} title={name} onClick={onEdit}><span><Pencil size={small ? 14 : 18} aria-hidden="true" /></span></button>;
}
interface Place { left: number; top: number; width: number; height: number; round: string; /** The words of the button it lies on. */ over?: string }
/** The place a shortcuts card has free anyway, while the layout is arranged: it leads to its editor. A full card has the pencil. It
 * never makes room for itself. On an empty card it lies on the large button: the card takes no taps meanwhile, it can be moved. */
export function CardPlus({ label, onEdit }: { label: string; onEdit: () => void }) {
  const button = useRef<HTMLButtonElement>(null), [place, setPlace] = useState<Place | null>(null);
  useLayoutEffect(() => {
    const card = button.current?.parentElement, body = card?.querySelector<HTMLElement>(".widget-body") ?? card;
    if (!card || !body) return;
    const find = (): Place | null => {
      const begin = card.querySelector<HTMLElement>(".empty-begin > .setup-cta"), grid = card.querySelector<HTMLElement>(".shortcut-grid"), own = card.getBoundingClientRect(), k = own.width / card.offsetWidth || 1;
      const at = (on: Element, left: number, top: number, { width, height }: DOMRect) => ({ left: (left - own.left) / k, top: (top - own.top) / k, width: width / k, height: height / k, round: getComputedStyle(on).borderRadius });
      if (begin) { const r = begin.getBoundingClientRect(); return { ...at(begin, r.left, r.top, r), over: begin.textContent ?? "" }; }
      if (!grid?.dataset.free || !own.width) return null;
      const tiles = [...grid.children].filter((one) => one.matches("button")), last = tiles.at(-1), { gridTemplateColumns, columnGap } = getComputedStyle(grid);
      if (!last || tiles.length % gridTemplateColumns.split(" ").length === 0) return null;
      const r = last.getBoundingClientRect();
      return at(last, r.right + (parseFloat(columnGap) || 0) * k, r.top, r);
    };
    const read = () => setPlace((old) => { const next = find(); return JSON.stringify(old) === JSON.stringify(next) ? old : next; });
    read();
    // What stands on the card comes a moment later the first time.
    const size = new ResizeObserver(read), more = new MutationObserver(read);
    size.observe(body);
    more.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "data-free"] });
    return () => { size.disconnect(); more.disconnect(); };
  }, []);
  const name = place?.over ?? t("Shortcut zu {name} hinzufügen", { name: label });
  return <button ref={button} type="button" className="card-plus" hidden={!place} data-over={place?.over === undefined ? undefined : ""} tabIndex={place?.over === undefined ? undefined : -1} aria-label={name} title={name} style={place ? { left: place.left, top: place.top, width: place.width, height: place.height, borderRadius: place.round } : undefined} onClick={onEdit}><Plus size={26} aria-hidden="true" /></button>;
}

/** The question the editor asks as well, what could be the answer, and the first tap. */
const begins: Record<EditorKind, { ask: string; first: string; signs: readonly (readonly [LucideIcon, string])[] }> = {
  shortcuts: { ask: msg("Was soll dein erster Knopf tun?"), first: msg("Knopf hinzufügen"), signs: [[AppWindow, msg("App")], [Globe, msg("Webseite")], [Keyboard, msg("Tasten")], [Music, msg("Musik")]] },
  custom: { ask: msg("Was willst du sehen?"), first: msg("Wert hinzufügen"), signs: [[Gauge, msg("Auslastung")], [Thermometer, msg("Temperatur")], [Clock, msg("Uhrzeit")], [Wifi, msg("Internet")]] },
};
/** An empty card of the PC. A tap anywhere on it opens its editor; the large button says so. */
export function EmptyCard({ kind, onEdit }: { kind: EditorKind; onEdit?: () => void }) {
  const { ask, first, signs } = begins[kind];
  return <div className="empty-state empty-begin" onClick={onEdit}>
    <strong>{t(ask)}</strong>
    <div className="begin-signs">{signs.map(([Icon, name]) => <span key={name}><Icon aria-hidden="true" /><small>{t(name)}</small></span>)}</div>
    <button type="button" className="primary-button setup-cta"><Plus size={22} aria-hidden="true" />{t(first)}</button>
  </div>;
}
