// The number of a level while somebody sets it, in a bubble above the finger (bubblePlace.ts): while it is pulled and a moment
// after, for the mouse wheel, a key and a button, and as long as the keyboard stands on the fader. It lies in the browser's
// top layer (popover), so no card, window or rounded corner cuts it, and it follows the finger by itself: no state per move.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { percentSign, t } from "../../i18n";
import { safeAreaInsets } from "../../shell/useSwipes";
import { bubblePlace, fingerBox, type Side } from "./bubblePlace";
import type { LevelAxis } from "./useLevel";

/** How long it stays after the finger lifted and after a single step, and how long it fades (fader.css). */
const LIFTED_MS = 450, STEPPED_MS = 1100, FADE_MS = 120;
interface Spot { x: number; y: number }

/** `part`: the level, 0 to 1. `act.follow`: where the finger or the mouse is; `act.step`: a change without a pull, at the mouse
 * for its wheel, else at the fader itself. */
export function useBubble(root: RefObject<HTMLElement | null>, { dragging, axis, part }: { dragging: boolean; axis: LevelAxis; part: number }) {
  const [state, setState] = useState<"shown" | "leaving" | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef({ timer: 0, finger: null as Spot | null, focus: false, pulled: false, type: "", side: undefined as Side | undefined, axis, part });
  live.current.axis = axis;
  live.current.part = part;
  const place = useCallback(() => {
    const el = box.current, now = live.current, surface = root.current?.getBoundingClientRect();
    if (!el || !surface) return;
    const inset = safeAreaInsets(), { finger } = now;
    const at = bubblePlace({ free: finger ? fingerBox(finger.x, finger.y) : surface, x: finger?.x ?? (now.axis === "x" ? surface.left + surface.width * now.part : undefined),
      size: { width: el.offsetWidth, height: el.offsetHeight }, view: { left: inset.left, top: inset.top, right: window.innerWidth - inset.right, bottom: window.innerHeight - inset.bottom }, before: now.side });
    now.side = at.side;
    el.dataset.side = at.side;
    el.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
    el.style.setProperty("--tail", `${Math.round(at.tail)}px`);
  }, [root]);
  const [act] = useState(() => {
    const now = live.current;
    const leave = () => {
      window.clearTimeout(now.timer);
      setState((shown) => shown && "leaving");
      now.timer = window.setTimeout(() => { now.side = undefined; setState(null); }, FADE_MS);
    };
    /** `ms`: for how long. Where the keyboard stands on the fader it stays, at the fader. */
    const show = (ms?: number) => {
      window.clearTimeout(now.timer);
      setState("shown");
      if (ms) now.timer = window.setTimeout(() => { if (!now.focus) leave(); else { now.finger = null; now.side = undefined; place(); } }, ms);
    };
    return {
      show,
      follow: ({ isPrimary, pointerType, clientX: x, clientY: y }: { isPrimary: boolean; pointerType: string; clientX: number; clientY: number }) => {
        if (!isPrimary || (now.pulled && pointerType !== now.type)) return;
        now.finger = { x, y };
        now.type = pointerType;
        if (now.pulled) place();
      },
      step: (at: Spot | null = null) => { now.finger = at; now.side = undefined; show(STEPPED_MS); },
      // Only for a keyboard that moves about the page (inputKind.ts), not for a tap.
      focus: () => { if (document.documentElement.hasAttribute("data-ring")) { now.focus = true; now.finger = null; show(); } },
      blur: () => { if (now.focus) { now.focus = false; leave(); } },
    };
  });
  useLayoutEffect(() => {
    const now = live.current;
    if (dragging) { now.pulled = true; act.show(); }
    else if (now.pulled) { now.pulled = false; act.show(LIFTED_MS); }
  }, [dragging, act]);
  const open = state !== null;
  useLayoutEffect(() => {
    if (!open) return;
    // (A browser without it, and the tests, show the bubble where it stands.)
    try { box.current?.showPopover?.(); } catch { /* it is open already */ }
    // (On a turned device the finger's place says nothing any more: at the fader itself, until it moves.)
    const resized = () => { live.current.finger = null; live.current.side = undefined; place(); };
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [open, place]);
  // After every render: another number may be wider.
  useLayoutEffect(place);
  useEffect(() => { const now = live.current; return () => window.clearTimeout(now.timer); }, []);
  return { act, state, box };
}

/** It is a part of the fader, so it has the fader's theme. Screen readers have the slider's own value. */
export function Bubble({ bubble: { state, box }, value, name, muted }: { bubble: Pick<ReturnType<typeof useBubble>, "state" | "box">; value: number; name: string; muted: boolean }) {
  return state && <div ref={box} className="fader-bubble" popover="manual" data-leaving={state === "leaving" || undefined} aria-hidden="true">
    <b>{value}<i>{percentSign()}</i></b><span>{name}{muted && ` · ${t("Stumm")}`}</span>
  </div>;
}
