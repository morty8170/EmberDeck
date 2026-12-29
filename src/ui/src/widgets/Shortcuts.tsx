// Shortcuts: programs, games, web pages and Windows settings as tiles; as many as fit, the rest behind "Alle" (on a phone
// or tablet behind "+N", ShortcutsDevice.tsx).
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { ExternalLink, Gamepad2, LayoutGrid, Monitor, Plus, Settings2 } from "lucide-react";
import { useShotAnswer } from "../capture/shotAnswer";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { editWidget } from "../editor/entrances";
import { signs } from "../editor/lateSigns";
import { inCard, lazyModule, lazyPart, useModule } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { runShortcut } from "../runShortcut";
import { cardShortcuts, ownChoice } from "../shortcutCards";
import { hostRole } from "../transport";
import { emWidth, linesOf } from "../textWidth";
import type { Shortcut, WidgetConfig } from "../types";
import { SketchContext, WidgetIdContext } from "../widgetContext";
import { Empty } from "./Basics";
import { Nothing } from "./Nothing";

/** The tiles on a phone or tablet (loaded only there). */
const ShortcutsDevice = lazyPart(() => import("./ShortcutsDevice").then((m) => m.ShortcutsDevice), inCard);

/** A shortcut's own picture, the symbol it carries, or one for what it opens. */
export function ShortcutIcon({ shortcut: { icon, sign, type } }: { shortcut: Shortcut }) {
  const loaded = useModule(!icon && sign ? signs : null), Sign = loaded?.signIcon(sign), waits = !icon && !!sign && !loaded, [late, setLate] = useState(false);
  useEffect(() => { if (!waits) return; const timer = window.setTimeout(() => setLate(true), 800); return () => window.clearTimeout(timer); }, [waits]);
  if (icon) return <img src={icon} alt="" />;
  if (Sign) return <Sign size={23} />;
  const Usual = type === "system" ? Monitor : type === "url" ? ExternalLink : Gamepad2;
  // The symbols load with the first card that has one: for a moment its place stays free, so no other one shows for a blink.
  return <Usual size={23} style={waits && !late ? { visibility: "hidden" } : undefined} />;
}

/** A tile's width with room for its name: under the symbol, and beside it (two low rows on a card wide enough for two such
 * tiles, design/details.css); and the narrowest one. */
const ROOMY = 92, BESIDE = 108, NARROW = 68;
/** The rows and columns that hold all `count` tiles with as few empty places as possible and well-shaped tiles (a little
 * wider than high): four are 2 × 2, never three and one. All tiles have one size. Null: they do not fit. `usable` says
 * which tile (width, height) can be used. */
export function fullGrid(count: number, width: number, height: number, gapX: number, gapY: number, usable: (w: number, h: number) => boolean) {
  let best: { cols: number; rows: number } | null = null, least = Infinity;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const w = (width - (cols - 1) * gapX) / cols, h = (height - (rows - 1) * gapY) / rows;
    if (!(w > 0 && h > 0) || !usable(w, h)) continue;
    // The emptier the last row, the worse: five are three and two, seven are four and three, never six and one.
    const cost = (cols * rows - count) / cols * 2.5 + Math.abs(Math.log(w / h / 1.3));
    if (cost < least) { least = cost; best = { cols, rows }; }
  }
  return best;
}
/** The least letters of a name, and the widest a tile gets for the sake of one: a very long name does not take the others' places. */
const LEAST = 12, WIDEST = 120, WIDEST_LOW = 160;
/** What a tile's edge and margins take, with 2 px to spare; beside the symbol that and the gap as well (design/details.css, controlCards.css). */
const UNDER = 10, SIDE = 36;
/** The lines of a name in two of them stand this close, and the lowest tile that holds the symbol, the gap and both. */
const LINE = 1.15, TWO = 67;
/** How wide the names are in the least letters: in two lines, and in one. */
export function namesNeed(labels: readonly string[], em: (text: string) => number): { two: number; one: number } {
  const of = (text: string) => em(text) * LEAST;
  return { two: Math.max(0, ...labels.map((label) => { const words = label.trim().split(/\s+/); return Math.min(...words.map((_, i) => Math.max(of(words.slice(0, i + 1).join(" ")), i + 1 < words.length ? of(words.slice(i + 1).join(" ")) : 0))); })), one: Math.max(0, ...labels.map((label) => of(label.trim()))) };
}
const noNames = { two: 0, one: 0 };
/** The narrowest tile of this height on which every name is whole: in two lines under the symbol, in one where there is no height for
 * two; on a low one in one line, beside the symbol or, where that is enough, under it. */
const leastTile = (h: number, { two, one }: { two: number; one: number }) => (h >= TWO ? Math.max(NARROW, Math.min(WIDEST, two + UNDER)) : h >= 60 ? Math.max(NARROW, Math.min(WIDEST_LOW, one + UNDER)) : one + UNDER < BESIDE && one > 0 ? Math.max(NARROW, one + UNDER) : Math.max(BESIDE, Math.min(WIDEST_LOW, one + SIDE)));
/** Columns and rows for `count` shortcuts in the card's inner size: all of them where they fit (fullGrid). Otherwise the
 * names keep their room (ROOMY, BESIDE) and the rest is behind "Alle", which takes one place like any tile; where only one
 * row or one such column fits the tiles get NARROW (each column more is a shortcut more). */
export function shortcutGrid(count: number, width: number, height: number, gapX: number, gapY: number, need = noNames) {
  // A tile high enough for the name under the symbol, or a low one (a finger's 44 px) with room for the name beside it.
  const full = fullGrid(count, width, height, gapX, gapY, (w, h) => h >= 44 && w >= (h >= 60 ? leastTile(h, need) : Math.max(BESIDE, Math.min(WIDEST_LOW, need.one + SIDE))));
  if (full) return full;
  // Two rows of a finger's height (44 px) before one taller one; 60 px per row from there on.
  const minRow = height < 120 + gapY ? 44 : 60;
  const maxRows = Math.max(1, Math.floor((height + gapY) / (minRow + gapY)));
  const roomy = minRow === 44 && width >= 2 * BESIDE + gapX ? BESIDE : ROOMY;
  const usual = maxRows === 1 || (minRow === 60 && width < 2 * roomy + gapX) ? NARROW : roomy, minimum = need === noNames ? usual : Math.max(usual, leastTile((height - (maxRows - 1) * gapY) / maxRows, need));
  const cols = Math.max(1, Math.min(count, Math.floor((width + gapX) / (minimum + gapX))));
  return { cols, rows: Math.min(Math.ceil(count / cols), maxRows) };
}

const twoLines: CSSProperties = { lineHeight: LINE, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, whiteSpace: "normal", textWrap: "balance" };
/** A name on a tile of this size, whose letters are `font` px (`em` measures it in them): a second line where the tile is high enough,
 * then smaller letters, never below 12 px, before a word would be cut off or stand over the edge. Undefined: it has room as it is. `beside`: it stands
 * beside the symbol. */
export function nameFit(label: string, width: number, height: number, font: number, beside: boolean, em: (text: string) => number): CSSProperties | undefined {
  // The symbol as the styles draw it (design/dashboard.css): never more than 46 % of the tile inside its margins.
  const room = width - (beside ? SIDE : UNDER), sign = Math.min(Math.max(20, Math.min(34, 8 + width * .14)), .46 * (height - 8)), text = label.trim();
  for (let size = font; ; size = Math.max(12, size - .5)) {
    const lines = linesOf(text, room / size, em), high = !beside && sign + 2 * LINE * size + 12 <= height, fit = size < font ? { fontSize: size } : undefined;
    // One line stands as high as the font wants; with large text that can be too much for a low tile.
    if (lines === 1 && (beside || size <= 12 || sign + 1.34 * size + 12 <= height)) return fit;
    if (high && lines === 2) return { ...fit, ...twoLines };
    // The least letters, a little closer together.
    if (size <= 12) return { ...fit, letterSpacing: "-.03em", ...(high && lines < Infinity ? twoLines : {}) };
  }
}

const programButtons = lazyModule(notOnPhone("widgets/programButtons.tsx", () => import("./programButtons")));
export interface ShortcutTilesProps {
  expanded?: boolean;
  onOpen?: () => void;
  /** Which ones this card shows (shortcutCards.ts), also in the dialog its "Alle" opens (`expanded`). */
  config?: Pick<WidgetConfig, "shortcutIds" | "shortcutGroup" | "shortcutShows" | "programs" | "programsOff">;
  /** They have only just come: a tap still means what stood there before. */
  fresh?: () => boolean;
}
/** The card; with buttons for the program in front once that is switched on. As a picture in its editor only when that shows such a page. */
export function ShortcutsWidget(props: ShortcutTilesProps) {
  const { programs, programsOff } = props.config ?? {}, on = useContext(SketchContext) !== true && !programsOff && !!programs?.length && hostRole() === "panel", late = useModule(on ? programButtons : null);
  return on && late ? <late.ProgramTiles {...props} Tiles={ShortcutTiles} /> : <ShortcutTiles {...props} />;
}
function ShortcutTiles({ expanded = false, onOpen, config = {}, fresh }: ShortcutTilesProps) {
  const { run } = useDeckActions(), answer = useShotAnswer();
  const profile = useProfile();
  // The widget shows as many shortcuts as fit (at least 44 px high in two short rows, otherwise 60 px); "Alle" only
  // appears when some do not fit.
  const all = cardShortcuts(profile.shortcuts, config), group = ownChoice(config) || config.shortcutShows === "all" ? undefined : config.shortcutGroup;
  const labels = all.map(({ label }) => label).join("\n"), again = useRef<(() => void) | null>(null), known = useRef({ font: 0, weight: 600 });
  const box = useRef<HTMLDivElement>(null), id = useContext(WidgetIdContext);
  const device = hostRole() !== "panel";
  // `beside`: low tiles with the name beside the symbol (design/details.css).
  const [layout, setLayout] = useState<{ cols: number; rows: number; beside: boolean; w: number; h: number; font: number; weight: number } | null>(null);
  useEffect(() => {
    if (expanded || !box.current || !all.length) return;
    const element = box.current;
    const px = (value: string) => parseFloat(value) || 0;
    /** The letters as the card's styles want them (its text size, the person's), without what nameFit made of them. Where only "Alle" has
     * room no name is drawn: then the ones known so far. */
    const letters = () => {
      const name = element.querySelector<HTMLElement>(".shortcut-button > span"), own = name?.style.fontSize ?? "";
      if (!name) return known.current;
      name.style.fontSize = "";
      const style = getComputedStyle(name), found = { font: px(style.fontSize), weight: px(style.fontWeight) || 500 };
      name.style.fontSize = own;
      return known.current = found;
    };
    const measure = () => {
      const style = getComputedStyle(element);
      const width = element.clientWidth - px(style.paddingLeft) - px(style.paddingRight);
      const height = element.clientHeight - px(style.paddingTop) - px(style.paddingBottom);
      if (!(width > 0 && height > 0)) return;
      const gapX = px(style.columnGap), gapY = px(style.rowGap);
      const { font, weight } = letters();
      const next = shortcutGrid(all.length, width, height, gapX, gapY, namesNeed(labels.split("\n"), emWidth(weight, LEAST)));
      const w = Math.floor((width - (next.cols - 1) * gapX) / next.cols), h = Math.floor((height - (next.rows - 1) * gapY) / next.rows), beside = h < 60 && w >= BESIDE;
      setLayout((old) => old && old.cols === next.cols && old.rows === next.rows && old.beside === beside && old.w === w && old.h === h && old.font === font && old.weight === weight ? old : { ...next, beside, w, h, font, weight });
    };
    // Only the letters: were it columns and rows again, the two could take turns for ever.
    again.current = () => { const { font, weight } = letters(); setLayout((old) => (old && (old.font !== font || old.weight !== weight) ? { ...old, font, weight } : old)); };
    const observer = new ResizeObserver(measure); observer.observe(element); measure();
    return () => observer.disconnect();
  }, [expanded, all.length, labels]);
  // Other columns, or names beside the symbol: the styles have other letters for them.
  useLayoutEffect(() => { again.current?.(); }, [layout?.cols, layout?.rows, layout?.beside]);
  // Nothing to show, or a chosen group without shortcuts (renamed, or its last one deleted): say so.
  const favourites = !profile.shortcuts.length || ownChoice(config), edit = device || !id ? undefined : () => editWidget({ id });
  const empty = !all.length && favourites ? <Empty icon={Gamepad2} title={t("Platz für deine Favoriten")} action={edit} actionLabel={t("Shortcuts aussuchen")} actionIcon={Plus} />
    : !all.length && <Empty icon={LayoutGrid} title={t("Keine Shortcuts in der Gruppe {name}", { name: group ?? "" })}
      detail={t("Shortcuts einer Gruppe zuordnen oder in den Widget-Einstellungen eine andere Gruppe wählen.")}
      action={edit} actionLabel={t("Shortcuts bearbeiten")} actionIcon={Settings2} />;
  if (device) return all.length ? <ShortcutsDevice shortcuts={all} />
    : <Nothing icon={LayoutGrid} title={!favourites ? t("Keine Shortcuts in der Gruppe {name}", { name: group ?? "" }) : t("Noch keine Shortcuts")} detail={t("Am PC einrichten.")} />;
  // Over the whole card, not in its first place; the card itself has no surface of its own, only its tiles.
  if (empty) return <div style={expanded ? undefined : { height: "100%", borderRadius: "var(--card-radius)", background: "var(--u-base)" }}>{empty}</div>;
  const grid = !expanded && all.length ? layout : null;
  const columns = grid ? `repeat(${grid.cols}, minmax(0, 1fr))` : undefined;
  const capacity = grid ? grid.cols * grid.rows : 4;
  // The widget has no visible header, so when not everything fits, the last tile becomes "Alle".
  const overflow = !expanded && all.length > capacity;
  const visible = overflow ? all.slice(0, Math.max(0, capacity - 1)) : all;
  return (
    <div ref={box} className={expanded ? "shortcut-grid all-shortcuts" : "shortcut-grid quick-shortcuts fill"}
      data-beside={grid?.beside || undefined} data-free={(grid && !overflow && all.length < grid.cols * grid.rows) || undefined}
      style={grid ? { gridTemplateColumns: columns, gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` } : undefined}>
      {visible.map((shortcut) => (
        <button
          key={shortcut.id}
          className="shortcut-button"
          data-id={shortcut.id}
          title={shortcut.label}
          aria-label={shortcut.label}
          onClick={() => { if (!fresh?.()) answer(shortcut, runShortcut(run, shortcut)); }}
        >
          <ShortcutIcon shortcut={shortcut} />
          <span style={grid?.font ? nameFit(shortcut.label, grid.w, grid.h, grid.font, grid.beside, emWidth(grid.weight, grid.font)) : undefined}>{shortcut.label}</span>
        </button>
      ))}
      {overflow && <button className="shortcut-all" aria-haspopup="dialog" onClick={onOpen}
        aria-label={group ? t("Alle {n} Shortcuts der Gruppe {name} zeigen", { n: all.length, name: group }) : t("Alle {n} Shortcuts zeigen", { n: all.length })}><LayoutGrid size={18}/><span>{t("Alle")}{" "}{all.length}</span></button>}
    </div>
  );
}
