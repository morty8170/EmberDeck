// A cover (or a game's artwork) read once, small, for everything that takes a colour from it: the automatic accent and the
// visualizers (Wallpaper.tsx useImageColor), the media page, card and window (media/coverTones.ts). It tells four things apart:
// no picture, one that is still being read, one whose pixels nobody may read, and one that was read – also when it has no
// colour at all (black and white: `spot` is null).
import { useEffect, useState } from "react";
import { dominantColor } from "./themes";

export interface CoverSample {
  state: "read";
  /** Its most colourful bright spot; null: it has none. */
  spot: string | null;
  /** Width by height. */
  ratio: number;
  /** SIDE × SIDE pixels, RGBA. */
  pixels: Uint8ClampedArray;
}
export type Cover = CoverSample | { state: "none" | "reading" | "closed" };
export const SIDE = 48;
const none: Cover = { state: "none" }, reading: Cover = { state: "reading" }, closed: Cover = { state: "closed" };

/** The last ones, so that every place showing the title shares one reading. */
const KEEP = 8;
const kept = new Map<string, Promise<Cover>>(), known = new Map<string, Cover>();
/** For tests: nothing was read yet. */
export const forgetCovers = () => { kept.clear(); known.clear(); };

const read = (src: string) => new Promise<Cover>((done) => {
  const image = new Image();
  image.onload = () => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = SIDE;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return done(closed);
    try {
      context.drawImage(image, 0, 0, SIDE, SIDE);
      const pixels = context.getImageData(0, 0, SIDE, SIDE).data;
      done({ state: "read", spot: dominantColor(pixels), ratio: image.naturalWidth / (image.naturalHeight || 1) || 1, pixels });
    } catch { done(closed); }
  };
  image.onerror = () => done(closed);
  // Album covers come from the host's cover store, which allows the dashboard to read their pixels (CORS).
  if (src.startsWith("https://cover.emberdeck.local/")) image.crossOrigin = "anonymous";
  image.src = src;
});
export function readCover(src: string): Promise<Cover> {
  const before = kept.get(src);
  if (before) return before;
  const now = read(src).then((cover) => {
    // One that failed (the PC was away for a moment) is read again the next time it is asked for.
    if (cover.state === "read") known.set(src, cover); else kept.delete(src);
    return cover;
  });
  kept.set(src, now);
  for (const old of [...kept.keys()].slice(0, -KEEP)) { kept.delete(old); known.delete(old); }
  return now;
}

/** The cover at `src`. While the next one is read, the one before stays, so nothing flickers between two titles. */
export function useCover(src: string | null | undefined): Cover {
  const [shown, setShown] = useState<Cover>(() => (src && known.get(src)) || reading);
  useEffect(() => {
    if (!src) { setShown(reading); return; }
    let live = true;
    void readCover(src).then((cover) => { if (live) setShown(cover); });
    return () => { live = false; };
  }, [src]);
  return src ? known.get(src) ?? shown : none;
}
