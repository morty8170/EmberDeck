// The list on a phone's or tablet's card (notes, checklists, news, prices, notifications): exactly as many whole entries
// as the card holds, in as many columns as it is wide, from the top; what does not fit is "+N" and opens the sheet with
// everything, the only place that scrolls.
//
// - listFit (pure) picks the columns: the most entries, then the calmest proportions. `FitSpec` says what an entry needs.
//   Rows share the card's height; past their greatest height (`max`, more of it on a tablet's large card) only those with a
//   longer text grow on. A larger card never shows fewer entries: where its larger letters or wider margins would cost one,
//   the list keeps those of a small card.
// - "+N" stands where it costs no entry: in the card's title line (the whole line opens the sheet); on a card without one
//   after its only row, beside the last entry or in the last place; with room for a single narrow entry the entry itself
//   opens the sheet, and so does the last of several that do nothing else (`least`).
// - Where entries need different heights (long and short headlines) their rows are as equal as those needs allow.
// - Letters (fitTexts) keep their size while entries are behind "+N"; once all are on the card they grow with its rows, and
//   go down to 13 px where a line would have no room. A text too long for its room ends after its last whole line, a word
//   too long for its line in "…" – never in the middle of a word on the next line. Tooltip, the button's name and the
//   sheets say all of it. The card's body therefore keeps its own size and takes no smaller level (remote/RemoteWidgets.tsx
//   DeviceLists).
// - A single entry has no surface of its own: the card is its surface and its button (fitList.css). It stands in the middle.
// - `status`: outages stay visible in a line under the entries; a mere note only where it costs no entry.
//
// What a widget gives:
// - `entries`, most important first: a key, a `label` (the button's whole name) and `content(cell)`, what stands in a cell
//   of that size: a sign or picture, then <span className="fit-text"> with a <strong>, a .fit-rest and a .fit-meta line,
//   each where it has something to say. Every text that may be shortened carries `data-text`: "" is whole before letters
//   grow, "1" or "2" wants only that many lines, "whole" (a number) is never shortened, its letters shrink. A <strong> with
//   `data-lines="2"` may take a second line to grow. Of the <span>s
//   in a .fit-meta the last ones go whole where they do not fit; the first (the time) stays. A .fit-meta with `data-gives`
//   goes where the main text is whole only without it.
// - `spec`: the least width and height at which such an entry reads well (measured with the longest real one).
// - `onPick` (the tap does something; when its promise says true, the sheet of all entries closes) or `detail` (it opens a
//   sheet).
// - A flex column as high as the body around the list, which takes the room that is left; and, when the direct look is the
//   widget at every size, `asked: true` in its normal size (controlStyle.ts).
import { useCallback, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode, type Ref, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { cardTextScale } from "../../featureHooks";
import { FitLabel } from "../../FitLabel";
import { t } from "../../i18n";
import { clearCutEntries } from "../../remote/fitLevel";
import { WidgetSheet } from "../sheet/WidgetSheet";
import type { CardSize } from "./controlStyle";
import { AddChip, contentBox, PlusChip, type AddEntry } from "./PlusChip";
import "./fitList.css";

/** What an entry needs, in CSS px at text size 1: the narrowest column of several, the least height at a width. It may
 * differ from entry to entry (`index`: in the order they are given, so not together with `later`): a long headline's row
 * is then higher than the others, only as far as it needs it. `tight`: lower still (its title and one line), only where
 * that shows a second entry or all of them; `max`: the greatest height; `cols`, `rows`: never more of them; `ideal`: the
 * proportions (width : height) it likes, or `worth`: how good it looks in a cell of a size, for a widget that knows (a
 * price's letters and course); `gap`: between entries without a surface of their own; `least`: lower than a finger's
 * 44 px, only where a tap does nothing (a task that is read here); `whole`: no second column whose entries would be higher
 * than the card; `alone`: the only entry there is room for keeps the whole card, "+N" stands in it (`top`: in its first
 * line, else it ends the last one, or the status line); `most`: never more entries; `look`: a name for how they stand
 * (data-look on the list, `look` in each cell). */
export interface FitSpec { width: number; height: (width: number, index: number) => number; tight?: (width: number, index: number) => number; max?: number;
  cols?: number; rows?: number; ideal?: number; worth?: (width: number, height: number) => number; gap?: number; least?: number;
  whole?: boolean; alone?: boolean; top?: boolean; most?: number; look?: string }
/** For a widget whose entries stand differently on small and large cards: what they need in a card with this room (as for
 * listFit). */
export type FitSpecOf = (box: CardSize, scale: number, title: boolean) => FitSpec;
/** Where an entry stands (CSS px at text size 1). `lowest`: the height of the list's lowest row; `column`: the width of its
 * columns (the last entry may widen over two); `alone`: the only entry of its card, without a surface and margins of its
 * own; `badge`: "+N" stands in it; `sheet`: a row of the sheet, as high as its text needs. */
export interface FitCell extends CardSize { lowest?: number; column?: number; alone?: boolean; badge?: boolean; sheet?: boolean; look?: string }
/** Where "+N" stands (above). */
export type MorePlace = "title" | "end" | "beside" | "cell" | "card";
export type { AddEntry } from "./PlusChip";
/** `height`: the rows' height, their mean where they differ (`heights`); `grow`: how much larger than normal the letters may be. */
export interface FitShape { cols: number; rows: number; width: number; height: number; heights?: number[]; shown: number; hidden: number; more?: MorePlace; grow: number;
  /** The plus for a new entry stands there as well (on a card without a title line; else it is in the sheet only). */
  plus?: boolean;
  /** The text size it counts with where that is not the card's own. */
  scale?: number }

/** Between the entries (CSS px), the narrowest entry that leaves "+N" room beside it, "+N" with its gap, a status line; the
 * plus with its gap (its button reaches into the card's margin), the place both need, the card whose first line has room
 * for it. */
const SPACE = 6, BESIDE = 165, CHIP = 54, STATUS = 18, PLUS = 40, BOTH = 94, CORNER = 115;
/** On a card hardly higher than a finger (its room, px) the status line is only as high as its letters, and the entries' do not
 * grow with the text size: so two lines of an entry (a name and its price) have room above it. */
const FLAT = 50, THIN = 15;
/** The largest letters of a small card (design/cardText.css); what the wider margins of a card with a title line take from
 * each of its columns. */
const SMALL = 1.08, MARGIN = 6;

/** Rows that need different heights, together `room` px high: as equal as their needs allow. */
function share(needs: number[], room: number): number[] | undefined {
  if (new Set(needs).size < 2) return undefined;
  let level = 0;
  for (let i = 0; i < needs.length; i++) {
    const high = needs.filter((need) => need > (level || room / needs.length));
    if (high.length < needs.length) level = (room - high.reduce((sum, need) => sum + need, 0)) / (needs.length - high.length);
  }
  return needs.map((need) => Math.max(need, level));
}

/** The entries a box of `box` px shows (none before it is measured). `scale`: the text size; `title`: the card shows its
 * title line, which has room for "+N" and the plus; `add`: there is a plus for a new entry. */
export function listFit(box: CardSize, count: number, spec: FitSpec, scale = 1, title = false, add = false): FitShape {
  const own = lowFit(box, count, spec, scale, title, add);
  if (!own.hidden) return own;
  // The letters and columns this list has on a small card, where more entries fit with them.
  const small = Math.max(Math.min(scale, SMALL), scale * .92), more = lowFit(box, count, { ...spec, width: spec.width - (title ? MARGIN : 0) }, small, title, add);
  return more.shown > own.shown ? { ...more, scale: small } : own;
}
/** With the entries' normal heights, or with their lower ones (`tight`). */
function lowFit(box: CardSize, count: number, spec: FitSpec, scale: number, title: boolean, add: boolean): FitShape {
  const fit = (needs: FitSpec) => shapeFor(box, count, needs, scale, title, add && !title), calm = fit(spec);
  if (!spec.tight || !calm.hidden) return calm;
  // Lower entries: all of them, or a second one under the first (never more than a wider card shows side by side).
  const low = { ...spec, height: spec.tight }, all = fit(low), second = calm.shown < 2 ? fit({ ...low, cols: 1, rows: calm.rows + 1 }) : calm;
  return !all.hidden ? all : second.shown > 1 ? second : calm;
}
/** `add`: the plus has to stand in the list. */
function shapeFor(box: CardSize, count: number, spec: FitSpec, scale: number, title: boolean, add: boolean): FitShape {
  let best: FitShape = { cols: 1, rows: 0, width: 0, height: 0, shown: 0, hidden: 0, grow: 1 }, least = Infinity;
  if (!(box.width > 0) || !(box.height > 0)) return best;
  // `most`: how far a few entries may grow, on a large card (a tablet's) further than on a phone's.
  const gap = spec.gap ?? SPACE, most = Math.min(1.6, Math.max(1.25, Math.min(box.width, box.height) / (320 * scale))), few = Math.min(count, spec.most ?? Infinity);
  for (let cols = 1; cols <= Math.min(few, spec.cols ?? Infinity); cols++) {
    const column = (room: number) => (room + SPACE) / cols - SPACE, narrow = (w: number) => cols > 1 && w < spec.width * scale;
    let width = column(box.width), more: MorePlace | undefined, plus = false, spare = false;
    if (narrow(width)) break;
    // The place "+N" takes is one more than the entries `most` allows.
    const seats = few > 1 && few < count && !title && !spec.least && width < BESIDE * scale ? few + 1 : few;
    /** What a row needs: as much as the entry in it that needs most. */
    const need = (row: number) => Math.max(spec.least ?? 44, ...Array.from({ length: Math.min(cols, few - row * cols) }, (_, i) => spec.height(width / scale, row * cols + i) * scale));
    const needs = [need(0)];
    if (cols > 1 && spec.whole && needs[0] > box.height) break;
    let filled = needs[0] + gap;
    for (; needs.length < Math.min(spec.rows ?? Infinity, seats / cols); filled += needs.at(-1)! + gap) {
      const next = need(needs.length);
      if (filled + next > box.height + .01) break;
      needs.push(next);
    }
    const lines = needs.length, places = cols * lines, over = count > Math.min(few, places);
    let used = Math.min(few, places);
    if (over) {
      more = title ? "title" : cols > 1 && lines === 1 ? "end" : width >= BESIDE * scale && !(spec.alone && places === 1) ? "beside" : places > 1 && !spec.least ? "cell" : "card";
      if (more === "cell") used = Math.min(seats, places);
      // The plus beside "+N", where both have room.
      plus = add && (more === "end" ? !narrow(column(box.width - CHIP - PLUS)) : more === "beside" ? width >= BESIDE * scale + PLUS : more === "cell" ? width >= BOTH * scale : !!spec.top && width >= CORNER * scale);
    } else if (add && count) {
      // Every entry is on the card. The plus stands after the only row, beside the last entry (which widens over an empty
      // place) or in a place or row of its own; else in the last place, with "+1".
      plus = true;
      const free = places - used;
      if (free) more = cols === 2 ? "beside" : "cell";
      else if (cols > 1 && lines === 1 && !narrow(column(box.width - PLUS))) more = "end";
      else if (width >= BESIDE * scale) more = "beside";
      else if (filled + 44 <= box.height + .01) { more = "cell"; needs.push(44); }
      else more = places > 1 && !spec.least ? "cell" : "card";
      spare = more === "cell" && (free > 0 || needs.length > lines);
    }
    if (more === "end") width = column(box.width - (over ? CHIP : 0) - (plus ? PLUS : 0));
    if (more && (narrow(width) || (cols > 1 && spec.whole && need(0) > box.height))) continue;
    const shown = more === "cell" && !spare ? used - 1 : used, cells = used + +spare, rows = Math.ceil(cells / cols);
    const height = Math.min(cells > 1 ? (spec.max ?? Infinity) * scale * (most / 1.25) : Infinity, (box.height + gap) / rows - gap);
    const heights = share(needs, rows * height);
    // Against a shape: proportions far from the ideal ones, empty places at the end (in two columns the last entry widens
    // over it) and height left unused.
    const off = Math.log(width / height / (spec.ideal ?? 3)), fill = (rows * (height + gap)) / (box.height + gap);
    const looks = spec.worth ? -spec.worth(width / scale, height / scale) : off * off;
    const cost = -100 * shown - (plus ? 50 : 0) + looks + (cols * rows - cells) / (cols > 2 ? cols : 4) - 3 * Math.log(fill);
    const grow = count > shown ? 1 : count === 1 ? 1.6 : Math.min(most, Math.max(1, Math.min(...needs.map((low, i) => (heights?.[i] ?? height) / low))));
    if (cost < least) { least = cost; best = { cols, rows, width, height, ...(heights && { heights }), shown, hidden: count - shown, more, grow, ...(add && { plus }) }; }
  }
  return best;
}

interface FitBox extends CardSize { scale: number; font: string; head: HTMLElement | null }
/** The content box of `ref`, its text size and font and the card's title line where it shows. */
export function useFitBox(ref: RefObject<HTMLElement | null>): FitBox {
  const [box, setBox] = useState<FitBox>({ width: 0, height: 0, scale: 1, font: "sans-serif", head: null });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const head = el.closest(".grid-stack-item-content")?.querySelector<HTMLElement>(":scope > .widget-title-bar");
    const next: FitBox = { ...contentBox(el), scale: cardTextScale(el), font: getComputedStyle(el).fontFamily, head: head?.offsetHeight ? head : null };
    setBox((old) => ((Object.keys(next) as (keyof FitBox)[]).every((key) => old[key] === next[key]) ? old : next));
  }, [ref]);
  // After every render, too: the text size may change without the box changing its size.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref, measure]);
  return box;
}

/** A text's room: how many whole lines it has and needs, and how much wider than its line the longest word in them is (1:
 * every word fits, to a fraction of a pixel: "…" comes at once). */
function roomOf(el: HTMLElement) {
  const style = getComputedStyle(el), line = parseFloat(style.lineHeight) || el.clientHeight || 1, lines = Math.floor((el.clientHeight + 1) / line);
  let wide = 1;
  // (Texts with parts of their own: a note's lines end in "…" by themselves.)
  if (!el.childElementCount || el.scrollWidth > el.clientWidth + 1) {
    const box = el.getBoundingClientRect(), range = document.createRange(), zoom = box.width / (el.offsetWidth || 1) || 1;
    const room = box.width - (parseFloat(style.paddingRight) || 0) * zoom;
    range.selectNodeContents(el);
    // (A word in a line that has no room is not seen.)
    for (const r of range.getClientRects()) if (r.top < box.top + (Math.max(1, lines) * line - 2) * zoom && r.right - box.left > room + .05) wide = Math.max(wide, (r.right - box.left) / (room || 1));
  }
  return { el, kind: el.dataset.text, font: parseFloat(style.fontSize), line, wide, lines, need: Math.round(el.scrollHeight / line) };
}
/** Whether a last line needs more than its width (to a fraction of a pixel: "…" comes at once). */
function tooWide(el: HTMLElement) {
  const room = el.getBoundingClientRect().width;
  el.style.width = "max-content";
  const need = el.getBoundingClientRect().width;
  el.style.width = "";
  return need > room + .05;
}
/** Letters as large as the room allows (at most `most` times), the same in all entries: the largest step at which every
 * `data-text` has the lines it asks for (above) and every word and last line its width; below the normal size when that
 * saves a line (13 px) or a word (at least 12 px, no smaller than it takes), and for the only entry where no size holds its
 * longest word. On the smallest cards (`small`: no title line, one entry or "+N" in the last one) also where they show a
 * good third more of the main texts. Then each text ends after its last whole line; one after the main text goes when not
 * even one line has room. Entries without a surface (`gap` 0) stay further from each other than the lines of one. */
function fitTexts(root: HTMLElement, most: number, small: boolean) {
  // What the page hid while the card changed its size counts again.
  clearCutEntries(root);
  const texts = [...root.querySelectorAll<HTMLElement>("[data-text]")];
  const metas = [...root.querySelectorAll<HTMLElement>(".fit-meta")].map((el) => ({ el, parts: [...el.querySelectorAll<HTMLElement>(":scope > span")].filter((part) => part.textContent) }));
  // "+N" in a cell ends its last line and goes with it.
  const badges = [...root.querySelectorAll<HTMLElement>(".fit-cell > .fit-badge")];
  const draw = (grow: number, least = "") => {
    root.style.setProperty("--grow", String(grow));
    root.style.setProperty("--least", least);
    for (const { el, parts } of metas) { el.removeAttribute("title"); for (const part of [el, ...parts]) part.style.display = ""; }
    for (const el of badges) el.style.display = "";
    for (const el of texts) { el.style.cssText = "-webkit-line-clamp:none"; el.removeAttribute("title"); }
    return texts.map(roomOf);
  };
  type Drawn = ReturnType<typeof draw>;
  const words = (drawn: Drawn) => drawn.every(({ kind, wide }) => kind === "whole" || wide <= 1);
  /** How many texts have at least one whole line. */
  const seen = (drawn: Drawn) => drawn.filter(({ kind, lines: has }) => kind === "whole" || has > 0).length;
  /** How much of the main texts shows: 1 is all of them. */
  const part = (drawn: Drawn) => {
    const mains = drawn.filter(({ el }) => el.tagName === "STRONG");
    return mains.reduce((sum, { lines: has, need }) => sum + Math.min(1, has / (need || 1)), 0) / (mains.length || 1);
  };
  const set = (name: string) => parseFloat(root.style.getPropertyValue(name)), bare = set("--gap") === 0, cols = set("--cols");
  const shows = ({ lines: has, need }: Drawn[number]) => Math.min(has, need);
  /** Whether two entries without a surface, one above the other, would read as one: the longer they are, the more is between them. */
  const close = (upper: Drawn[number], lower?: Drawn[number]) => bare && !!lower
    && 2 * set("--row") - (shows(upper) + shows(lower)) * upper.line < Math.min(shows(upper), shows(lower)) * upper.font * .25;
  let found: Drawn | undefined;
  // To grow, a main text takes no more lines than at the normal size (a single entry's two at most, or as many as it says).
  const single = !!root.querySelector("[data-single]"), normal = most > 1 ? draw(1) : [], calm = single ? 2 : 1;
  for (const step of [most, 1.4, 1.25, 1.12]) {
    if (found || step > most || step <= 1) continue;
    const larger = draw(step);
    if (larger.every(({ el, kind, lines: has, need, wide }, i) => wide <= 1 && has >= Math.min(Number(kind) || Infinity, need)
      && (el.tagName !== "STRONG" || need <= Math.max(calm, Number(el.dataset.lines) || 1, normal[i].need))) && !metas.some(({ el }) => tooWide(el))
      && !larger.some((text, i) => close(text, larger[i + cols]))) found = larger;
  }
  found ??= draw(1);
  /** The main text comes first: on a flat card the last line gives way to it, one that says so (data-gives) also where the
   * text is whole only without it. */
  const giveWay = (drawn: Drawn) => {
    for (const text of drawn) {
      const meta = text.el.tagName === "STRONG" && text.lines < text.need ? text.el.parentElement?.querySelector<HTMLElement>(".fit-meta") : null;
      if (!meta || (text.lines > 0 && meta.dataset.gives === undefined)) continue;
      const badge = meta.matches(".fit-cell > .fit-text > .fit-meta") ? badges.find((el) => el.parentElement!.contains(meta)) : undefined;
      const show = (display: string) => { for (const el of [meta, badge]) if (el) el.style.display = display; };
      show("none");
      const lines = roomOf(text.el).lines;
      if (lines < text.need && text.lines > 2) show(""); else text.lines = lines;
    }
    return drawn;
  };
  const whole = words(found), shown = seen(found);
  let step = 1;
  if (small && whole && part(found) < 1) {
    const smaller = (next: number) => draw(next, next < .9 ? "12px" : "");
    // First with the last line; where the text is still cut once that gave way, without it.
    for (const settle of [(drawn: Drawn) => drawn, giveWay]) {
      found = settle(smaller(step));
      for (const next of [.93, .8]) {
        if (next >= step || part(found) === 1) continue;
        const less = settle(smaller(next));
        if (words(less) && part(less) > part(found) * 1.3) { found = less; step = next; }
      }
    }
    found = smaller(step);
  }
  if (step === 1 && (!whole || shown < found.length)) {
    const holds = (drawn: Drawn) => whole || (words(drawn) && seen(drawn) === drawn.length);
    // As large as the longest word leaves them.
    const word = Math.floor(100 / Math.max(...found.map(({ kind, wide }) => (kind === "whole" ? 1 : wide)))) / 100;
    let less = draw(.93);
    for (const next of [word, .8]) if (!holds(less) && next >= .8 && next < .93) less = draw(next, "12px");
    found = (words(less) ? !whole || seen(less) > shown : single && !whole) ? less : draw(1);
  }
  giveWay(found);
  found.forEach((upper, i, { [i + cols]: lower }) => {
    if (!close(upper, lower)) return;
    // One of them ends a line earlier, if it can the one that is cut anyway.
    const less = upper.lines < upper.need && lower.lines >= lower.need ? upper : lower;
    less.lines = Math.max(1, shows(less) - 1);
  });
  for (const { el, kind, lines: has, need, wide, font } of found) {
    if (kind === "whole") el.style.cssText = wide > 1 ? `font-size:max(12px,${Math.floor((font / wide) * 10) / 10}px)` : "";
    else if (!has && el.tagName !== "STRONG") el.style.display = "none";
    else { el.style.webkitLineClamp = String(has || 1); if (has < need || wide > 1) el.title = el.textContent ?? ""; }
  }
  for (const { el, parts } of metas) {
    const said = parts.map((part) => part.textContent).join(" · ");
    for (; tooWide(el); parts.pop()!.style.display = "none") { el.title = said; if (parts.length < 2) break; }
  }
}

export interface FitEntry {
  key: string;
  /** The button's whole name. */
  label: string;
  className?: string;
  content: (cell: FitCell) => ReactNode;
  /** Comes after all the others when not every entry fits. */
  later?: boolean;
  props?: ButtonHTMLAttributes<HTMLButtonElement>;
}
/** What an entry's details sheet shows. */
export interface DirectDetail { title: string; subtitle?: string; icon?: ReactNode; body: ReactNode }
/** What makes a widget's values old or incomplete (a failed refresh, an unreachable provider or feed, a rate limit, a
 * closed exchange): `lines` in words, `warn` when it is an outage (not only a note; the sheet of one entry says only
 * outages). Nothing to say: no lines. `short`: shorter wordings of all of them for a card where they do not fit, the
 * longest first ("1 Feed fehlt"). */
export interface DirectStatus { lines: string[]; warn: boolean; short?: string[] }

/** The whole status in a sheet: one line each. */
export function StatusFull({ status }: { status?: DirectStatus }) {
  if (!status?.lines.length) return null;
  return <ul className="direct-status-full" data-warn={status.warn || undefined}>{status.lines.map((line) => <li key={line}>{line}</li>)}</ul>;
}

/** What the only entry of a card opens in place of itself: the sheet with every entry (`hidden`: how many more there are) or
 * the form for a new one. */
interface CellOpens { hidden: number; says: string; pop?: boolean }
function Cell({ entry, cell, onTap, opens, ref }: { entry: FitEntry; cell: FitCell; onTap: (el: HTMLElement) => void; opens?: CellOpens; ref?: Ref<HTMLButtonElement> }) {
  // (The badge has the room its digits need, the plus that of two.)
  return <button ref={ref} type="button" {...(opens ? { style: { "--badge": `${(.95 + .6 * (opens.hidden ? String(opens.hidden).length : 1.8)).toFixed(2)}em` } as CSSProperties } : entry.props)} className={`fit-cell ${entry.className ?? ""}`}
    aria-label={opens ? `${entry.label}. ${opens.says}` : entry.label} onClick={(event) => onTap(event.currentTarget)}>
    {entry.content(cell)}{cell.badge && <span className="fit-badge" aria-hidden="true" data-pop={opens?.pop ? "" : undefined} data-plus={opens?.hidden ? undefined : ""}>{opens?.hidden ? `+${opens.hidden}` : <Plus />}</span>}
  </button>;
}

/** Every entry one below the other, whole: the sheet's list. */
export function FitRows({ kind, title, entries, onTap }: { kind: string; title: string; entries: FitEntry[]; onTap: (key: string) => (el: HTMLElement) => void }) {
  return <ul className={`fit-sheet fit-${kind}`} aria-label={title}>{entries.map((entry) => <li key={entry.key}>
    <Cell entry={entry} cell={{ width: 320, height: 64, sheet: true }} onTap={onTap(entry.key)} /></li>)}</ul>;
}

/**
 * `kind` names the list for its stylesheet (.fit-<kind>). A tap on an entry runs `onPick` or opens `detail(key)` in a
 * sheet. The sheet of all entries: `tools` above them, `sheet` in their place, `count` its line of numbers. `always`: it
 * opens from the title line even when every entry is on the card. `empty`: in place of the entries when there are none.
 * `note`: a word before "+N" in the title line (a filter that is on). `mark`: what stands there in place of "+N", always
 * (a checklist's "1/4", which `count` says in words). `atLeast`: the smallest text size the entries are written in, for a
 * widget that counts their letters.
 * `add`: a plus for a new entry, in the title line, else in the list (listFit), and in the head of the sheets. `onAll`: the
 * widget opens its own sheet with everything. `quick`: on a card with room for one entry only, whose tap opens the sheet
 * (or, with nothing behind it, adds), a tap on the entry's own sign still picks it (a task's tick). `pop`: the number of
 * the title line or "+N" jumps once: an entry came that the card may not show.
 */
export function FitList({ kind, entries, spec, title, icon, onPick, detail, status, tools, sheet, count, always, empty, note, mark, atLeast = 0, add, onAll, quick, pop }: {
  kind: string; entries: FitEntry[]; spec: FitSpec | FitSpecOf; title: string; icon?: ReactNode; onPick?: (key: string) => void | Promise<boolean>; detail?: (key: string) => DirectDetail | null;
  status?: DirectStatus; tools?: ReactNode; sheet?: ReactNode; count?: string; always?: boolean; empty?: ReactNode; note?: string; mark?: string; atLeast?: number;
  add?: AddEntry; onAll?: (opener: HTMLElement) => void; quick?: boolean; pop?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null), more = useRef<HTMLButtonElement>(null), picked = useRef<HTMLElement | null>(null);
  const box = useFitBox(root), text = Math.max(box.scale, atLeast);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const said = status?.lines.join(" · ") ?? "";
  const fit = (line: number, own = text) => {
    const room = { width: box.width, height: box.height - line }, needs = typeof spec === "function" ? spec(room, own, !!box.head) : spec;
    return { scale: own, ...listFit(room, entries.length, needs, own, !!box.head, !!add), gap: needs.gap, look: needs.look, top: needs.top };
  };
  const flat = !box.head && box.height < FLAT;
  let shape = fit(0), noted = false;
  if (said) {
    const lower = flat ? fit(THIN, Math.min(text, Math.max(1, atLeast))) : fit(STATUS * box.scale);
    if (status!.warn || lower.shown === shape.shown) { shape = lower; noted = true; }
  }
  const { cols, shown, hidden, more: place, grow, look, plus = false } = shape;
  const showAll = (el: HTMLElement) => { if (onAll) onAll(el); else setAll(true); };
  const pick = (key: string) => (el: HTMLElement) => {
    picked.current = el;
    if (onPick) void Promise.resolve(onPick(key)).then((done) => { if (done) setAll(false); }); else setOpen(key);
  };
  const ordered = hidden > 0 ? [...entries].sort((a, b) => +!!a.later - +!!b.later) : entries;
  // Three entries in two columns: the last one widens over the empty place after it.
  const span = cols === 2 && shown % 2 && (!place || (place === "beside" && !hidden)) ? 2 : 1;
  const alone = shown === 1 && place !== "cell", ends = noted && alone && place === "card" && !shape.top;
  // After every render: new entries, another size, another text size.
  useLayoutEffect(() => { if (root.current) fitTexts(root.current, grow, place === "card" || (alone && !box.head)); });
  const heights = shape.heights ?? [shape.height], scale = shape.scale ?? text, only = place === "card", beside = place === "beside" ? (hidden ? CHIP : 0) + (plus ? PLUS : 0) : 0;
  const cell = (i: number): FitCell => ({ height: (heights[Math.floor(i / cols)] ?? shape.height) / scale, lowest: Math.min(...heights) / scale, column: shape.width / scale, alone, look, badge: only && (hidden > 0 || !!quick) && i === shown - 1 && !ends,
    width: (i === shown - 1 ? span * (shape.width + SPACE) - SPACE - beside : shape.width) / scale });
  const chips = <>{hidden > 0 && <PlusChip ref={more} count={hidden} pop={pop} onOpen={() => showAll(more.current!)} />}{plus && <AddChip {...add!} />}</>;
  /** The last entry of a card without a place for "+N" or the plus, which opens the sheet or adds in its stead. */
  const stands = (entry: FitEntry, i: number) => {
    const opens = !only || i < shown - 1 ? undefined : hidden ? { hidden, says: t("{n} weitere anzeigen", { n: hidden }), pop } : quick && add ? { hidden, says: add.label } : undefined;
    if (!opens) return <><Cell entry={entry} cell={cell(i)} onTap={pick(entry.key)} />{only && plus && <AddChip {...add!} corner />}</>;
    return <><Cell ref={more} entry={entry} cell={cell(i)} opens={opens} onTap={hidden ? showAll : add!.onAdd} />
      {quick && <button type="button" className="fit-quick" {...entry.props} aria-label={entry.label} onClick={(event) => pick(entry.key)(event.currentTarget)} />}
      {plus && !quick && <AddChip {...add!} corner />}</>;
  };
  const shownDetail = open === null ? null : detail?.(open);
  return <>
    <div ref={root} className={`fit-box fit-${kind}`} data-look={look} style={{ "--cols": cols, "--row": `${shape.height}px`, "--gap": `${shape.gap ?? SPACE}px` } as CSSProperties}>
      {!entries.length && (add && !box.head && box.height > 0 ? <div className="fit-none">{empty}<AddChip {...add} /></div> : empty)}
      {shown > 0 && <ul className="fit-list" aria-label={title} data-single={alone || undefined} data-more={place}
        style={{ "--card-text": scale === box.scale ? undefined : scale, gridTemplateRows: shape.heights && heights.map((height) => `${height.toFixed(2)}px`).join(" ") } as CSSProperties}>
        {ordered.slice(0, shown).map((entry, i) => <li key={entry.key} style={i === shown - 1 && span > 1 ? { gridColumn: `span ${span}` } : undefined}>
          {stands(entry, i)}
          {place === "beside" && i === shown - 1 && chips}
        </li>)}
        {(place === "cell" || place === "end") && <li>{chips}</li>}
      </ul>}
      {noted && box.height > 0 && <p className="fit-status" data-warn={status!.warn || undefined} title={said} style={flat ? { height: THIN } : undefined}>{status!.warn && <TriangleAlert aria-hidden="true" />}
        {status!.short ? <FitLabel options={[said, ...status!.short]} /> : <span>{said}</span>}{ends && <span className="fit-badge" aria-hidden="true">+{hidden}</span>}</p>}
    </div>
    {box.head && createPortal(<>
      {place === "title" || always ? <button ref={more} type="button" className="fit-all"
        aria-label={[hidden ? t("{n} weitere anzeigen", { n: hidden }) : `${title}: ${t("Alle zeigen")}`, mark && count].filter(Boolean).join(". ")} onClick={(event) => showAll(event.currentTarget)}>
        {note && <span>{note}</span>}{(mark || hidden > 0) && <b data-pop={pop || undefined}>{mark ?? `+${hidden}`}</b>}<ChevronRight aria-hidden="true" /></button>
        : mark && <span className="fit-all"><span className="sr-only">{count}</span><i aria-hidden="true" data-pop={pop || undefined}>{mark}</i></span>}
      {add && <AddChip {...add} />}</>, box.head)}
    {all && <WidgetSheet title={title} subtitle={count ?? t("{n} Einträge", { n: entries.length })} icon={icon} headerExtra={add && <AddChip {...add} />} returnFocus={more} onClose={() => setAll(false)}>
      {tools}<StatusFull status={status} />
      {sheet ?? (entries.length ? <FitRows kind={kind} title={title} entries={entries} onTap={pick} /> : empty)}
    </WidgetSheet>}
    {shownDetail && <WidgetSheet title={shownDetail.title} subtitle={shownDetail.subtitle} icon={shownDetail.icon ?? icon} headerExtra={add && <AddChip {...add} />} returnFocus={picked} onClose={() => setOpen(null)}>
      {shownDetail.body}
      <StatusFull status={status?.warn ? status : undefined} />
    </WidgetSheet>}
  </>;
}
