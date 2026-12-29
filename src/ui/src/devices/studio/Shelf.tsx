// The left column of the studio while a device is arranged: the shelf with every widget, or in its place the settings of a
// card. The widgets stand there as they look on the device, at the size one switch says (Klein, Mittel, Groß), so the size
// is seen before anything is added. They keep the way the device is usually held: turning it moves nothing here.
import "../../locales/en-studio-shelf";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { Activity, Clock3, LayoutGrid, Monitor, Music, SlidersHorizontal } from "lucide-react";
import { useProfile, useSnapshot } from "../../DeckContext";
import { presenceFrom, presenceKey } from "../../dialogs/librarySetup";
import { emptyStart } from "../../editor/emptyStart";
import { t } from "../../i18n";
import { useRadioGroup } from "../../radioGroup";
import { emWidth } from "../../textWidth";
import type { WidgetKind } from "../../types";
import { newPanelWidgets, withSeen } from "../customLayout";
import { presetNames, type PresetId } from "../layout/sizes";
import { usualSide } from "../layout/types";
import { CardSettings } from "./CardSettings";
import { useStudio, type StudioDevice } from "./contract";
import { boardNames, findItems, isThere, kindBoards, kindsOn, layTiles, missingFor, ownConfigs, pcItems, type BoardId, type Configs, type ShelfItem } from "./shelfItems";
import { ShelfTile } from "./ShelfTile";
import { useCell } from "./Still";
import { useStudioRoomContext } from "./store";
import { SearchField, Segmented, type Icon } from "./ui";
import "./shelf.css";

const icons: Readonly<Record<BoardId, Icon>> = { pc: Monitor, time: Clock3, media: Music, system: Activity, control: SlidersHorizontal, more: LayoutGrid };
const sizes = (["small", "medium", "large"] as const).map((id) => ({ id, get label() { return presetNames[id]; } }));
/** px at the normal text size: a heading between tiles, and the room before the next one. */
const headingRoom = 44, groupGap = 10;
/** The board shown last: it is still there when the person comes back from the device's settings. */
let lastBoard: BoardId = "time";

/** What a device's pictures depend on; the rest of its state changes all the time (battery, last seen). */
function useSteadyDevice(device: StudioDevice): StudioDevice {
  const kept = useRef(device), key = ({ info, width, height, form, size }: StudioDevice) => JSON.stringify([info?.id, info?.layoutId, info?.interfaceDesign, width, height, form, size]);
  if (key(kept.current) !== key(device)) kept.current = device;
  return kept.current;
}
/** The list's own width without its scrollbar; hidden behind a card's settings it keeps the last one. */
function useWidth() {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const read = () => { if (element.clientWidth) setWidth(element.clientWidth); };
    read();
    const size = new ResizeObserver(read);
    size.observe(element);
    return () => size.disconnect();
  }, []);
  return [box, width] as const;
}
interface Group { title?: string; isNew?: boolean; items: ShelfItem[] }

function Shelf({ hidden }: { hidden: boolean }) {
  const studio = useStudio(), { withPc, layout, edit, hand } = useStudioRoomContext(), profile = useProfile();
  const { preset, set } = studio, device = useSteadyDevice(studio.device), { form } = device, side = usualSide(form);
  const [chosen, choose] = useState<BoardId>(lastBoard), [query, setQuery] = useState("");
  const board = chosen === "pc" && !withPc ? "time" : chosen, searching = query.trim() !== "";

  /* ---------- what stands there ---------- */
  const { settings: { widgetTemplates: templates, fontScale, weather }, layouts: { standard: start }, deviceLayouts } = profile;
  // Set up at the PC, on this device or on another one: in this order.
  const ownKey = useMemo(() => JSON.stringify(ownConfigs([...(withPc ? start : []), ...set.pages, ...(deviceLayouts ?? []).flatMap((l) => l.pages ?? [])])), [withPc, start, set, deviceLayouts]);
  const kinds = useMemo(() => kindBoards(templates, JSON.parse(ownKey) as Configs), [templates, ownKey]);
  const freshIds = JSON.stringify(withPc ? newPanelWidgets(profile, layout).map((w) => w.id) : []);
  const own = useMemo(() => pcItems(start, new Set(JSON.parse(freshIds) as string[])), [start, freshIds]);
  const groups = useMemo((): Group[] => {
    if (searching) {
      // The PC's widgets carry the names of their kinds; only one with a name of its own is something else to find.
      const named = withPc ? [...own.fresh, ...own.others].filter((item) => item.config?.title) : [];
      return [{ items: findItems([...Object.values(kinds).flat(), ...named], query) }];
    }
    if (board !== "pc") return [{ items: kinds[board] }];
    if (!own.fresh.length) return [{ items: own.others }];
    return [{ title: t("Neu vom PC"), isNew: true, items: own.fresh }, ...(own.others.length ? [{ title: t("Auf deinem PC"), items: own.others }] : [])];
  }, [searching, query, board, kinds, own, withPc]);
  const found = groups.reduce((sum, group) => sum + group.items.length, 0);

  // What came to the PC and lies on the device now is no longer new, however it got there.
  const onDevice = useMemo(() => set.pages.flatMap((page) => page.widgets), [set]);
  const copied = JSON.stringify(own.fresh.filter((item) => onDevice.some((w) => w.kind === item.kind && JSON.stringify(w.config) === JSON.stringify(item.config))).map((item) => item.id));
  const see = (ids: string[]) => { if (layout && ids.length) edit.editLayout(layout.id, (l) => { l.seenPanelWidgets = withSeen(profile, l.seenPanelWidgets, ids.map((id) => id.slice("pc:".length))); }, { history: false }); };
  const latest = useRef({ studio, see });
  useLayoutEffect(() => { latest.current = { studio, see }; });
  useEffect(() => { latest.current.see(JSON.parse(copied) as string[]); }, [copied]);

  /* ---------- where it stands ---------- */
  const [box, width] = useWidth(), list = useRef<HTMLDivElement>(null), cell = useCell(device, side), { w: cellWidth, h: cellHeight } = cell, letters = Math.max(1, fontScale ?? 1);
  const connected = useSnapshot(presenceKey), missing = useMemo(() => { const presence = presenceFrom(connected, { weather }); return (item: ShelfItem) => missingFor(item, presence); }, [connected, weather]);
  const { tiles, headings, height, text } = useMemo(() => {
    const headings: { title: string; isNew: boolean; y: number }[] = [], wide = emWidth(600, 13);
    let top = 0, text = Infinity;
    const tiles = groups.flatMap(({ title, isNew = false, items }) => {
      if (title) { headings.push({ title, isNew, y: top }); top += headingRoom * letters; }
      const from = top, group = layTiles(items, { form, side, preset, width, cell: { w: cellWidth, h: cellHeight }, letters, missing, wide });
      top += group.height + (title ? groupGap : 0);
      text = Math.min(text, group.text);
      return group.tiles.map((tile) => ({ ...tile, y: Math.round(from + tile.y) }));
    });
    return { tiles, headings, height: top, text };
  }, [groups, form, side, preset, width, cellWidth, cellHeight, letters, missing]);
  // Asked once per kind and state of the page: the answer tries the whole page with one more card.
  const page = set.pages[studio.page], pageKey = JSON.stringify([form, page]), rooms = useRef({ key: "", full: new Map<WidgetKind, boolean>() });
  if (rooms.current.key !== pageKey) rooms.current = { key: pageKey, full: new Map() };
  const isFull = (kind: WidgetKind) => {
    const { full } = rooms.current;
    if (!full.has(kind)) full.set(kind, !!page && !studio.hasRoom(kind));
    return full.get(kind)!;
  };

  useLayoutEffect(() => { list.current?.scrollTo?.({ top: 0 }); }, [board, query]);
  // Another size: the widget that stood at the top stays there.
  const anchor = useRef<string | null>(null);
  const resize = (next: PresetId) => {
    const top = list.current?.scrollTop ?? 0;
    anchor.current = top < 20 ? null : [...tiles].sort((a, b) => a.y - b.y).find((tile) => tile.y + tile.height > top + 40)?.item.id ?? null;
    studio.setPreset(next);
  };
  useLayoutEffect(() => {
    const tile = anchor.current && tiles.find(({ item }) => item.id === anchor.current);
    if (tile) list.current?.scrollTo?.({ top: Math.max(0, tile.y - 4) });
    anchor.current = null;
  }, [tiles]);

  /* ---------- what can be done ---------- */
  const lifted = useRef<string | null>(null);
  /** A card people fill themselves starts empty, though its picture shows an example. Not on a typical phone nobody has paired: there its
   * shortcuts cannot be chosen (Studio.tsx). */
  const asNew = useCallback(({ kind, config, certain }: ShelfItem) => { const { studio: now } = latest.current; return { kind, config: (!certain && (now.device.info || kind !== "shortcuts") && emptyStart(kind)) || config, preset: now.preset }; }, []);
  const add = useCallback((item: ShelfItem) => { latest.current.studio.add(asNew(item)); }, [asNew]);
  const lift = useCallback((event: ReactPointerEvent<HTMLElement>, item: ShelfItem, picture: HTMLElement) => {
    lifted.current = item.id;
    latest.current.studio.lift(event, asNew(item), picture);
  }, [asNew]);
  const boards = [...(withPc ? ["pc" as const] : []), ...Object.keys(kindsOn) as BoardId[]], choice = useRadioGroup(boards, searching ? undefined : board);
  const show = (id: BoardId) => { lastBoard = id; choose(id); setQuery(""); };
  const inHand = hand && hand.id === null ? lifted.current : null;
  // The hint is as large as what is typed (16 px, ui.css). The field is as wide as the list: where the whole hint has no room beside the sign, one word has.
  const search = t("Widget suchen"), hint = width && emWidth(400, 16)(search) * 16 * letters > width - 50 ? t("Suchen") : search;

  return <div className="shelf" hidden={hidden}>
    <div className="shelf-boards" role="radiogroup" aria-label={t("Kategorien")} onKeyDown={choice.onKeyDown}>
      {boards.map((id, index) => { const Symbol = icons[id]; return <button key={id} type="button" role="radio" aria-checked={!searching && id === board} aria-label={boardNames[id]} tabIndex={choice.tabIndex(index)}
        data-news={(id === "pc" && own.fresh.length > 0) || undefined} onClick={() => show(id)}>
        <i><Symbol size={20} aria-hidden="true" /></i>
        {id === "time" ? <><span className="shelf-long">{boardNames.time}</span><span className="shelf-short">{t("Zeit")}</span></> : <span>{boardNames[id]}</span>}
      </button>; })}
    </div>
    <header className="shelf-head">
      <SearchField className="shelf-search" value={query} onChange={setQuery} label={search} placeholder={hint} />
      <div className="shelf-sizes"><Segmented<PresetId> calm oneRow label={t("Größe der Widgets")} value={preset} onChange={resize} options={sizes} /></div>
    </header>
    {/* The marked board says it already; a screen reader hears it, and how much a search found. */}
    <h2 className="sr-only" aria-live="polite">{!searching ? boardNames[board] : found ? t("{n} gefunden", { n: found }) : t("Nichts gefunden")}</h2>
    <div ref={list} className="shelf-list">
      <div ref={box} className="shelf-box" style={{ height, "--shelf-text": `${text}px` } as CSSProperties}>
        {headings.map(({ title, isNew, y }) => <div key={title} className="shelf-heading" style={{ transform: `translate3d(0, ${y}px, 0)`, height: headingRoom * letters }}>
          <h3>{title}</h3>{isNew && <button type="button" className="text-button" onClick={() => see(own.fresh.map((item) => item.id))}>{t("Alle gesehen")}</button>}</div>)}
        {width > 0 && tiles.map(({ item, size, ...tile }) => <ShelfTile key={item.id} item={item} device={device} side={side} w={size.w} h={size.h} {...tile}
          there={page && isThere(item, page.widgets) ? "here" : isThere(item, onDevice) ? "elsewhere" : null} full={isFull(item.kind)} taken={inHand === item.id} onAdd={add} onLift={lift} />)}
      </div>
      {!found && <div className="shelf-none">{searching
        ? <><strong>{t("Nichts gefunden")}</strong><p>{t("Versuch es mit „Musik“ oder „Licht“.")}</p><button type="button" className="secondary-button" onClick={() => setQuery("")}>{t("Suche leeren")}</button></>
        : <p>{t("Auf den Start-Seiten deines PCs liegt noch kein Widget.")}</p>}</div>}
    </div>
  </div>;
}

export function ShelfColumn() {
  const { configuring } = useStudio(), { status, remote } = useStudioRoomContext();
  return <div className="studio-ui shelf-column" data-tour="device-shelf">
    {/* Before the PC says how it is used, it is not known which boards there are. */}
    {(status || remote.failed) && <Shelf hidden={configuring !== null} />}
    <CardSettings />
  </div>;
}
