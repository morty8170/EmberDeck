// Interactive tour over the real interface. A spotlight cut-out leaves the highlighted control usable (four
// shades around it instead of one overlay), a card explains it, and "waitFor: click" steps move on when the
// person taps the control. Esc or "Pause" stops and remembers the place; "Beenden" ends the tour.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { TourAction, TourChapter } from "./tourChapters";
import { t } from "../i18n";

export interface TourRun { chapters: TourChapter[]; chapter: number; step: number }
interface Rect { x: number; y: number; w: number; h: number }

const PAD = 8;
/** How long (in 250 ms ticks) a skippable step waits for its control before it is skipped. */
export const missingTicks = 8;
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

/** Where the card goes: below the target if there is room, otherwise above, otherwise beside it (a tall side list),
 * otherwise above or below as far as the window allows when that covers less of the target than sitting inside it (a
 * short scroll box low in a small window), otherwise inside it at the bottom (whole dashboard); centred without a
 * target. Always kept fully inside the window, so "Weiter", "Fertig" and "Beenden" stay reachable. */
export function placeCard(rect: Rect | null, vw: number, vh: number, cardW: number, cardH: number): { left: number; top: number; width: number } {
  const clampLeft = (x: number) => Math.min(Math.max(16, x), Math.max(16, vw - cardW - 16));
  const clampTop = (y: number) => Math.min(Math.max(16, y), Math.max(16, vh - cardH - 16));
  if (!rect) return { left: clampLeft((vw - cardW) / 2), top: clampTop(vh / 2 - cardH / 2), width: cardW };
  const left = clampLeft(rect.x + rect.w / 2 - cardW / 2);
  if (vh - (rect.y + rect.h + 12) >= cardH + 16) return { left, top: clampTop(rect.y + rect.h + 12), width: cardW };
  if (rect.y - 12 >= cardH + 16) return { left, top: clampTop(rect.y - 12 - cardH), width: cardW };
  // Tall target (the settings' side list): beside it, so the card does not cover what it explains.
  const middle = clampTop(rect.y + rect.h / 2 - cardH / 2);
  if (vw - (rect.x + rect.w + 12) >= cardW + 16) return { left: rect.x + rect.w + 12, top: middle, width: cardW };
  if (rect.x - 12 >= cardW + 16) return { left: rect.x - 12 - cardW, top: middle, width: cardW };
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

/** The action a step needs on entering it: its own "enter", or, when catching up (resumed in the middle of a chapter or
 * stepped back into it), the last "enter" of an earlier step of that chapter. */
export function stepEntry(chapter: TourRun["chapters"][number] | undefined, stepIndex: number, catchUp: boolean): TourAction | undefined {
  const own = chapter?.steps[stepIndex]?.enter;
  if (own || !catchUp) return own;
  return chapter?.steps.slice(0, stepIndex).reverse().find((s) => s.enter)?.enter;
}

export function Tour({ run, onAction, onMove, onPause, onEnd }: {
  run: TourRun;
  onAction: (action: TourAction) => void;
  /** New position (for resuming later). */
  onMove: (run: TourRun) => void;
  /** Paused: where to continue, and the chapters already finished in this run. */
  onPause: (run: TourRun, done: string[]) => void;
  /** Finished (done = completed chapters) or ended early. */
  onEnd: (done: string[]) => void;
}) {
  const chapter = run.chapters[run.chapter];
  const step = chapter?.steps[run.step];
  const [rect, setRect] = useState<Rect | null>(null);
  const card = useRef<HTMLDivElement>(null);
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
    if (action) onAction(action);
  }, [run.chapter, run.step, step, chapter, onAction]);

  const target = step?.target, fallback = step?.fallback;
  // Whether the step's own target is in the page; the follow-up below renders again when that changes (the card's text is
  // read from the page while rendering, so it is right from the step's first frame on, also for screen readers).
  const [, setTargetThere] = useState(false);
  // Follow the target (it may appear a moment later, e.g. after a dialog opened, or move on resize).
  useLayoutEffect(() => {
    let frame = 0, last = "", scrolledTo: HTMLElement | null = null;
    const tick = () => {
      setTargetThere(!!target && !!document.querySelector(localSelector(target)));
      const el = findTarget(target) ?? findTarget(fallback);
      // A target inside a scrolling list (e.g. "Hilfe & Info" at the end of the settings list) is brought into view.
      // Again whenever the element changes: a view that re-renders (settings overview → section list) replaces it.
      // A target taller than its scroll box starts at the box's top (scrollBlock), so its heading is in sight.
      const clips = el ? clipBoxes(el) : null;
      if (el && el !== scrolledTo) {
        scrolledTo = el;
        const box = clips?.scrollBox?.clientHeight ?? window.innerHeight;
        el.scrollIntoView({ block: scrollBlock(el.getBoundingClientRect().height, box), inline: "nearest" });
      }
      const r = el?.getBoundingClientRect();
      // Only the part of the target its scroll boxes show is highlighted; the card is placed against that part.
      const shown = r && clips ? visibleRect({ x: r.left, y: r.top, w: r.width, h: r.height }, clips.boxes) : null;
      const next = onScreen(shown ? { x: shown.x - PAD, y: shown.y - PAD, w: shown.w + PAD * 2, h: shown.h + PAD * 2 } : null, window.innerWidth, window.innerHeight);
      const sig = next ? `${Math.round(next.x)},${Math.round(next.y)},${Math.round(next.w)},${Math.round(next.h)}` : "none";
      if (sig !== last) { last = sig; setRect(next); }
      frame = window.setTimeout(tick, 200) as unknown as number;
    };
    tick();
    return () => window.clearTimeout(frame);
  }, [target, fallback]);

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

  // A step of an older what's-new tour (chapter.skipMissing) whose control is no longer there is skipped, in the direction
  // the person is going: after the app had a moment to show it (the step's own state, a dialog opening).
  const skippable = !!step && !!chapter?.skipMissing?.has(step) && !!(target || fallback);
  const goLatest = useRef(go);
  goLatest.current = go;
  useEffect(() => {
    if (!skippable) return;
    let ticks = 0;
    const timer = window.setInterval(() => {
      if (findTarget(target) || findTarget(fallback)) { window.clearInterval(timer); return; }
      if (++ticks >= missingTicks) { window.clearInterval(timer); goLatest.current(direction.current); }
    }, 250);
    return () => window.clearInterval(timer);
  }, [skippable, target, fallback, run.chapter, run.step]);

  // Guided steps: tapping the highlighted control moves on (the tap itself still does its normal job).
  useEffect(() => {
    if (step?.waitFor !== "click") return;
    const el = findTarget(step.target);
    if (!el) return;
    const on = () => window.setTimeout(() => go(1), 250);
    el.addEventListener("click", on, { once: true });
    return () => el.removeEventListener("click", on);
  }, [step, rect, go]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onPause(run, done.current); }
      if (e.key === "ArrowRight" && step?.waitFor !== "click") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [run, step, go, onPause]);

  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [run.chapter, run.step]);

  if (!chapter || !step) return null;
  const vw = window.innerWidth, vh = window.innerHeight;
  // Card next to the target, always fully on screen (see placeCard).
  const cardW = Math.min(440, vw - 32), cardH = card.current?.offsetHeight ?? 260;
  const style: React.CSSProperties = placeCard(rect, vw, vh, cardW, cardH);
  // The fallback stands in for a missing target (a section only a paired device has): the card says what that control is
  // for (`fallbackText`), not what the missing one would do.
  const standIn = !!fallback && !!target && !document.querySelector(localSelector(target));
  const total = run.chapters.reduce((n, c) => n + c.steps.length, 0);
  const position = run.chapters.slice(0, run.chapter).reduce((n, c) => n + c.steps.length, 0) + run.step + 1;
  return <div className="tour" aria-live="polite">
    {rect ? <>
      <i className="tour-shade" style={{ left: 0, top: 0, width: vw, height: Math.max(0, rect.y) }} />
      <i className="tour-shade" style={{ left: 0, top: rect.y + rect.h, width: vw, height: Math.max(0, vh - rect.y - rect.h) }} />
      <i className="tour-shade" style={{ left: 0, top: rect.y, width: Math.max(0, rect.x), height: rect.h }} />
      <i className="tour-shade" style={{ left: rect.x + rect.w, top: rect.y, width: Math.max(0, vw - rect.x - rect.w), height: rect.h }} />
      <i className={`tour-ring ${step.waitFor ? "pulse" : ""}`} style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }} />
    </> : <i className="tour-shade" style={{ inset: 0 }} />}
    <div ref={card} className="tour-card" role="dialog" aria-modal="false" aria-label={`Tour: ${chapter.name}`} tabIndex={-1} style={style}>
      <div className="tour-card-head">
        <span>{chapter.name} · {position} {" "}{t("von")}{" "}{total}</span>
        <button className="icon-button small" aria-label={t("Tour beenden")} onClick={() => onEnd(done.current)}><X size={18} /></button>
      </div>
      <h2>{step.title}</h2>
      <p>{standIn && step.fallbackText ? step.fallbackText : step.text}</p>
      <div className="tour-progress" aria-hidden="true"><i style={{ width: `${(position / total) * 100}%` }} /></div>
      <div className="tour-actions">
        <button className="tour-pause" onClick={() => onPause(run, done.current)}>{t("Später weiter")}</button>
        {(run.chapter > 0 || run.step > 0) && <button className="secondary-button" onClick={() => go(-1)}>{t("Zurück")}</button>}
        {step.waitFor === "click"
          ? <button className="secondary-button" onClick={() => go(1)}>{t("Überspringen")}</button>
          : <button className="primary-button" onClick={() => go(1)}>{position === total ? t("Fertig") : t("Weiter")}</button>}
      </div>
    </div>
  </div>;
}
