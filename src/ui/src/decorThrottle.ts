// Calm frame rate for the theme's ambient motion (wallpaper scene, particles, mascot, logo).
//
// Every running animation behind the glass cards makes the browser paint and blur the whole dashboard again. At the
// display's rate (60–144 Hz) that cost about one and a half CPU cores on the test PC (measured with 0.23: renderer and
// GPU process at ~75 % each; with the animations stepped 20 times a second ~18 %). The motion is slow (breathing,
// drifting, bobbing), so ~24 steps per second look the same. The keyframes stay untouched: the CSS animations are
// paused and their time is moved forward by hand, so CSS still decides what moves and how.
//
// Since 0.26 the decoration animations are collected once (and when a new one starts) instead of searched 24 times a
// second with document.getAnimations(), which made the browser recalculate every style each time. The drawn background
// under the cards steps 8 times a second: it moves a few pixels per second, so that looks the same, and each of its
// steps makes the browser blur every glass card again. While the decoration is paused or the window hidden, nothing runs.

/** Elements whose animations are ambient decoration (never controls, touch feedback or progress); since 0.26 also the
 * card decoration of the themes (waves, glow, snow on the cards), which ran at the display's rate even while gaming. */
export const decorSelector = ".dashboard-wallpaper, .particles, .theme-front, .theme-logo, .surface-decor";
/** Previews in the settings keep playing at the display's rate. */
const previewSelector = ".particle-preview, .preset-preview, .theme-preview";
/** The drawn background under the glass cards (steps at the lower background rate). */
const backgroundSelector = ".dashboard-wallpaper";
/** Safety net for an animation whose start event was missed: look for new ones every few seconds while running. */
const RESCAN_MS = 3000;

export interface DecorClock {
  /** Advances the shared clock (ms) unless paused; returns the clock value. */
  tick(now: number, paused: boolean): number;
}
/** A clock that stands still while the decoration is paused, so motion resumes where it stopped. */
export function decorClock(start = 0): DecorClock {
  let last: number | null = null, value = start;
  return {
    tick(now, paused) {
      if (last !== null && !paused) value += Math.max(0, Math.min(1000, now - last));
      last = now;
      return value;
    },
  };
}

/** Whether an element belongs to the decoration (and not to a settings preview). */
export function isDecor(target: Element | null | undefined): boolean {
  return !!target?.closest?.(decorSelector) && !target.closest(previewSelector);
}

/** Pictures that move with the decoration (AnimatedPicture.tsx). Called with the shared clock right after each step, so
 * their change is drawn together with it and never needs a frame of its own; not called while the motion is paused. */
const followers = new Set<(now: number) => void>();
export function followDecor(step: (now: number) => void) { followers.add(step); return () => { followers.delete(step); }; }

export interface DecorThrottle {
  /** Stops stepping (paused decoration, see shell/useWallpaperPause.ts): the motion stands still until it is resumed. */
  setPaused(paused: boolean): void;
  /** Stops and hands the animations back to CSS. */
  stop(): void;
}

/** Starts stepping the decoration at `fps` (the background under the cards at `backgroundFps`). */
export function startDecorThrottle(fps = 24, root: Document = document, backgroundFps = 8): DecorThrottle {
  const clock = decorClock();
  const offsets = new WeakMap<Animation, number>();
  // Decoration animations being stepped, with "is background" (stepped at the lower rate).
  const tracked = new Map<Animation, boolean>();
  const every = Math.max(1, Math.round(fps / Math.max(1, backgroundFps)));
  let paused = false, stopped = false, steps = 0, lastScan = 0;
  let timer: ReturnType<typeof setInterval> | 0 = 0;
  const time = () => clock.tick(performance.now(), paused);
  const adopt = (animation: Animation, now: number) => {
    if (tracked.has(animation)) return;
    const target = (animation.effect as KeyframeEffect | null)?.target as Element | null | undefined;
    if (!isDecor(target)) return;
    // First sight: remember where CSS had it, measured against the shared clock, and take over its timing.
    if (!offsets.has(animation)) offsets.set(animation, (Number(animation.currentTime) || 0) - now);
    animation.pause();
    animation.currentTime = offsets.get(animation)! + now;
    tracked.set(animation, !!target!.closest(backgroundSelector));
  };
  const scan = (now: number) => {
    lastScan = performance.now();
    for (const animation of root.getAnimations()) adopt(animation, now);
  };
  const step = () => {
    const now = time();
    if (performance.now() - lastScan >= RESCAN_MS) scan(now);
    // Reading the state brings the styles up to date once (usually already done by the last frame); reading it between
    // the writes below would recalculate all styles for every animation. A cancelled animation (its element hidden or
    // removed) must not be written to: that would revive it as a frozen copy over the element's next animation.
    for (const animation of tracked.keys()) if (animation.playState === "idle") tracked.delete(animation);
    const background = ++steps % every === 0;
    for (const [animation, slow] of tracked) {
      if (slow && !background) continue;
      animation.currentTime = offsets.get(animation)! + now;
    }
    for (const follow of followers) follow(now);
  };
  const running = () => !stopped && !paused && !root.hidden;
  const sync = () => {
    if (running() && !timer) {
      // Resume without a jump: the clock only counts time while it runs.
      clock.tick(performance.now(), true);
      scan(time());
      step();
      timer = setInterval(step, Math.round(1000 / fps));
    } else if (!running() && timer) {
      clearInterval(timer);
      timer = 0;
    }
  };
  // New decoration (another theme, particles back after a pause) announces itself; it is taken over at once, also
  // while paused, so it never runs at the display's rate.
  const onStart = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || !isDecor(target)) return;
    const now = time();
    // With the subtree: the animation may be one of a pseudo-element (the wave of Tiefsee), which announces itself here.
    for (const animation of target.getAnimations({ subtree: true })) adopt(animation, now);
  };
  root.addEventListener("animationstart", onStart, true);
  root.addEventListener("visibilitychange", sync);
  scan(time());
  sync();
  return {
    setPaused(value) {
      if (paused === value) return;
      if (value) step();
      paused = value;
      sync();
    },
    stop() {
      stopped = true;
      sync();
      root.removeEventListener("animationstart", onStart, true);
      root.removeEventListener("visibilitychange", sync);
      for (const animation of tracked.keys()) { try { animation.play(); } catch { /* element gone */ } }
      tracked.clear();
    },
  };
}
