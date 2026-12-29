// Interactive tour over the real interface. A cut-out in the shade leaves the highlighted control usable (and, with a
// step's `also`, what it works on), a card explains it, and "waitFor: click" steps move on when the person taps the
// control. Esc or "Pause" stops and remembers the place; "Beenden" ends the tour.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { TourAction, TourChapter, TourStep } from "./tourChapters";
import { t } from "../i18n";
import { layerAbove } from "../overlayStack";
// The chapters' English that does not load with the start.
import "../locales/en-tour35";

export interface TourRun { chapters: TourChapter[]; chapter: number; step: number }
interface Rect { x: number; y: number; w: number; h: number }
/** What is on screen: a step, the boxes cut out for it (the ring around its control, and `also` with its rounded corners),
 * whether its fallback stands in for the control, and the card's own height with its text (260: without a layout).
 * `waiting`: the next step's control is not there yet, and the ring has closed. */
interface Shown { chapter: number; step: number; rect: Rect | null; side: (Rect & { corner: number }) | null; standIn: boolean; cardH: number; waiting?: boolean }

const PAD = 8;
/** How far (px) the ring stays from the window's edge, so its line is whole there too, and how round it is (setup.css). */
const EDGE = 4, RING_CORNER = 18;
/** How long (ms) the card waits for a step's control before it comes without one, and before a skippable step is skipped
 *  whose window may open slowly. */
export const patience = 1000, skipAfter = 2000;
/** How long (ms) the ring of the step before stays meanwhile: then what it stood around has usually gone. The longest the card
 *  waits for a place that is there but still moves, too: placed on its way, it would jump a moment later. */
const ringStays = 400;
/** Targets name controls by their German accessible name; in English the name is the translated one. */
export const localSelector = (selector: string) =>
  selector.replace(/\[aria-label(\$|\^|\*)?="([^"]+)"\]/g, (_all, op: string | undefined, label: string) => `[aria-label${op ?? ""}="${t(label).replace(/["\\]/g, "\\$&")}"]`);
function findTarget(selector?: string): HTMLElement | null {
  if (!selector) return null;
  for (const el of document.querySelectorAll<HTMLElement>(localSelector(selector))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}
/** Whether an element or something around it is still on its way into place, like a window that opens. What moves without an end
 * (a decoration) does not count. */
const settling = (el: Element | null): boolean => !!el && ((el.getAnimations?.() ?? []).some((a) => a.playState === "running" && Number.isFinite(Number(a.effect?.getComputedTiming().endTime))) || settling(el.parentElement));
/** Whether a part that loads for the first time still waits for its stylesheet: until then nothing in it stands where it will. */
const stylesLoad = () => [...document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')].some((link) => !link.sheet);
const isThere = (selector?: string) => !!selector && !!document.querySelector(localSelector(selector));

/** A highlight only counts while at least part of it is on screen; a target scrolled away (for example a settings
 * entry below the fold) would otherwise leave a full-screen shade and push the card off screen. */
export function onScreen(r: Rect | null, vw: number, vh: number): Rect | null {
  if (!r || r.w <= 0 || r.h <= 0) return null;
  return r.x + r.w > 0 && r.y + r.h > 0 && r.x < vw && r.y < vh ? r : null;
}

/** The part of a target its scrolling or clipping boxes let show (null: none of it). A section taller than the side
 * panel it scrolls in is highlighted where it can be seen, not past the panel's edge. */
export function visibleRect(r: Rect, clips: Rect[]): Rect | null {
  let left = r.x, top = r.y, right = r.x + r.w, bottom = r.y + r.h;
  for (const c of clips) {
    left = Math.max(left, c.x); top = Math.max(top, c.y); right = Math.min(right, c.x + c.w); bottom = Math.min(bottom, c.y + c.h);
  }
  return right > left && bottom > top ? { x: left, y: top, w: right - left, h: bottom - top } : null;
}

/** How a target is scrolled into view. "nearest" moves it the least, but scrolling down to a target taller than its
 * scroll box it lines up the target's bottom edge, so its heading and first controls stay out of sight (the 0.31 tour's
 * device sections); such a target starts at the top of the box instead. */
export const scrollBlock = (targetHeight: number, boxHeight: number): ScrollLogicalPosition => (targetHeight > boxHeight ? "start" : "nearest");

/** The boxes that clip an element: every ancestor whose overflow is not visible (scroll boxes, rounded dialogs), up to
 * a fixed layer (a dialog or the dock: what lies outside it does not clip it). */
function clipBoxes(el: HTMLElement): { boxes: Rect[]; scrollBox: HTMLElement | null } {
  const boxes: Rect[] = [];
  let scrollBox: HTMLElement | null = null;
  for (let child: HTMLElement = el, p = el.parentElement; p && p !== document.body; child = p, p = p.parentElement) {
    if (getComputedStyle(child).position === "fixed") break;
    const style = getComputedStyle(p);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const r = p.getBoundingClientRect();
    boxes.push({ x: r.left + p.clientLeft, y: r.top + p.clientTop, w: p.clientWidth, h: p.clientHeight });
    if (!scrollBox && (style.overflowY === "auto" || style.overflowY === "scroll") && p.scrollHeight > p.clientHeight) scrollBox = p;
  }
  return { boxes, scrollBox };
}

const boxOf = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const boxAround = (boxes: Rect[]): Rect => {
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};
/** What the window shows of an element, in whole pixels; with `hug` of the parts in it that a person sees. */
function shownBox(el: HTMLElement, clips: Rect[], hug?: boolean): Rect | null {
  const parts = hug ? [...el.children].filter((part) => !part.hasAttribute("aria-hidden")).map(boxOf).filter((b) => b.w > 0 && b.h > 0) : [];
  const box = onScreen(visibleRect(parts.length ? boxAround(parts) : boxOf(el), clips), window.innerWidth, window.innerHeight);
  return box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
}
/** The ring around a box: a little away from it, and always whole inside the window. */
export function ringAround(box: Rect, vw: number, vh: number): Rect {
  const x = Math.max(EDGE, box.x - PAD), y = Math.max(EDGE, box.y - PAD);
  return { x, y, w: Math.min(vw - EDGE, box.x + box.w + PAD) - x, h: Math.min(vh - EDGE, box.y + box.h + PAD) - y };
}
/** How round an element's corners are as drawn (the device on the stage is drawn smaller than it is). */
const cornerOf = (el: HTMLElement) => (el.offsetWidth ? Math.round(Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) * el.getBoundingClientRect().width / el.offsetWidth) || 0 : 0);

/** The least width (px) the card's buttons need, the one it reads well at, and how long (characters at the text size 1) a text
 * may be that fits into a narrower card without scrolling. */
const leastWidth = 184, goodWidth = 300, shortText = 203;
/** The height (px) that a card of three lines needs above or below its control, with its distances (setup.css). */
const usualRoom = (vh: number) => (vh < 560 ? 258 : 310);
const roomAround = (rect: Rect, vh: number) => Math.max(rect.y, vh - rect.y - rect.h);
/** What a step's words need at this text size (`--font-scale`): the least width, and about the height above or below the
 * control, at the card's full width and with its distances. Reckoned from the words, never measured: a card that followed its
 * own height would go to and fro. */
export function cardNeeds(title: string, text: string, scale: number, vh: number): { least: number; room: number } {
  const low = vh < 560, inner = low ? 532 : 404, size = (low ? 14.5 : 15) * scale, titleSize = (low ? 18 : 20) * scale;
  const lines = Math.ceil(text.length * size * .55 / inner), titleLines = Math.ceil(title.length * titleSize * .56 / inner);
  return { least: text.length * scale * scale > shortText ? goodWidth : leastWidth,
    room: Math.max(usualRoom(vh), Math.round((low ? 158 : 193) + titleLines * titleSize * 1.2 + lines * size * 1.5)) };
}
/** The free strip left or right of `also`, where the card leaves that and the target in sight: near the target, and rather
 * further away than narrow. A tall target (a side column) takes its own part of a strip; above or below a flat one (a bar)
 * there is room for the card (`room`, cardNeeds). */
function stripBeside(rect: Rect, also: Rect, vw: number, vh: number, least: number, room: number): readonly [from: number, to: number] | null {
  const tall = roomAround(rect, vh) < room, right = rect.x + rect.w;
  const strips = ([[16, also.x - 12], [also.x + also.w + 12, vw - 16]] as const)
    .flatMap(([from, to]) => (tall ? [[from, Math.min(to, rect.x - 12)], [Math.max(from, right + 12), to]] as const : [[from, to]] as const))
    .filter(([from, to]) => to - from >= least);
  const cost = ([from, to]: readonly [number, number]) => Math.max(0, rect.x - to, from - right) + 8 * Math.max(0, goodWidth - (to - from));
  return strips.sort((a, b) => cost(a) - cost(b))[0] ?? null;
}

/** A small window that leaves the card no room above, below or beside its control: there it lies flat, its buttons beside
 * its text. By the room alone, never by the card's height: a flat card is lower and would make room for itself. */
export const liesFlat = (rect: Rect, vw: number, vh: number) => vh <= 640 && vw >= 600
  && roomAround(rect, vh) < usualRoom(vh) && Math.max(rect.x, vw - rect.x - rect.w) < goodWidth + 28;

/** Where the card goes: below the target if there is room, otherwise above, otherwise beside it (a tall side list),
 * otherwise above or below as far as the window allows when that covers less of the target than sitting inside it (a
 * short scroll box low in a small window), otherwise inside it at the bottom (whole dashboard); centred without a
 * target. Always kept fully inside the window, so "Weiter", "Fertig" and "Beenden" stay reachable. With `also` it stands
 * beside that, narrower where the window leaves less room, but not below `least`; the width never depends on the card's
 * height. */
export function placeCard(rect: Rect | null, vw: number, vh: number, cardW: number, cardH: number, also: Rect | null = null, least = leastWidth, room = usualRoom(vh)): { left: number; top: number; width: number } {
  const clampLeft = (x: number) => Math.round(Math.min(Math.max(16, x), Math.max(16, vw - cardW - 16)));
  const clampTop = (y: number) => Math.round(Math.min(Math.max(16, y), Math.max(16, vh - cardH - 16)));
  if (!rect) return { left: clampLeft((vw - cardW) / 2), top: clampTop(vh / 2 - cardH / 2), width: cardW };
  // (Rather over a corner of the control than over all of what stays in sight.)
  const strip = also && (stripBeside(rect, also, vw, vh, least, room) ?? stripBeside(rect, also, vw, vh, least, usualRoom(vh)));
  if (strip) {
    const width = Math.min(cardW, strip[1] - strip[0]), left = Math.round(Math.min(Math.max(strip[0], rect.x + rect.w / 2 - width / 2), strip[1] - width));
    const shares = left < rect.x + rect.w && left + width > rect.x, above = rect.y - 12 - cardH, below = rect.y + rect.h + 12;
    return { left, top: clampTop(!shares ? rect.y + rect.h / 2 - cardH / 2 : above >= 16 || rect.y > vh - below ? above : below), width };
  }
  const left = clampLeft(rect.x + rect.w / 2 - cardW / 2);
  if (vh - (rect.y + rect.h + 12) >= cardH + 16) return { left, top: clampTop(rect.y + rect.h + 12), width: cardW };
  if (rect.y - 12 >= cardH + 16) return { left, top: clampTop(rect.y - 12 - cardH), width: cardW };
  // Tall target (the settings' side list): beside it, so the card does not cover what it explains; narrower if need be.
  const middle = clampTop(rect.y + rect.h / 2 - cardH / 2), after = vw - rect.x - rect.w - 28, before = rect.x - 28;
  if (Math.max(after, before) >= Math.min(cardW, goodWidth)) {
    const width = Math.min(cardW, after >= cardW ? after : Math.max(after, before));
    return { left: after >= width ? rect.x + rect.w + 12 : rect.x - 12 - width, top: middle, width };
  }
  // No full room anywhere: how much of the target's visible part a card at `top` covers (rows).
  const shownTop = Math.max(0, rect.y), shownBottom = Math.min(vh, rect.y + rect.h);
  const covers = (top: number) => Math.max(0, Math.min(top + cardH, shownBottom) - Math.max(top, shownTop));
  const inside = clampTop(rect.y + rect.h - cardH - 24);
  const above = clampTop(rect.y - 12 - cardH), below = clampTop(rect.y + rect.h + 12);
  const edge = covers(above) <= covers(below) ? above : below;
  if (covers(edge) < covers(inside)) return { left, top: edge, width: cardW };
  // Large target (whole dashboard): the card sits inside it, at the bottom.
  return { left, top: inside, width: cardW };
}

const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** The shade's outline: the whole window without the ring's box and `side`, with their rounded corners. A missing or closed
 * one is a hole of no size in the other, so the cut-outs glide from step to step. A control in `side` (a button on the card it
 * is about) is free with it: where two holes overlap the shade would be whole again. */
function shadeAround(vw: number, vh: number, rect: Rect | null, side: Shown["side"], closed = false): string {
  const near = rect ?? side ?? { x: 0, y: 0, w: vw, h: vh }, none = { x: Math.round(near.x + near.w / 2), y: Math.round(near.y + near.h / 2), w: 0, h: 0, corner: 0 };
  const holes = [rect && !closed && !(side && meets(rect, side)) ? { ...rect, corner: RING_CORNER } : none, (!closed && side) || none].map(({ x, y, w, h, corner }) => {
    const r = Math.min(corner, Math.floor(w / 2), Math.floor(h / 2)), turn = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
    return `M${x + r} ${y}h${w - 2 * r}${turn(r, r)}v${h - 2 * r}${turn(-r, r)}h${2 * r - w}${turn(-r, -r)}v${2 * r - h}${turn(r, -r)}Z`;
  });
  return `path(evenodd, "M0 0H${vw}V${vh}H0Z${holes.join("")}")`;
}

/** The action a step needs on entering it: its own "enter", or, when catching up (resumed in the middle of a chapter or
 * stepped back into it), the last "enter" of an earlier step of that chapter. */
export function stepEntry(chapter: TourRun["chapters"][number] | undefined, stepIndex: number, catchUp: boolean): TourAction | undefined {
  const own = chapter?.steps[stepIndex]?.enter;
  if (own || !catchUp) return own;
  return chapter?.steps.slice(0, stepIndex).reverse().find((s) => s.enter)?.enter;
}

export function Tour({ run, aside: asked = false, onAction, onMove, onPause, onEnd }: {
  run: TourRun;
  /** Somebody opened what a step is about and works in it (an editor, the library, the settings): the window and the keys are
   *  theirs. The tour is back at the same step once it is closed. */
  aside?: boolean;
  /** `card`: the kind of card the step is about; a Start page with one comes into view (tourChapters.ts). */
  onAction: (action: TourAction, card?: TourStep["card"]) => void;
  /** New position (for resuming later). */
  onMove: (run: TourRun) => void;
  /** Paused: where to continue, and the chapters already finished in this run. */
  onPause: (run: TourRun, done: string[]) => void;
  /** Finished (done = completed chapters) or ended early. */
  onEnd: (done: string[]) => void;
}) {
  const chapter = run.chapters[run.chapter];
  const step = chapter?.steps[run.step];
  // The card follows the run once the step's control is there. A dialog or another half opens a moment after "Weiter";
  // until then the step before stays, instead of a card that jumps to the middle and back or changes its text.
  const [shown, setShown] = useState<Shown | null>(null);
  const showing = shown?.chapter === run.chapter && shown.step === run.step;
  // Only out of a step that is there: on the way to it the window of the step before is still open.
  const aside = asked && showing;
  const root = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null);
  const done = useRef<string[]>([]);
  const entered = useRef("");

  // Bring the app into the state the step needs, once per step. When the tour resumes in the middle of a
  // chapter, the last state an earlier step of that chapter asked for is restored first (e.g. edit mode).
  const resumed = useRef(false);
  useEffect(() => {
    const key = `${run.chapter}:${run.step}`;
    if (entered.current === key) return;
    entered.current = key;
    const action = stepEntry(chapter, run.step, !resumed.current);
    resumed.current = true;
    if (action) onAction(action, step?.card);
  }, [run.chapter, run.step, step, chapter, onAction]);

  const direction = useRef<1 | -1>(1);
  const go = useCallback((delta: 1 | -1) => {
    direction.current = delta;
    let c = run.chapter, s = run.step + delta;
    if (s >= (run.chapters[c]?.steps.length ?? 0)) {
      done.current = [...new Set([...done.current, run.chapters[c].id])];
      if (run.chapters[c].exit) onAction(run.chapters[c].exit!);
      c += 1; s = 0;
      if (c >= run.chapters.length) { onEnd(done.current); return; }
    } else if (s < 0) {
      if (c === 0) return;
      c -= 1; s = run.chapters[c].steps.length - 1;
      // Back into the previous chapter, whose "exit" already ran: restore the state its last steps need (e.g. edit
      // mode or an open settings section), as when resuming in the middle of a chapter.
      resumed.current = false;
    }
    onMove({ ...run, chapter: c, step: s });
  }, [run, onAction, onEnd, onMove]);

  const target = step?.target, fallback = step?.fallback, also = step?.also, hug = step?.hug;
  // A step of an older what's-new tour (chapter.skipMissing) whose control is no longer there is skipped, in the direction the
  // person is going, without its card. On the Start page a control is there at once or not at all.
  const skippable = !!step && !!chapter?.skipMissing?.has(step), wait = skippable && step?.enter !== "start" && step?.enter !== "edit" ? skipAfter : patience;
  const goLatest = useRef(go);
  goLatest.current = go;
  // Follow the target (it may appear a moment later, e.g. after a dialog opened, or move on resize). Looked at before the
  // page is painted, and again with the step's own text in the card (`showing`): its height decides where the card goes.
  useLayoutEffect(() => {
    if (aside) return;
    let timer = 0, frame = 0, waited = 0, moved = 0, before = "", scrolledTo: HTMLElement | null = null;
    // After an action two looks have a frame between them: a bar fits its names while one is painted, and a busy PC (the layout
    // editor opens for the first time) paints none for a while.
    const again = () => { if (step?.enter) frame = requestAnimationFrame(() => { timer = window.setTimeout(tick, 50); }); else timer = window.setTimeout(tick, 50); };
    const tick = () => {
      const own = isThere(target), control = findTarget(target), el = control ?? findTarget(fallback);
      if (!showing && (target || fallback) && !(skippable ? el : own || isThere(fallback))) {
        if (waited < wait) {
          waited += 50;
          if (waited === ringStays) setShown((now) => now && { ...now, waiting: true });
          timer = window.setTimeout(tick, 50);
          return;
        }
        // (Back past a missing first step: on again.)
        if (skippable) { goLatest.current(run.chapter || run.step ? direction.current : 1); return; }
      }
      // It stands still: nothing moves it, and after an action it was in the same place a look before. The layout editor's bar is
      // higher than the menu bar in large print, and closing it takes a busy PC some frames.
      const place = el && !showing ? JSON.stringify(boxOf(el)) : "";
      if (place && step?.enter && waited < patience && stylesLoad()) { waited += 50; timer = window.setTimeout(tick, 50); return; }
      if (place && moved < ringStays && (settling(el) || (step?.enter && place !== before))) { before = place!; moved += 50; again(); return; }
      // A target inside a scrolling list (e.g. "Hilfe & Info" at the end of the settings list) is brought into view.
      // Again whenever the element changes: a view that re-renders (settings overview → section list) replaces it.
      // A target taller than its scroll box starts at the box's top (scrollBlock), so its heading is in sight.
      const clips = el ? clipBoxes(el) : null;
      if (el && el !== scrolledTo) {
        scrolledTo = el;
        const box = clips?.scrollBox?.clientHeight ?? window.innerHeight;
        el.scrollIntoView({ block: scrollBlock(el.getBoundingClientRect().height, box), inline: "nearest" });
      }
      // Only the part of the target its scroll boxes show is highlighted; the card is placed against that part.
      const beside = el ? findTarget(also) : null, box = el && clips && shownBox(el, clips.boxes, hug), side = beside && shownBox(beside, clipBoxes(beside).boxes);
      const next: Shown = { chapter: run.chapter, step: run.step, rect: box && ringAround(box, window.innerWidth, window.innerHeight), side: side && { ...side, corner: cornerOf(beside!) },
        // The fallback stands in for a missing target (a section only a paired device has) or a hidden one (the title row of
        // a low card).
        standIn: !!fallback && (el ? !control : !own), cardH: card.current?.offsetHeight || 260 };
      setShown((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
      timer = window.setTimeout(tick, 200);
    };
    // A step that opens or closes something: measured before that, its place would still be the old one.
    if (showing || !step?.enter) tick(); else timer = window.setTimeout(tick, 50);
    return () => { window.clearTimeout(timer); cancelAnimationFrame(frame); };
  }, [run.chapter, run.step, showing, step, target, fallback, also, hug, skippable, wait, aside]);

  // Its place decides how wide the card is, and that how high: measured again until both agree, before it is painted. A few
  // times at most for each step.
  const passes = useRef({ at: "", n: 0 });
  useLayoutEffect(() => {
    const height = card.current?.offsetHeight, at = `${shown?.chapter}:${shown?.step}`;
    if (passes.current.at !== at) passes.current = { at, n: 0 };
    if (shown && height && height !== shown.cardH && passes.current.n++ < 3) setShown({ ...shown, cardH: height });
  }, [shown]);

  // Guided steps: tapping the highlighted control moves on (the tap itself still does its normal job).
  useEffect(() => {
    if (step?.waitFor !== "click") return;
    const el = findTarget(step.target) ?? findTarget(step.fallback);
    if (!el) return;
    const on = () => window.setTimeout(() => go(1), 250);
    el.addEventListener("click", on, { once: true });
    return () => el.removeEventListener("click", on);
  }, [step, shown?.rect, go]);

  useEffect(() => {
    if (aside) return;
    const key = (e: KeyboardEvent) => {
      // A small menu or list over the shade closes first.
      if (layerAbove(root.current)) return;
      if (e.key === "Escape") { e.preventDefault(); onPause(run, done.current); }
      // From the card (it has the focus after each step), a window as a whole or nowhere. A card on the device, a choice or a
      // text field uses the arrow keys itself, and the tour asks to try them.
      if (e.target instanceof Element && !e.target.matches("body, [role=dialog]") && !card.current?.contains(e.target)) return;
      if (e.key === "ArrowRight" && step?.waitFor !== "click") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [run, step, go, onPause, aside]);

  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [shown?.chapter, shown?.step, aside]);

  if (!chapter || !step || aside) return null;
  const vw = window.innerWidth, vh = window.innerHeight, on = shown && run.chapters[shown.chapter], here = on?.steps[shown!.step];
  // Before the first step's place is open there is only the shade.
  if (!shown || !on || !here) return <div className="tour" aria-live="polite"><i className="tour-shade" style={{ clipPath: shadeAround(vw, vh, null, null) }} /></div>;
  const { rect, side, standIn, cardH, waiting } = shown;
  // Card next to the target, always fully on screen (see placeCard): wider and lower in a low window, so it covers less of
  // it, and narrower where something beside it stays in sight.
  // With the fallback the card says what the missing control is for, not what it would do.
  const text = standIn && here.fallbackText ? here.fallbackText : here.text;
  const low = vh < 560, flat = !!rect && !side && liesFlat(rect, vw, vh);
  const needs = cardNeeds(here.title, text, Number.parseFloat(getComputedStyle(document.querySelector(".app") ?? document.body).getPropertyValue("--font-scale")) || 1.06, vh);
  const style = placeCard(rect, vw, vh, Math.min(flat ? 900 : low ? 560 : 440, vw - 32), cardH, side, needs.least, needs.room), narrow = style.width < 340;
  const total = run.chapters.reduce((n, c) => n + c.steps.length, 0);
  const position = run.chapters.slice(0, shown.chapter).reduce((n, c) => n + c.steps.length, 0) + shown.step + 1;
  return <div ref={root} className="tour" aria-live="polite" data-waiting={waiting || undefined}>
    <i className="tour-shade" style={{ clipPath: shadeAround(vw, vh, rect, side, waiting) }} />
    {rect && <i className={`tour-ring ${here.waitFor ? "pulse" : ""}`} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />}
    <div ref={card} className="tour-card" role="dialog" aria-modal="false" aria-label={`Tour: ${on.name}`} tabIndex={-1} data-compact={low || narrow || flat || undefined} data-narrow={narrow || undefined} data-flat={flat || undefined} style={style}>
      <div className="tour-card-head">
        <span>{style.width < 240 ? "" : `${on.name} · `}{position} {t("von")} {total}</span>
        <button className="icon-button small" aria-label={t("Tour beenden")} onClick={() => onEnd(done.current)}><X size={18} /></button>
      </div>
      <h2>{here.title}</h2>
      <p>{text}</p>
      <div className="tour-progress" aria-hidden="true"><i style={{ width: `${(position / total) * 100}%` }} /></div>
      <div className="tour-actions">
        <button className="tour-pause" onClick={() => onPause(run, done.current)}>{t("Später weiter")}</button>
        <span>
          {position > 1 && <button className="secondary-button" onClick={() => go(-1)}>{t("Zurück")}</button>}
          {here.waitFor === "click"
            ? <button className="secondary-button" onClick={() => go(1)}>{t("Überspringen")}</button>
            : <button className="primary-button" onClick={() => go(1)}>{position === total ? t("Fertig") : t("Weiter")}</button>}
        </span>
      </div>
    </div>
  </div>;
}
