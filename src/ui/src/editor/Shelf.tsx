// The shelf at the left of an editor: a search over everything, the areas, and the tiles of one area in boards. It knows
// nothing of what the things are; an editor hands them in and says what a tap does. It stays as it was left: area, search and
// how far it is scrolled.
import "../locales/en-editors";
import "../locales/en-studio-shelf";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronRight, Plus, type LucideIcon } from "lucide-react";
import { SearchField } from "../devices/studio/ui";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { useRadioGroup } from "../radioGroup";
import { emWidth } from "../textWidth";
import { longestWord, tileKeys, useOneStop } from "./controls";
import type { EditorPlaces } from "./places";

export interface Area { id: string; name: string; icon: LucideIcon }
export interface ShelfThing { id: string; name: string; icon: LucideIcon; /** What it shows now, or what tells it apart. */ line?: string; /** A picture of its own in place of the symbol. */ picture?: ReactNode; /** Leads to more of them. */ opens?: true }
export interface ShelfBoard<T extends ShelfThing> { id?: string; title?: string; things: readonly T[]; /** Shows only so many at first. */ first?: number; note?: ReactNode }

const Tile = memo(function Tile({ thing, line, full: none, adds: more, onTake, onLift }: { thing: ShelfThing; line?: string; full: boolean; adds: boolean; onTake: (id: string) => void; onLift: (event: PointerEvent, id: string, tile: HTMLElement) => void }) {
  const { name, icon: Icon, picture, opens } = thing, full = none && !opens, adds = more && !opens;
  return <button type="button" className="we-tile" data-tile={thing.id} aria-disabled={full || undefined} aria-label={[name, line, adds && t("hinzufügen")].filter(Boolean).join(", ")} title={name} tabIndex={-1}
    onPointerDown={(event) => { if (!full) onLift(event.nativeEvent, thing.id, event.currentTarget); }} onClick={() => onTake(thing.id)}>
    {picture ?? <Icon size={26} aria-hidden="true" />}<span className="we-tile-name" style={longestWord(name)}>{name}</span>{line && <small>{line}</small>}{adds && <Plus className="we-tile-plus" size={14} aria-hidden="true" />}{opens && <ChevronRight className="we-tile-plus" size={16} aria-hidden="true" />}
  </button>;
});

function Board<T extends ShelfThing>({ board, lineOf, full, adds, onTake, onLift }: { board: ShelfBoard<T>; lineOf: (thing: T) => string | undefined; full: boolean; adds: boolean; onTake: (id: string) => void; onLift: (event: PointerEvent, id: string, tile: HTMLElement) => void }) {
  const [all, showAll] = useState(false), { title, things, first, note } = board, shown = !all && first && things.length > first + 1 ? things.slice(0, first) : things;
  return <section className="we-board">
    {title && <h3>{title}</h3>}
    <div className="we-tiles">{shown.map((thing) => <Tile key={thing.id} thing={thing} line={lineOf(thing)} full={full} adds={adds} onTake={onTake} onLift={onLift} />)}</div>
    {shown.length < things.length && <button type="button" className="we-quiet" onClick={() => showAll(true)}>{t("Alle zeigen ({n})", { n: things.length })}</button>}
    {note}
  </section>;
}

/** The least letters of the search, and its symbol, margins and borders (devices/studio/ui.css). */
const LEAST = 14, MARGINS = 56;
/** The search asks a question; where that has no room even in the least letters it is one word, never half a question. Drawn into
 * another place (the head row) it is a new one, so what is measured is always the field that is seen. */
function ShelfSearch({ input, value, onChange, label }: { input: RefObject<HTMLInputElement | null>; value: string; onChange: (text: string) => void; label: string }) {
  const field = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { field.current = input.current?.parentElement ?? null; }, [input]);
  const { width } = useElementSize(field), need = useMemo(() => emWidth(400, LEAST)(label) * LEAST + MARGINS, [label]);
  return <SearchField ref={input} value={value} onChange={onChange} label={label} placeholder={width && need > width ? t("Suchen") : label} />;
}

export interface ShelfProps<T extends ShelfThing> {
  places: EditorPlaces;
  head: HTMLElement | null;
  areas: readonly Area[];
  area: string;
  onArea: (id: string) => void;
  query: string;
  onQuery: (text: string) => void;
  placeholder: string;
  /** The boards of the area, or what the search found. */
  boards: readonly ShelfBoard<T>[];
  /** Above the boards: the ready-made ones, a form. */
  before?: ReactNode;
  /** Between the search and the areas, whatever is shown: what has been chosen so far. */
  strip?: ReactNode;
  /** What to do when nothing was found. */
  nothing?: ReactNode;
  lineOf: (thing: T) => string | undefined;
  /** It is full: a tap says so. */
  full: boolean;
  onTake: (id: string) => void;
  onLift: (event: PointerEvent, id: string, tile: HTMLElement) => void;
  /** Something is chosen in place of something else: what for, and the way back. */
  instead?: { title: string; onBack: () => void };
  /** A tap adds something, although there is a way back: one group of things is open. */
  adds?: boolean;
  /** The keyboard opened it: it begins in the search. */
  focusSearch?: boolean;
  /** How far the list was scrolled, and for what; kept while something else stands in the shelf's place. */
  place: RefObject<{ key: string; top: number }>;
}
export function Shelf<T extends ShelfThing>({ places, head, areas, area, onArea, query, onQuery, placeholder, boards, before, strip, nothing, lineOf, full, onTake, onLift, instead, adds = !instead, focusSearch, place }: ShelfProps<T>) {
  const list = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null), radios = useRadioGroup(areas.map(({ id }) => id), query ? undefined : area);
  useOneStop(list);
  // Only when it comes up, never while it is there.
  const [starts] = useState(focusSearch);
  useEffect(() => { if (starts) search.current?.focus({ preventScroll: true }); }, [starts]);
  // Another area or search begins at its top; the same one goes on where it was.
  const key = `${area} ${query} ${instead?.title ?? ""}`;
  useLayoutEffect(() => { if (list.current) list.current.scrollTop = place.current.key === key ? place.current.top : 0; }, [key, place]);
  // What was searched for is on the widget: going back means that, not the word in the field.
  const [used, setUsed] = useState(""), idle = !query || used === query;
  const first = boards.flatMap((board) => board.things)[0];
  const onSearchKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" && query && first) { event.preventDefault(); setUsed(query); onTake(first.id); }
    if (event.key === "ArrowDown") { event.preventDefault(); list.current?.querySelector<HTMLElement>("[data-tile]")?.focus(); }
  };
  const field = <div className="we-search" data-idle={idle || undefined} onKeyDown={onSearchKey}><ShelfSearch input={search} value={query} onChange={(text) => { setUsed(""); onQuery(text); }} label={placeholder} /></div>;
  return <div className="we-shelf" data-instead={instead ? "" : undefined}>
    {instead && <div className="we-instead"><button type="button" className="we-icon" aria-label={t("Zurück")} title={t("Zurück")} onClick={instead.onBack}><ArrowLeft size={22} aria-hidden="true" /></button><h2>{instead.title}</h2></div>}
    {places.flat && head ? createPortal(field, head) : field}
    {strip}
    {areas.length > 1 && <div className="we-areas" role="radiogroup" aria-label={t("Bereiche")} onKeyDown={radios.onKeyDown}>
      {areas.map(({ id, name, icon: Icon }, i) => <button key={id} type="button" role="radio" aria-checked={!query && id === area} aria-label={name} title={name} tabIndex={radios.tabIndex(i)} onClick={() => { onQuery(""); onArea(id); }}>
        <Icon size={24} aria-hidden="true" /><span>{name}</span></button>)}
    </div>}
    <div ref={list} className="we-list" onKeyDown={tileKeys} onScroll={(event) => { place.current = { key, top: event.currentTarget.scrollTop }; }}>
      {!query && before}
      {boards.map((board) => <Board key={`${query ? "found" : area} ${board.id ?? board.title ?? ""}`} board={board} lineOf={lineOf} full={full} adds={adds} onTake={onTake} onLift={onLift} />)}
      {query && !first && <div className="we-none"><strong>{t("Nichts gefunden")}</strong>{nothing}</div>}
    </div>
  </div>;
}
