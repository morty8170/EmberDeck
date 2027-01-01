// The room a card on the PC has for its content, for the cards that place their parts by it (customPanel.ts, mediaPlan.ts).
import { useCallback, useLayoutEffect, useState, type RefObject } from "react";
import { useProfile } from "../DeckContext";
import { cardTextScale, useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { hostRole } from "../transport";

/** Size of the element at the normal text size: a card with larger letters is arranged like a smaller one, its px sizes
 * are multiplied with --card-text in the stylesheet. `scale`: how much larger they are; `finger`: 44 px; `target`: the least side of a
 * button, as large on a PC with a touch screen, else 32 px. No size until it is measured (before the first paint). */
export function usePanelRoom(ref: RefObject<HTMLElement | null>) {
  const { width, height } = useElementSize(ref), { fontScale } = useProfile().settings, [scale, setScale] = useState(1);
  // The text size stops growing on small cards (design/cardText.css): read again with either.
  useLayoutEffect(() => { if (ref.current) setScale(cardTextScale(ref.current)); }, [ref, width, height, fontScale]);
  return { scale, width: width / scale, height: height / scale, finger: 44 / scale, target: (window.matchMedia?.("(any-pointer: coarse)").matches ? 44 : 32) / scale };
}
/** A sign that ends the title line of the card around `card` (a portal into `bar`): whether it fits beside the whole title,
 *  read again when what it says (`text`) changes. The same whether it shows or not: without room it is only measured
 *  (styles/new-widgets.css, `:not([data-fits])`). */
export function useTitleRoom(card: RefObject<HTMLElement | null>, sign: RefObject<HTMLElement | null>, text: string | number) {
  const [bar, setBar] = useState<HTMLElement | null>(null), [fits, setFits] = useState(false);
  useLayoutEffect(() => setBar(card.current?.closest(".widget")?.querySelector<HTMLElement>(":scope > .widget-title-bar") ?? null), [card]);
  useLayoutEffect(() => {
    const heading = bar?.querySelector<HTMLElement>(".widget-heading"), title = heading?.querySelector<HTMLElement>(".widget-heading-text");
    if (!bar || !heading || !title) return;
    const measure = () => {
      const { paddingLeft, paddingRight, columnGap } = getComputedStyle(bar);
      const room = [paddingLeft, paddingRight, columnGap].reduce((left, side) => left - (parseFloat(side) || 0), bar.clientWidth);
      setFits(room - (title.offsetLeft - heading.offsetLeft) - title.scrollWidth >= (sign.current?.offsetWidth ?? Infinity));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const part of [bar, title]) observer.observe(part);
    return () => observer.disconnect();
  }, [bar, sign, text]);
  return { bar, fits };
}
const longer = (box: HTMLElement) => box.scrollHeight > box.clientHeight + 1;
/** The visible part of a scrolling box on the screen, as if it stood at its beginning (`by`: how far it is scrolled). */
function view(box: HTMLElement) {
  const { top, height } = box.getBoundingClientRect(), scale = height / box.offsetHeight || 1;
  return { top, end: top + (box.clientTop + box.clientHeight) * scale, by: box.scrollTop * scale, scale };
}
/** A text longer than its card runs in columns where all of it fits then, each at least `least` px wide: their number
 * for the stylesheet (design/panelCards.css), read before the first paint. One that scrolls stays in one column – nobody
 * reads down one and up again – and ends between two lines, never in the middle of one. */
export function fitColumns(box: HTMLElement | null, least: number) {
  if (!box) return;
  const run = (across: number) => box.style.setProperty("--across", `${across}`), most = Math.floor(box.clientWidth / least);
  box.style.marginBottom = "";
  let across = 1;
  do run(across); while (longer(box) && ++across <= most);
  if (!longer(box)) return;
  run(1);
  box.style.marginBottom = px(cutBelow(box));
}
/** A list longer than its card ends below a whole entry. With `least` it stands in the columns, each at least so many px
 * wide, that show most of its entries (--across, for a grid of the stylesheet). `select`: the entries, where they are not
 * the box's children. */
export function fitEntries(box: HTMLElement, least = Infinity, select?: string) {
  const at = box.scrollTop, run = (across: number) => box.style.setProperty("--across", `${across}`), entries = [...(select ? box.querySelectorAll(select) : box.children)];
  const whole = () => { const { end, by } = view(box); return entries.map((entry) => entry.getBoundingClientRect().bottom + by).filter((bottom) => bottom <= end + 1); };
  box.style.marginBottom = "";
  run(1);
  let best = 1, shown = whole();
  for (let across = 2; shown.length < entries.length && across <= Math.floor(box.clientWidth / least); across++) {
    run(across);
    const next = whole();
    if (next.length > shown.length) { best = across; shown = next; }
  }
  run(best);
  const { end, scale } = view(box);
  if (longer(box)) box.style.marginBottom = px(shown.length ? (end - Math.min(end, Math.max(...shown))) / scale : cutBelow(box));
  // One that was scrolled stays where it was: higher, or in more columns, it had less to scroll.
  if (box.scrollTop !== at) box.scrollTop = at;
}
/** The ref for a scrolling list on the PC, `<div ref={useFitEntries()} className="…">`: it ends below a whole entry
 * (fitEntries), whatever changes its size or its content. The list takes the room its card leaves it (flex: 1 with
 * min-height: 0, no height of its own). A phone or tablet has lists of its own. */
export function useFitEntries<T extends HTMLElement = HTMLDivElement>(least?: number, select?: string) {
  return usePanelFit(useCallback((box: T) => fitEntries(box, least, select), [least, select]));
}
/** The same for a box whose entries `place` arranges, a function that stays the same from render to render (infoPanel.ts). */
export function usePanelFit<T extends HTMLElement = HTMLDivElement>(place: (box: T) => void) {
  return useCallback((box: T | null) => {
    if (!box || hostRole() !== "panel") return;
    const fit = () => place(box);
    fit();
    if (typeof ResizeObserver !== "function") return;
    // The entries as well: they grow with the text size while the list keeps its own.
    const size = new ResizeObserver(fit), watch = () => { size.observe(box); for (const entry of box.children) size.observe(entry); };
    const content = new MutationObserver(() => { fit(); watch(); });
    watch();
    content.observe(box, { childList: true, subtree: true, characterData: true });
    return () => { size.disconnect(); content.disconnect(); };
  }, [place]);
}
/** Height at the lower edge of a scrolling box that would show only the upper part of a line or of its symbol. */
function cutBelow(box: HTMLElement): number {
  const { top, end, by, scale } = view(box);
  const parts = [...box.querySelectorAll("svg, img, .note-box, .check-box")].map((el) => { const { top, bottom } = el.getBoundingClientRect(); return { top, bottom, from: top }; });
  const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), range = document.createRange();
  // The letters begin below the upper edge of their line and end above its lower one.
  while (texts.nextNode()) { range.selectNodeContents(texts.currentNode); for (const { top, bottom, height } of range.getClientRects()) parts.push({ top, bottom: bottom - .05 * height, from: top + .25 * height }); }
  let low = end;
  for (let cut; (cut = parts.find((part) => part.from + by < low - 1 && part.bottom + by > low + 1));) low = cut.top + by;
  return low > top + 12 * scale ? (end - low) / scale : 0;
}
/** A row of tabs shows only whole names: those that do not fit are hidden and counted on its last button (.tabs-more,
 * PanelTabs.tsx), the open one stays; alone in the row it may be shortened. */
export function fitTabs(row: HTMLElement | null) {
  if (!row) return;
  const tabs = [...row.querySelectorAll<HTMLElement>("[role=tab]")], add = row.querySelector<HTMLElement>(".notes-add"), more = row.querySelector<HTMLElement>(".tabs-more"), whole = () => row.scrollWidth <= row.clientWidth + 1;
  // What was hidden before comes back first: the last name left has no button for the others behind it any more.
  row.removeAttribute("data-alone");
  for (const tab of tabs) tab.hidden = false;
  if (add) add.hidden = false;
  if (!more) return;
  more.hidden = true;
  if (whole()) return;
  if (add) add.hidden = true;
  more.hidden = false;
  const others = tabs.filter((tab) => tab.getAttribute("aria-selected") !== "true").reverse();
  let hidden = 0;
  while (hidden < others.length && !whole()) others[hidden++].hidden = true;
  more.dataset.more = `${hidden}`;
  row.toggleAttribute("data-alone", hidden === others.length);
  // With one other list the button is that list.
  const swaps = hidden === 1 && !add;
  more.toggleAttribute("data-swaps", swaps);
  more.setAttribute("aria-label", swaps ? others[0].textContent! : t("Alle zeigen"));
}
/** A size for the stylesheet, in tenths of a pixel. */
export const px = (value: number) => `${Math.round(value * 10) / 10}px`;
