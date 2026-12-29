// The desk in small: two or three screens beside or above each other, the one that is meant filled. Drawn like every other
// symbol of the app (24 × 24, one line).
import type { CaptureScreen } from "./captureTypes";

export function ScreensGlyph({ screens, screen }: { screens: readonly CaptureScreen[]; screen: CaptureScreen }) {
  const all = screens.filter(({ place }) => place !== "deck"), upright = all.some(({ place }) => place === "top"), count = all.length;
  const gap = count > 2 ? 1.6 : 2.2, long = (21 - gap * (count - 1)) / count, cross = upright ? 13.5 : count > 2 ? 8.4 : 8.8;
  return <svg className="lucide" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {all.map((one, i) => {
      const from = 1.5 + i * (long + gap), side = (24 - cross) / 2, chosen = one.monitor === screen.monitor;
      return <rect key={one.monitor} x={upright ? side : from} y={upright ? from : side} width={upright ? cross : long} height={upright ? long : cross} rx={1.6} fill={chosen ? "currentColor" : "none"} data-chosen={chosen || undefined} />;
    })}
  </svg>;
}
