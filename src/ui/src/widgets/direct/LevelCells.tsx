// Values on a phone's or tablet's card (drives, batteries: ReadOnlyDirect.tsx; sensors chosen by hand: SensorsDirect.tsx):
// equal cells without boxes that fill the card at every size, each with what it is, its value and its bar – the bar always,
// so a size step never looks like another widget (or a graph of its last readings, or the value alone: `picture`).
// levelGrid.ts chooses columns, look and every size for the card (the text size counted in), so nothing is cut and all cells
// are alike; larger cells say more below the bar.
//
// - A tap on a cell opens its details. Cells lower or narrower than a finger make the card one button to a sheet with all
//   of them. That sheet is the only place that scrolls.
// - What does not fit is "+N" in the line below the cells (the most urgent ones stay); an outage stands there as well
//   (`note`). A mere hint (`quiet`) shows on cards with room for that line; the sheets say all of it.
// - A larger card never says less, and every word is whole: a cell shows a name or a fact only where it fits.
// - The card's body keeps its own size (remote/RemoteWidgets.tsx DeviceLists): the cells are drawn for exactly it.
import { useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { Ban, TriangleAlert, Unplug, Zap } from "lucide-react";
import { FitLabel } from "../../FitLabel";
import { t } from "../../i18n";
import { unitText, withUnit } from "../../numberFormat";
import { WidgetSheet } from "../sheet/WidgetSheet";
import { factLines, levelGrid, type LevelGrid, type LevelPicture, type LevelText } from "./levelGrid";
import { ruler, useRoom } from "./room";
import "./cardOpen.css";
import "./levelCells.css";

/** One value of the card: what its cell says (a letter stands in the symbol's place; `state` is what the value alone does
 * not say, in a word with its symbol, so it is never told by colour alone) and the rest below. */
export interface LevelItem extends LevelText {
  id: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  /** What a screen reader says for the value, when more than value and unit, and what it calls the cell, when more than its
   * letter or name. */
  spoken?: string;
  called?: string;
  /** 0–100, the bar; null: an empty one; undefined: a value without a scale, its bar's place stays free. */
  level?: number | null;
  /** The graph of its last readings (`picture` "graph"). */
  graph?: ReactNode;
  /** The bar's or graph's colour ("hot": the value's too, as on the PC's hardware card). */
  tone?: "good" | "half" | "warning" | "critical" | "old" | "hot";
  mark?: keyof typeof marks;
  /** Its sheet: the whole name and every detail. */
  title: string;
  detail: ReactNode;
  /** Opens its details elsewhere instead (the hardware's detail views). */
  onOpen?: (button: HTMLButtonElement) => void;
}

const marks = { alert: TriangleAlert, charging: Zap, away: Unplug, none: Ban } as const;
const rank = { critical: 0, warning: 1 } as Record<string, number>;

/** What a cell says to a screen reader: what, its value, its state if any. The words it shows are part of it (WCAG 2.5.3). */
function spokenLevel(item: LevelItem): { what: string; value: string } {
  const value = item.spoken ?? withUnit(item.value, item.unit);
  return { what: item.called ?? item.letter?.replace(/:$/, "") ?? item.name ?? item.title, value: item.state && item.state !== value ? `${value}, ${item.state}` : value };
}
const named = ({ what, value }: { what: string; value: string }) => t("{what}: {value} – Details zeigen", { what, value });

function Cell({ item, grid, notes, picture }: { item: LevelItem; grid: LevelGrid; notes: readonly string[]; picture: LevelPicture }) {
  const { icon: Icon, letter, state = "" } = item;
  const Mark = item.mark && grid.marks ? marks[item.mark] : undefined;
  const mark = Mark && <span className="level-mark"><Mark strokeWidth={2.1} /></span>;
  return <>
    {grid.sign > 0 && <span className="level-sign"><Icon strokeWidth={1.5} /></span>}
    <span className="level-head">
      {letter ? <b>{letter}</b> : grid.sign === 0 && <span className="level-icon"><Icon strokeWidth={1.8} /></span>}
      <span className="level-name">{grid.named ? item.name : grid.tail === "head" && item.tail}</span>
      {grid.look === "stack" && mark}
    </span>
    <strong>{grid.look !== "stack" && mark}<span>{item.value}{item.unit && <small data-sign={item.unit === "%" || undefined}>{unitText(item.unit)}{grid.tail === "value" && item.tail && ` ${item.tail}`}</small>}</span></strong>
    {picture === "graph" ? <span className="level-graph">{item.graph}</span>
      : picture === "bar" && <span className="level-bar battery-bar" data-free={item.level === undefined || undefined}><i style={{ width: `${Math.max(0, Math.min(100, item.level ?? 0))}%` }} /></span>}
    {/* The first line starts with the state, in its colour. */}
    {Array.from({ length: grid.lines }, (_, i) => <span key={i} className="level-note">
      {i === 0 && state && notes[0]?.startsWith(state) ? <><b>{state}</b>{notes[0].slice(state.length)}</> : notes[i]}
    </span>)}
  </>;
}

/** `large`: large values before words (sensors); `note`: an outage, its wordings from long to short, and what a tap on it opens (`onNote`; in the sheet where the card is
 * one button); `quiet`: a hint; `extra`: what the sheets say after the details. */
export function LevelCells({ title, icon, items, picture = "bar", large, note, onNote, quiet, extra }: {
  title: string; icon: ReactNode; items: LevelItem[]; picture?: LevelPicture; large?: boolean; note?: readonly string[] | null; onNote?: (button: HTMLButtonElement) => void; quiet?: readonly string[] | null; extra?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement | null>(null);
  const room = useRoom(root);
  // An item's id, or "*" for all of them.
  const [open, setOpen] = useState<string | null>(null);
  const symbol = items.some((item) => !item.letter);
  const said = note ?? (room.width >= 200 && room.height >= 180 ? quiet : null), em = ruler(room.font);
  const grid = levelGrid(room, items, { symbol, note: !!said, scale: room.scale, text: room.text, em, picture, large });
  const { cols, shown, hidden, each } = grid;
  // Not all of them fit: the most urgent ones do.
  const ordered = hidden > 0 ? [...items].sort((a, b) => (rank[a.tone ?? ""] ?? 2) - (rank[b.tone ?? ""] ?? 2)) : items;
  const visible = ordered.slice(0, shown), one = open && open !== "*" ? items.find((item) => item.id === open) : undefined;
  const show = (id: string) => (event: { currentTarget: HTMLButtonElement }) => { opener.current = event.currentTarget; setOpen(id); };
  const px = (value: number) => `${Math.round(value * 100) / 100}px`;
  return <>
    <div ref={root} className="level-cells" data-look={grid.look} data-picture={picture} data-each={each || undefined} style={{ "--cols": cols, "--value": px(grid.value), "--name": px(grid.name), "--note": px(grid.note),
      "--icon": px(grid.icon), "--bar": px(grid.bar), "--pad": px(grid.pad), "--gap": px(grid.gap), "--sign": px(grid.sign), "--foot": px(grid.foot) } as CSSProperties}>
      <ul aria-label={title}>
        {visible.map((item, i) => <li key={item.id} data-tone={item.tone} data-mark={item.mark} data-first={i < cols || undefined} data-start={i % cols === 0 || undefined}>
          {each && <button type="button" className="card-open" aria-haspopup="dialog" aria-label={named(spokenLevel(item))} onClick={item.onOpen ? (event) => item.onOpen!(event.currentTarget) : show(item.id)} />}
          <span className="level-cell" aria-hidden="true"><Cell item={item} grid={grid} picture={picture} notes={grid.lines ? factLines(item, grid, em) : []} /></span>
        </li>)}
      </ul>
      {!each && <button type="button" className="card-open" aria-haspopup="dialog" onClick={show("*")}
        aria-label={named({ what: title, value: [...visible.map(spokenLevel).map(({ what, value }) => `${what} ${value}`), hidden > 0 && t("+{n} weitere", { n: hidden })].filter(Boolean).join("; ") })} />}
      {grid.foot > 0 && <p className="level-foot" data-warn={!!note || undefined} role={note ? "status" : undefined}>
        {hidden > 0 && <b aria-hidden="true">{said ? `+${hidden}` : t("+{n} weitere", { n: hidden })}</b>}
        {said && <>{note && <TriangleAlert aria-hidden="true" />}<FitLabel options={[...said]} title={said[0]} /></>}
        {note && onNote && each && <button type="button" className="card-open" aria-haspopup="dialog" aria-label={note[0]} onClick={(event) => onNote(event.currentTarget)} />}
      </p>}
    </div>
    {open && (one || open === "*") && <WidgetSheet title={one ? one.title : title} icon={icon} returnFocus={opener} onClose={() => setOpen(null)}>
      {note && (onNote ? <button type="button" className="info-note-full level-note-open" aria-haspopup="dialog" onClick={(event) => onNote(event.currentTarget)}>{note[0]}</button>
        : <p className="info-note-full" role="status">{note[0]}</p>)}
      {one ? <div className="info-section">{one.detail}</div> : items.map((item) => <section key={item.id} className="info-section"><h3>{item.title}</h3>{item.detail}</section>)}
      {extra}
    </WidgetSheet>}
  </>;
}
