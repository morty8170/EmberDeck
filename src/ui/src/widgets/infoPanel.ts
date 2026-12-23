// News and prices on the PC (InfoWidgets.tsx, design/panelCards.css): whole rows, whole tiles and whole numbers only. Each
// function measures its box in the page and is run again with every change of its size or content (usePanelFit).
import { fitEntries, px } from "./panelRoom";

/** The letters' size in this window: the person's times the window's (shell/theme.ts). */
const scaleOf = (box: HTMLElement) => parseFloat(getComputedStyle(box).getPropertyValue("--font-scale")) || 1;

/** A list of headlines or prices: it ends below a whole entry, on a wide card in as many columns as show more of them. */
export const fitRows = (box: HTMLElement) => fitEntries(box, 330 * scaleOf(box));

/** Prices side by side: only as many as stand there whole, a number is never shortened. */
export function fitStrip(box: HTMLElement) {
  const cells = [...box.children] as HTMLElement[];
  for (const cell of cells) cell.hidden = false;
  const cut = () => [...box.querySelectorAll<HTMLElement>("strong, .market-change")].some((number) => number.scrollWidth > number.clientWidth);
  for (let shown = cells.length; shown > 1 && cut();) cells[--shown].hidden = true;
}

/** Between two tiles; the least height of a picture above the words, in widths of its tile, and the one it likes. */
const GAP = 10, FLAT = .36, WIDE = 9 / 16;
type Look = "above" | "beside" | "plain";
/** The narrowest tile of a look (CSS px at text size 1). */
const LEAST: Record<Look, number> = { above: 200, beside: 280, plain: 220 };

/** Headlines as tiles: rows of whole tiles that share the card's height. The picture stands above the words where that shows
 * every tile or at least two rows of three; else beside them, and without room for both the words stand alone. A title has
 * two lines at least, below its picture three; it has up to six (there four) before the summary takes what is left. */
export function fitTiles(box: HTMLElement) {
  const tiles = [...box.children] as HTMLElement[], at = box.scrollTop, scale = scaleOf(box), count = tiles.length;
  const set = (name: string, value: string | number) => box.style.setProperty(name, `${value}`);
  box.style.marginBottom = "";
  set("--words", "0px");
  // Measured with a scrollbar: without one the tiles are wider, never narrower.
  box.toggleAttribute("data-fit", true);
  const width = box.clientWidth, room = box.clientHeight;
  if (!count || !width || !room) return void box.toggleAttribute("data-fit", false);
  const texts = tiles.map((tile) => tile.querySelector<HTMLElement>(".news-text")!), pictured = tiles.map((tile) => !!tile.querySelector(".news-image"));
  /** Height of each tile's title and source with a title of at most `lines` lines, its two borders (and what was rounded off). */
  const words = (lines: number) => { set("--lines", lines); return texts.map((text) => text.offsetHeight + 3); };
  const draw = (look: Look, across: number) => {
    const tile = (width + GAP) / across - GAP, own = tile / scale, picture = Math.min(220 * scale, Math.max(72 * scale, .28 * tile));
    box.dataset.look = look;
    set("--across", across);
    set("--picture", px(picture));
    set("--title", px(Math.max(Math.min(17, Math.max(14, own * (look === "beside" ? .045 : .07))), Math.min(26, own * .036))));
    const need = look === "above" ? Math.max(...words(3)) + FLAT * tile : Math.max(...words(2));
    return { look, across, tile, picture, need, rows: Math.floor((room + GAP) / (need + GAP)) };
  };
  /** The widest tiles of a look that are all on the card, else those of which most are. */
  const best = (look: Look) => {
    let found: ReturnType<typeof draw> | undefined;
    for (let across = Math.max(1, Math.min(count, Math.floor((width + GAP) / (LEAST[look] * scale + GAP)))); across; across--) {
      const next = draw(look, across), shown = Math.min(count, next.rows * across);
      if (!found || shown >= Math.min(count, found.rows * found.across)) found = next;
    }
    return found!;
  };
  for (const tile of tiles) tile.style.removeProperty("--lines");
  let chosen = pictured.includes(true) ? best("above") : best("plain");
  if (chosen.look === "above" && chosen.rows * chosen.across < count && (chosen.rows < 2 || chosen.across < 3)) chosen = best("beside");
  if (!chosen.rows) chosen = best("plain");
  const { look, across, tile, picture, need } = chosen, line = Math.max(12, 13 * scale) * 1.35;
  const rows = Math.max(1, Math.min(chosen.rows, Math.ceil(count / across)));
  // A few tiles on a large card do not grow past what their words and picture fill.
  const row = Math.min((room + GAP) / rows - GAP, need + 5 * line + (look === "above" ? (WIDE - FLAT) * tile : look === "beside" ? .3 * tile : 0));
  draw(look, across);
  if (look === "beside") {
    // A higher row has a larger picture, as far as every title beside it stays whole.
    const larger = Math.min(.45 * tile, row * 4 / 3);
    if (larger > picture) { set("--picture", px(larger)); if (Math.max(...words(6)) > row) set("--picture", px(picture)); }
  }
  const above = pictured.map((has) => has && look === "above"), sizes = [6, 4, 3, 2].map((lines) => ({ lines, high: words(lines) }));
  const title = tiles.map((_, i) => sizes.find(({ lines, high }) => above[i] ? lines < 5 && high[i] <= row - FLAT * tile : high[i] <= row) ?? sizes[3]);
  const high = title.map((size, i) => size.high[i]);
  // Pictures above their words end at the same height in all tiles.
  const deep = Math.max(0, ...high.filter((_, i) => above[i]));
  let block = 0;
  tiles.forEach((el, i) => {
    const left = row - (above[i] ? deep + WIDE * tile : high[i]) - 3, summary = Math.max(0, Math.min(above[i] ? 3 : 6, Math.floor(left / line)));
    el.style.setProperty("--lines", `${title[i].lines}`);
    el.style.setProperty("--summary", `${summary}`);
    el.toggleAttribute("data-brief", !summary);
    if (above[i]) block = deep - 3 + (summary ? summary * line + 3 : 0);
  });
  set("--words", px(block));
  set("--row", px(Math.floor(row * 10) / 10));
  const rest = room - rows * (row + GAP) + GAP;
  if (rest > 1 && count > rows * across) box.style.marginBottom = px(rest);
  box.toggleAttribute("data-fit", false);
  if (box.scrollTop !== at) box.scrollTop = at;
}
