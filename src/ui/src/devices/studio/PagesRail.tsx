// The pages of the device, always at the right and one below the other, whichever way it is held. A tap shows a page, the
// one shown opens its menu; dragging, the menu or Shift with the arrow keys sort. Each is a still picture of the real page
// on the side shown. What a gesture of the studio holds over a page is only shown here: the gesture finds the pages by
// data-drop-page (drag.ts).
import "../../locales/en-studio";
import "../../locales/en-studio-rail";
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type Ref } from "react";
import { flushSync } from "react-dom";
import { ArrowDown, ArrowUp, Ellipsis, LayoutGrid, Pencil, Plus, Trash2 } from "lucide-react";
import { maxDeviceLayoutPages } from "../../deviceLayouts";
import { nameWidth } from "../../evenRow";
import { useElementSize } from "../../featureHooks";
import { t, tIn } from "../../i18n";
import { keepTabInside } from "../../overlayStack";
import { oriented } from "../../preview/deviceSizes";
import type { Page } from "../../types";
import { pageOf, tidyPage } from "../layout/model";
import type { PageSet, Side } from "../layout/types";
import { MenuItem } from "./barMenu";
import type { StudioDevice } from "./contract";
import { createPageSort, pagesOf, reveal, slideFrom, type PageSort, type SortActions } from "./pageSort";
import { useFade } from "./parts";
import { StillPage } from "./Still";
import { useStudioRoomContext } from "./store";
import { Popover } from "./ui";
import "./rail.css";

interface Picture { width: number; height: number }
/** The size of a page's picture on each side in a column of this size (with its ring), and the height kept for both: turning
 * the device changes the shape of the pictures, never the place of a page. */
export function picturesOf({ width: across, height: along, size }: Pick<StudioDevice, "width" | "height" | "size">, column: { width: number; height: number }): Record<Side, Picture> & { room: number } {
  const wide = (column.width || 102) - 5, high = Math.round(Math.max(72, Math.min(120, (column.height || 600) * .185)));
  const fit = ({ width, height }: Picture): Picture => { const k = Math.min(wide / width, high / height); return { width: Math.round(width * k), height: Math.round(height * k) }; };
  return { portrait: fit(size ? oriented(size, "portrait") : { width: across, height: along }), landscape: fit(size ? oriented(size, "landscape") : { width: along, height: across }), room: high };
}

/** "Start, Seite 1 von 3, 6 Widgets". A page that is called by its number says it once. */
export function pageLabel(name: string, index: number, count: number, widgets: number): string {
  const place = t("Seite {n} von {all}", { n: index + 1, all: count }), holds = widgets === 0 ? t("leer") : widgets === 1 ? t("1 Widget") : t("{n} Widgets", { n: widgets });
  return (name === t("Seite {v}", { v: index + 1 }) ? [place, holds] : [name, place, holds]).join(", ");
}

/** The words of a name with what follows them; a line may break after a hyphen too. */
const wordsOf = (name: string) => name.match(/[^ -]*[ -]*/g)!.filter(Boolean);
/** How wide a name in two lines is, in em (rail.css makes a long one a little smaller). */
export const lineWidth = (name: string) => nameWidth(wordsOf(name).map((word) => word.trim()).join(" "), 2);
/** A name below its picture. Every word is a box of its own: no line breaks inside one. */
const Name = ({ text }: { text: string }) => <span className="st-page-name" style={{ "--em": lineWidth(text).toFixed(2) } as CSSProperties}>
  {wordsOf(text).map((word, i) => <Fragment key={i}><span>{word.trim()}</span>{word.endsWith(" ") && " "}</Fragment>)}</span>;

/** Whether "Lücken schließen" has something to do on this side. A page with more than fits there counts: the studio says so
 * when it is asked. */
export const hasGaps = (set: PageSet, index: number, side: Side) => tidyPage(set, index, side) !== set;

/** The same object while nothing in it changed: with another one every picture would be worked out again. */
function useSteady({ info, name, form, width, height, size, grants }: StudioDevice): StudioDevice {
  return useMemo(() => ({ info, name, form, width, height, size, grants }), [info, name, form, width, height, size, grants]);
}
const steps: Record<string, number> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1, Home: -maxDeviceLayoutPages, End: maxDeviceLayoutPages };
const nobody = () => !document.activeElement || document.activeElement === document.body;

export function PagesRail() {
  const room = useStudioRoomContext(), { studio, half, choice, hand, dropPage, dropRoom } = room;
  const { set, page: shown, side } = studio, { pages } = set, count = pages.length, editable = half === "design";
  const device = useSteady(studio.device);
  const nav = useRef<HTMLElement>(null), list = useRef<HTMLOListElement>(null), current = useRef<HTMLLIElement>(null);
  const sort = useRef<PageSort | null>(null), actions = useRef<SortActions | null>(null);
  const { width, height } = useElementSize(nav);
  const pictures = useMemo(() => picturesOf(device, { width, height }), [device, width, height]), picture = pictures[side];
  const fade = useFade<HTMLOListElement>(), attach = useCallback((element: HTMLOListElement | null) => { list.current = element; fade(element); }, [fade]);
  // Both belong to one page, by its id: they never move on to another one.
  const [menu, setMenu] = useState<string | null>(null), [renaming, setRenaming] = useState<string | null>(null), [said, setSaid] = useState("");
  const nameOf = (index: number) => pages[index].name || t("Seite {v}", { v: index + 1 });

  const focusPage = (index: number) => pagesOf(list.current!)[index]?.querySelector("button")?.focus({ preventScroll: true });
  const focusShown = () => list.current?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
  const choose = (index: number, again = false) => {
    const { id } = pages[index];
    if (index !== shown) { setMenu(null); studio.showPage(index); }
    // The second click of a double click only meant to show the page.
    else if (editable && !again) setMenu((open) => (open === id ? null : id));
  };
  const move = (from: number, to: number) => {
    const { id } = pages[from], name = nameOf(from);
    flushSync(() => { setMenu(null); room.movePage(from, to); });
    if (pagesOf(list.current!)[to]?.dataset.page === id) setSaid(t("„{name}“ ist jetzt Seite {n} von {all}.", { name, n: to + 1, all: count }));
  };
  const add = () => {
    flushSync(room.addPage);
    if (pagesOf(list.current!).length <= count) return;
    setSaid([t("Seite {n} von {all}", { n: count + 1, all: count + 1 }), t("leer")].join(", "));
    // The twelfth page takes the place of the button.
    if (nobody()) focusShown();
  };
  const remove = () => {
    flushSync(() => { setMenu(null); room.removePage(shown); });
    if (nobody()) focusShown();
  };
  const rename = (name: string | null, byKey: boolean) => {
    const index = pages.findIndex((page) => page.id === renaming);
    setRenaming(null);
    if (index < 0) return;
    if (byKey) focusPage(index);
    if (name !== null && name.trim() !== nameOf(index)) room.renamePage(index, name);
  };

  /* ---------- sorting by hand ---------- */
  const placed = useRef(false);
  useLayoutEffect(() => {
    actions.current = {
      lifted: () => { setMenu(null); setRenaming(null); },
      // It lies where it was dropped already.
      dropped: (from, to) => { placed.current = true; move(from, to); placed.current = false; },
      tapped: choose,
    };
  });
  useEffect(() => {
    const made = createPageSort(list.current!, () => actions.current!);
    sort.current = made;
    return () => { made.end(); sort.current = null; };
  }, []);
  const order = pages.map((page) => page.id).join(" "), before = useRef(order);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = order;
    if (was === order || !list.current) return;
    sort.current?.stop();
    if (!placed.current) slideFrom(list.current, was.split(" "));
  }, [order]);
  useEffect(() => {
    if (editable) return;
    sort.current?.stop();
    setMenu(null);
    setRenaming(null);
  }, [editable]);

  /* ---------- the page shown, and a card held over the list ---------- */
  const holding = !!hand, opened = useRef(false);
  useLayoutEffect(() => {
    // Under a card in the hand the list stays; the gesture scrolls it at its ends.
    if (holding || !list.current) return;
    reveal(list.current, shown, opened.current);
    opened.current = true;
  }, [shown, count, holding, pictures.room, height]);
  const origin = hand?.id ? pageOf(set, hand.id) : -1;
  // The gesture knows it exactly for the page under the hand; of the others only the plainly full ones step back.
  const isFull = (index: number) => !!hand && (index === dropPage ? !dropRoom : index !== origin && !studio.hasRoom(hand.kind, index));

  /* ---------- what happens on a page ---------- */
  /** The page an event of the list belongs to; null for its name field and for what stands below the pages. */
  const itemOf = ({ target }: { target: EventTarget }) =>
    target instanceof Element && !(target instanceof HTMLInputElement) ? target.closest<HTMLElement>("[data-page]") : null;
  /** Its place; -1 for none. */
  const at = (event: { target: EventTarget }) => {
    const item = itemOf(event);
    return item && list.current ? pagesOf(list.current).indexOf(item) : -1;
  };
  const by = (event: MouseEvent) => (event.nativeEvent as globalThis.PointerEvent).pointerType;
  const showMenu = (index: number) => {
    if (index !== shown) studio.showPage(index);
    setMenu(pages[index].id);
  };
  const click = (event: MouseEvent) => {
    const index = at(event);
    if (index < 0 || sort.current?.endedDrag(event.nativeEvent)) return;
    // The three dots of a page that is not shown come with the mouse or a pen; a finger there means the page.
    if (index !== shown && by(event) !== "touch" && (event.target as Element).closest(".st-page-more")) showMenu(index);
    else choose(index, event.detail > 1);
  };
  const rightClick = (event: MouseEvent) => {
    const index = at(event);
    if (index < 0) return;
    event.preventDefault();
    // A finger that rests on a page picks it up (pageSort.ts).
    if (editable && by(event) !== "touch") showMenu(index);
  };
  const keys = (event: KeyboardEvent) => {
    const index = at(event), step = steps[event.key];
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "F2" && editable) setRenaming(pages[index].id);
    else if (step === undefined) return;
    else {
      const to = Math.max(0, Math.min(count - 1, index + step));
      if (event.shiftKey) { if (editable && to !== index) move(index, to); }
      else if (to !== index) { studio.showPage(to); focusPage(to); }
    }
    event.preventDefault();
    event.stopPropagation();
  };

  const { id } = pages[shown], name = nameOf(shown);
  return <nav ref={nav} className="st-pages" aria-label={t("Seiten")} data-half={half} data-held={holding ? "" : undefined} data-tour="device-pages"
    style={{ "--st-room": `${pictures.room}px`, "--st-picture": `${picture.height}px` } as CSSProperties}>
    <ol ref={attach} onPointerDown={(event) => { const item = itemOf(event); if (item && editable) sort.current?.press(event.nativeEvent, item); }}
      onClick={click} onContextMenu={rightClick} onKeyDown={keys}>
      {choice && pages.map((page, index) => <PageItem key={page.id} ref={index === shown ? current : undefined} page={page} index={index} name={nameOf(index)}
        label={pageLabel(nameOf(index), index, count, page.widgets.length)} device={device} side={side} picture={picture} active={index === shown} editable={editable}
        open={menu === page.id && index === shown} over={dropPage === index} full={isFull(index)} onRename={renaming === page.id ? rename : undefined} />)}
      {choice && editable && (count < maxDeviceLayoutPages
        ? <li className="st-page-add" data-drop-page={count} data-over={dropPage === count || undefined}>
          <button type="button" className="st-page" onClick={add}>
            <span className="st-page-body"><span className="st-page-view"><Plus size={20} aria-hidden="true" /></span><Name text={tIn("studio", "Neue Seite")} /></span>
          </button>
        </li>
        : <li className="st-pages-full">{t("Mehr als zwölf Seiten gehen nicht.")}</li>)}
    </ol>
    <p className="sr-only" role="status">{said}</p>
    <Popover open={editable && menu === id} anchor={current} label={t("Seite „{name}“", { name })} placement="left" level className="st-menu st-page-menu" onClose={() => setMenu(null)}>
      <PageMenu name={name} first={shown === 0} last={shown === count - 1} gaps={() => hasGaps(set, shown, side)} onRename={() => { setMenu(null); setRenaming(id); }}
        onMove={(step) => move(shown, shown + step)} onTidy={() => { setMenu(null); room.tidyPage(shown); }} onRemove={remove} />
    </Popover>
  </nav>;
}

/** The whole name as a hint, where its lines do not show all of it. */
const wholeName = ({ currentTarget: body }: MouseEvent<HTMLElement>) => {
  const name = body.querySelector<HTMLElement>(".st-page-name")!, words = [...name.children] as HTMLElement[];
  body.title = name.scrollHeight > name.clientHeight + 4 || words.some((word) => word.scrollWidth > word.clientWidth) ? name.textContent! : "";
};
interface PageItemProps {
  ref?: Ref<HTMLLIElement>;
  page: Page; index: number; name: string; label: string;
  device: StudioDevice; side: Side; picture: Picture;
  /** The one on the stage. */
  active: boolean;
  /** Pages can be changed: the settings half only shows them. */
  editable: boolean;
  /** Its menu is there. */
  open: boolean;
  /** What is in the hand is held over it; it has no room for that. */
  over: boolean; full: boolean;
  /** Its name is being written; null: as it was. */
  onRename?: (name: string | null, byKey: boolean) => void;
}
const PageItem = memo(function PageItem({ ref, page, index, name, label, device, side, picture, active, editable, open, over, full, onRename }: PageItemProps) {
  const own = active && editable, under = over && full ? t("Kein Platz") : name;
  return <li ref={ref} data-page={page.id} data-drop-page={index} data-active={active || undefined} data-over={over || undefined} data-full={full || undefined} data-naming={onRename ? "" : undefined}>
    <button type="button" className="st-page" tabIndex={active ? 0 : -1} aria-label={label} aria-current={active ? "page" : undefined}
      aria-haspopup={own ? "dialog" : undefined} aria-expanded={own ? open : undefined} aria-keyshortcuts={editable ? "Shift+ArrowUp Shift+ArrowDown F2" : undefined}>
      <span className="st-page-body" onMouseEnter={wholeName}>
        <span className="st-page-picture">
          {/* Another side is another picture: the one before would stand here in the wrong shape for a moment. */}
          <span className="st-page-view" style={picture}><StillPage key={side} device={device} page={page} side={side} width={picture.width} /></span>
          {/* On its corner, so it takes no room from the name. The page's own button does the same for the page shown. */}
          {editable && <span className="st-page-more" aria-hidden="true"><Ellipsis size={16} /></span>}
        </span>
        <Name text={under} />
      </span>
    </button>
    {onRename && <NameField name={name} number={t("Seite {v}", { v: index + 1 })} onEnd={onRename} />}
  </li>;
});

/** The name as a field in its place below the picture: Enter keeps it, Escape leaves it as it was; empty, the page is called
 * by its number again. */
function NameField({ name, number, onEnd }: { name: string; number: string; onEnd: (name: string | null, byKey: boolean) => void }) {
  const field = useRef<HTMLInputElement>(null), done = useRef(false);
  useLayoutEffect(() => { field.current?.focus({ preventScroll: true }); field.current?.select(); }, []);
  const end = (value: string | null, byKey: boolean) => { if (!done.current) { done.current = true; onEnd(value, byKey); } };
  return <input ref={field} type="text" className="st-page-field" aria-label={t("Seitenname")} defaultValue={name} placeholder={number} maxLength={40} autoComplete="off" spellCheck={false}
    // The window may lose the focus meanwhile; the name stays in the field then.
    onBlur={(event) => { if (document.hasFocus()) end(event.target.value, false); }}
    onKeyDown={(event) => {
      if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
      event.preventDefault();
      event.stopPropagation();
      end(event.key === "Enter" ? event.currentTarget.value : null, true);
    }} />;
}

/** One of the studio's small menus. An entry that cannot be used says why, and stays within reach of the keys for it. */
interface PageMenuProps { name: string; first: boolean; last: boolean; gaps: () => boolean; onRename: () => void; onMove: (step: 1 | -1) => void; onTidy: () => void; onRemove: () => void }
function PageMenu({ name, first, last, gaps, onRename, onMove, onTidy, onRemove }: PageMenuProps) {
  const [tidy] = useState(gaps), only = first && last;
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>("button")], here = entries.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: here + 1, ArrowUp: here - 1, Home: 0, End: entries.length - 1 }[event.key];
    if (event.key === "Tab") keepTabInside(event.currentTarget, event.nativeEvent);
    else if (to !== undefined) { event.preventDefault(); entries[(to + entries.length) % entries.length].focus(); }
  };
  return <div onKeyDown={keys}>
    <h3>{name}</h3>
    <MenuItem icon={Pencil} label={t("Umbenennen")} autoFocus onClick={onRename} />
    {!only && <MenuItem icon={ArrowUp} label={t("Nach oben")} disabled={first} onClick={() => onMove(-1)} />}
    {!only && <MenuItem icon={ArrowDown} label={t("Nach unten")} disabled={last} onClick={() => onMove(1)} />}
    <MenuItem icon={LayoutGrid} label={t("Lücken schließen")} note={tidy ? undefined : t("Hier sind keine Lücken.")} disabled={!tidy} onClick={onTidy} />
    <MenuItem icon={Trash2} label={t("Seite löschen")} note={only ? t("Eine Seite bleibt immer.") : undefined} disabled={only} danger={!only} onClick={onRemove} />
  </div>;
}
