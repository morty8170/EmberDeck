// Calm frame rate for the theme's ambient motion (wallpaper scene, particles, mascot, logo).
//
// Every running animation behind the glass cards makes the browser paint and blur the whole dashboard again. At the
// display's rate (60–144 Hz) that cost about one and a half CPU cores on the test PC (measured with 0.23: renderer and
// GPU process at ~75 % each; with the animations stepped 20 times a second ~18 %). The motion is slow (breathing,
// drifting, bobbing), so ~24 steps per second look the same. The keyframes stay untouched: the CSS animations are
// paused and their time is moved forward by hand, so CSS still decides what moves and how.

/** Elements whose animations are ambient decoration (never controls, touch feedback or progress). */
export const decorSelector = ".dashboard-wallpaper, .particles, .theme-front, .theme-logo";
/** Previews in the settings keep playing at the display's rate. */
const previewSelector = ".particle-preview, .preset-preview, .theme-preview";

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

/** Starts stepping the decoration at `fps`; returns a function that stops and hands the animations back to CSS. */
export function startDecorThrottle(fps = 24, root: Document = document): () => void {
  const clock = decorClock();
  const seen = new WeakMap<Animation, number>();
  const handled = new Set<Animation>();
  const step = () => {
    if (root.hidden) return;
    const app = root.querySelector(".app");
    // Paused by the app (gaming, standby, a running game) or by the person (less motion): time stands still.
    const paused = !!app && (app.classList.contains("fx-paused") || app.classList.contains("reduce-motion"));
    const now = clock.tick(performance.now(), paused);
    for (const animation of root.getAnimations()) {
      const target = (animation.effect as KeyframeEffect | null)?.target as Element | null | undefined;
      if (!isDecor(target)) continue;
      if (!seen.has(animation)) {
        // First sight: remember where CSS had it, measured against the shared clock.
        seen.set(animation, (Number(animation.currentTime) || 0) - now);
        animation.pause();
        handled.add(animation);
      }
      animation.currentTime = seen.get(animation)! + now;
    }
    for (const animation of handled) if (animation.playState === "idle") handled.delete(animation);
  };
  step();
  const timer = window.setInterval(step, Math.round(1000 / fps));
  return () => {
    window.clearInterval(timer);
    for (const animation of handled) { try { animation.play(); } catch { /* element gone */ } }
    handled.clear();
  };
}
