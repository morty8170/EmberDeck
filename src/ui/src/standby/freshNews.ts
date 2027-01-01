// What is new on a Standby place. A banner would lie on the clock, so the line at the lower edge shows a new message first and
// highlighted, for as long as a banner stands elsewhere (settings.popupSeconds), and is calm again afterwards. The line may stand
// over a page of widgets: then it keeps clear of every clock on it (roomFor).
import { useEffect, useEffectEvent, useLayoutEffect, useState } from "react";
import { hostNow } from "../hostClock";

/** A message of a list. `at`: when it came, on the PC's clock. `order`: a number that only grows; what is not above the highest seen
 * so far is none that came (an older one that the list shows again). */
export interface Came { key: string; at?: number; order?: number }
interface Seen { known: ReadonlySet<string>; top: number; until: ReadonlyMap<string, number> }

/** `seen` after looking at the list once more; the same object while nothing in it is new. What is there at the first look is known
 * already, but for what came within the last `ms`: the banner of the view before had not stood its time yet. */
export function look(seen: Seen | null, all: readonly Came[], now: number, ms: number): Seen {
  const unseen = all.filter(({ key }) => !seen?.known.has(key));
  if (seen && !unseen.length) return seen;
  const until = new Map(seen?.until);
  for (const { key, at, order } of unseen) {
    const since = seen ? now : at ?? 0;
    if ((seen ? order === undefined || order > seen.top : since <= now && order !== 0) && since + ms > now) until.set(key, since + ms);
  }
  return { known: new Set([...(seen?.known ?? []), ...all.map(({ key }) => key)]), top: Math.max(seen?.top ?? 0, ...all.map(({ order }) => order ?? 0)), until };
}

/** The keys that are new right now. `all`: undefined until there is a list. `held`: the one under the mouse or with the keyboard's focus,
 * which stays new meanwhile, as a banner does. */
export function useFresh(all: readonly Came[] | undefined, seconds: number, held: string | null = null): ReadonlySet<string> {
  const [seen, setSeen] = useState<Seen | null>(null);
  const keys = all?.map(({ key }) => key).join("\n");
  const take = useEffectEvent(() => { if (all) setSeen((was) => look(was, all, hostNow(), seconds * 1000)); });
  useLayoutEffect(() => { take(); }, [keys]);
  useEffect(() => {
    const ends = [...(seen?.until ?? [])].filter(([key]) => key !== held).map(([, end]) => end);
    if (!ends.length) return;
    const over = () => { const now = hostNow(); setSeen((was) => was && { ...was, until: new Map([...was.until].filter(([key, end]) => key === held || end > now)) }); };
    const timer = window.setTimeout(over, Math.max(0, Math.min(...ends) - hostNow()));
    return () => window.clearTimeout(timer);
  }, [seen, held]);
  return new Set(seen?.until.keys());
}

export interface Box { left: number; top: number; right: number; bottom: number }
/** How near the line may come to a clock. */
const gap = 10;
/** Where a line of `line` px height has room without lying on a clock: at the lower edge, beside a clock that reaches down there, or,
 * with less than `least` px there and more at the upper edge, up there. `left`, `right`: how far it stays from the sides; `fits`: it is enough. */
export interface Room { up: boolean; left: number; right: number; fits: boolean }
export function roomFor(width: number, height: number, line: number, least: number, clocks: readonly Box[]): Room {
  const beside = (top: number) => {
    const hit = clocks.filter((clock) => clock.bottom > top - gap && clock.top < top + line + gap).sort((a, b) => a.left - b.left);
    let best = { left: 0, right: width }, from = 0, most = -1;
    for (const { left, right } of [...hit, { left: width + gap, right: width }]) {
      if (left - gap - from > most) { most = left - gap - from; best = { left: from, right: width - (left - gap) }; }
      from = Math.max(from, right + gap);
    }
    return { most, ...best };
  };
  const enough = Math.min(least, width), below = beside(height - line), above = beside(0), up = below.most < enough && above.most > below.most;
  const { left, right, most } = up ? above : below;
  return { up, left: Math.round(left), right: Math.round(right), fits: most >= enough };
}

/** What is drawn of the clocks on a page, part by part, in the coordinates of `frame`: a clock on a card is its card, one without is its
 * dial, figures and words alone, and what is empty between them is free. `bare`: no card counts (one over the whole page leaves no room). */
export function clockBoxes(page: ParentNode, frame: DOMRect, bare = false): Box[] {
  const inFrame = ({ left, top, right, bottom }: Box): Box => ({ left: left - frame.left, top: top - frame.top, right: right - frame.left, bottom: bottom - frame.top });
  return [...page.querySelectorAll<HTMLElement>("[data-widget-kind=clock]")].flatMap((clock): Box[] => {
    const card = clock.querySelector(".widget") ?? clock;
    if (!bare && card.getAttribute("data-card") !== "clear") return [inFrame(card.getBoundingClientRect())];
    const drawn = [...card.querySelectorAll("*")].flatMap((part): DOMRect[] => {
      const words = [...part.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      if (words.length) { const range = document.createRange(); range.setStartBefore(words[0]); range.setEndAfter(words.at(-1)!);
        // The letters' box is higher than what is drawn of them.
        const { left, top, width, height } = range.getBoundingClientRect(); return [new DOMRect(left, top + height * .17, width, height * .66)]; }
      // (A picture or scene that is the ground of the card.)
      if (bare && part.getBoundingClientRect().width >= card.clientWidth * .98) return [];
      if (part instanceof SVGElement) return part.childElementCount ? [] : [part.getBoundingClientRect()];
      const { backgroundColor, backgroundImage } = getComputedStyle(part);
      return backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(backgroundColor) ? [part.getBoundingClientRect()] : [];
    }).filter(({ width, height }) => width > 0 && height > 0);
    return (drawn.length ? drawn : [card.getBoundingClientRect()]).map(inFrame);
  });
}
