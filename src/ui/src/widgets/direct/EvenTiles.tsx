// Buttons of one rank in a card on a phone or tablet: the shortcuts, the PC controls and actions, the home switches and
// the open windows. All tiles of a card have one size, one text and one symbol (evenGrid.ts chooses them for the card's
// size), and the last row stands in the middle. What does not fit is behind "+N", a tile like the others or a narrow one
// beside them, which opens the sheet with all of them; a card with room for one button is that button. Loaded only on a
// device; the look is remote/deviceTiles.css.
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { nameWidth } from "../../evenRow";
import { ChosenWording } from "../../FitLabel";
import { t } from "../../i18n";
import { UnderSheet } from "../pcDirectCover";
import { WidgetSheet } from "../sheet/WidgetSheet";
import { levelZoom } from "./controlStyle";
import { evenGrid, longestWord, type TileText } from "./evenGrid";
import { PlusChip } from "./PlusChip";

/** `names`: what the tile's name may say (evenGrid.ts); a tile with several shows them with `FitLabel` (or `DeckTile`'s
 * `short`), which takes the one chosen here. */
export interface EvenTile extends TileText { node: ReactElement }

const px = (value: string) => parseFloat(value) || 0;
/** The longest word for which the letters in the sheet give way (em, about 23 letters). A longer one, a file's name, would
 * not even stand whole on a phone in the smallest ones. */
export const SHEET_WORD = 11.7;

/** How wide texts are in a font (em), measured at the smallest size, where it matters: a device may have any font. */
const rulers = new Map<string, (text: string) => number>();
function ruler(family: string) {
  let em = rulers.get(family);
  if (!em) {
    const pen = document.createElement("canvas").getContext("2d"), known = new Map<string, number>();
    if (pen) pen.font = `620 12px ${family}`;
    rulers.set(family, em = (text) => {
      let width = known.get(text);
      if (width === undefined) {
        // Titles that change all day (windows) never fill the memory of a page that stays open.
        if (known.size > 999) known.clear();
        known.set(text, width = pen ? pen.measureText(text).width / 12 : nameWidth(text, 1));
      }
      return width;
    });
  }
  return em;
}

/** `live`: the tiles have a state of their own (on, off, 40 %), shown wherever there is room. `sheet`: what "+N" opens,
 * default: all tiles again. While it is open the card's tiles stay in place but rest (pcDirectCover.ts). `onMore`: "+N"
 * leads somewhere else instead (it gets its button, for the way back). `last`: a tile that gives way, the way to that place:
 * it stands behind the others only where all of them keep their place and their whole names. */
export function EvenTiles({ title, icon, tiles, last, live = false, sheet, onMore }: { title: string; icon: ReactNode; tiles: readonly EvenTile[]; last?: EvenTile; live?: boolean;
  sheet?: (close: () => void) => ReactNode; onMore?: (from: HTMLElement | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState({ width: 0, height: 0, gap: 0, scale: 1, font: "sans-serif" });
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    // In screen px, so every level of the card's body gets the same tiles (controlStyle.ts levelZoom).
    const style = getComputedStyle(el), zoom = levelZoom(el);
    const next = { width: (el.clientWidth - px(style.paddingLeft) - px(style.paddingRight)) * zoom,
      height: (el.clientHeight - px(style.paddingTop) - px(style.paddingBottom)) * zoom,
      gap: px(style.columnGap) * zoom, scale: px(style.getPropertyValue("--font-scale")) || 1, font: style.fontFamily };
    setRoom((old) => (Object.keys(next) as (keyof typeof next)[]).every((key) => old[key] === next[key]) ? old : next);
  }, []);
  // After every render on purpose: the text size may change without the card's size. But not without end: with a box that
  // is another size with every look, React would give the whole card up.
  const turns = useRef(0);
  useLayoutEffect(() => {
    if (!turns.current++) requestAnimationFrame(() => { turns.current = 0; });
    if (turns.current < 9) measure();
  });
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, [measure]);
  const grid = (shown: readonly EvenTile[]) => evenGrid(shown, { ...room, em: ruler(room.font) }, live, title);
  const all = last ? [...tiles, last] : tiles, own = grid(tiles.length ? tiles : all), wide = last && tiles.length ? grid(all) : own;
  const whole = !tiles.length || (!own.hidden && !wide.hidden && wide.broken + wide.cut <= own.broken + own.cut);
  const g = whole ? wide : own, placed = whole ? all : tiles;
  const size = (value: number) => `${Math.round(value * 100) / 100}px`;
  const close = () => setOpen(false), openAll = () => { if (onMore) onMore(more.current); else setOpen(true); };
  const word = (most?: number) => longestWord(tiles.map(({ names }) => names[0]), ruler(room.font), most).toFixed(2);
  const drawn = (shown: readonly EvenTile[], wording: (i: number) => number) => shown.map(({ names, node }, i) =>
    <ChosenWording.Provider key={node.key} value={names[wording(i)]}>{node}</ChosenWording.Provider>);
  return <>
    <div ref={box} className="even-tiles" data-look={g.look} data-lines={g.lines} data-state={g.state || undefined} data-live={live || undefined} data-slim={g.slim > 0 || undefined}
      style={{ "--cols": g.cols, "--rows": g.rows, "--tile-font": size(g.font), "--tile-small": size(g.small), "--tile-icon": size(g.icon),
        "--tile-space": size(g.space), "--tile-side": size(g.side), "--tile-text": size(g.text), "--tile-spare": size(g.spare), "--tile-top": size(g.top), "--tile-apart": size(g.apart), "--tile-corner": size(g.round), "--tile-slim": size(g.slim) } as CSSProperties}>
      <UnderSheet.Provider value={open}>{drawn(placed.slice(0, g.shown), (i) => g.wording[i])}</UnderSheet.Provider>
      {g.hidden > 0 && (g.shown > 0 ? <PlusChip ref={more} count={g.hidden} onOpen={openAll} />
        : <button ref={more} type="button" className="even-open" aria-haspopup="dialog" aria-label={`${title} · ${t("Alle zeigen")}`} onClick={openAll}>{icon}<span>{title}</span></button>)}
    </div>
    {open && <WidgetSheet title={title} icon={icon} returnFocus={more} onClose={close}>
      {sheet?.(close) ?? <div className="even-tiles even-sheet" data-look="stack" data-lines={2} data-state={live || undefined} data-live={live || undefined}
        style={{ "--tile-word": word(SHEET_WORD), "--tile-wide": word() } as CSSProperties}>{drawn(tiles, () => 0)}</div>}
    </WidgetSheet>}
  </>;
}
