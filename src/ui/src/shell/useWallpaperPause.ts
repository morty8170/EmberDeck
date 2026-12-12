import { useEffect, useEffectEvent, useRef } from "react";
import { startDecorThrottle, type DecorThrottle } from "../decorThrottle";
import { useDecorAutoPause } from "../featureHooks";
import type { Mode } from "../types";

/** Whether the theme's motion stands still, and its clock. Background motion is CSS animation stepped at 24 frames per
 * second (decorThrottle.ts): at the display's rate every frame repainted and re-blurred the whole dashboard behind the
 * glass cards (measured with 0.23 on a 3440 × 1440 window: renderer ~75 % and GPU ~75 % of a core; stepped ~18 % each).
 * Paused while gaming, in standby, while a game runs and with reduced motion, and by itself on battery and after a few
 * minutes without input at the PC (useDecorAutoPause); while paused or hidden the stepping stops completely. */
export function useWallpaperPause(mode: Mode, gameRunning: boolean, reducedMotion: boolean) {
  const decorAutoPause = useDecorAutoPause();
  const paused = mode === "gaming" || mode === "standby" || gameRunning || reducedMotion || decorAutoPause;
  const decorThrottle = useRef<DecorThrottle | null>(null);
  const pausedNow = useEffectEvent(() => paused);
  useEffect(() => {
    const throttle = startDecorThrottle(24);
    throttle.setPaused(pausedNow());
    decorThrottle.current = throttle;
    return () => { decorThrottle.current = null; throttle.stop(); };
  }, []);
  useEffect(() => { decorThrottle.current?.setPaused(paused); }, [paused]);
  return paused;
}
