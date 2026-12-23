// A small moving picture on a card (the own Discord avatar as a GIF). In an <img> it runs at its own rate, and each of its
// frames made the browser draw the whole page again with the glass of every card: a GIF of 15 pictures a second cost about
// 45 % of a processor core, also with "Bewegung reduzieren", where nothing else moved (measured on the test PC). So its
// frames are drawn on a canvas in step with the theme's motion (decorThrottle.ts) and it stands still whenever that does:
// with reduced motion, while a game runs, on battery and while nobody is at the PC.
import { useEffect, useRef } from "react";
import { followDecor } from "./decorThrottle";

/** One picture of the animation and the time (ms from the start) until which it shows. */
export type Frame = { picture: ImageBitmap; until: number };
/** The most pixels kept for one animation (24 MB); a longer one stands still. */
const MAX_PIXELS = 6_000_000;

/** The frame to show at `now` ms; the animation starts over at its end. */
export function frameAt(frames: readonly { until: number }[], now: number) {
  const time = now % frames[frames.length - 1].until;
  const index = frames.findIndex((frame) => time < frame.until);
  return index < 0 ? frames.length - 1 : index;
}

async function decode(src: string): Promise<Frame[]> {
  const bytes = Uint8Array.from(atob(src.slice(src.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const decoder = new ImageDecoder({ data: bytes, type: "image/gif" });
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0, frames: Frame[] = [];
    let until = 0;
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      try {
        if (image.displayWidth * image.displayHeight * count > MAX_PIXELS) return [];
        // Browsers play a GIF frame without a usable length for a tenth of a second.
        const length = (image.duration ?? 0) / 1000;
        frames.push({ picture: await createImageBitmap(image), until: until += length >= 20 ? length : 100 });
      } finally { image.close(); }
    }
    return frames;
  } finally { decoder.close(); }
}
// The avatar shows again after every change of view: the last animation stays decoded.
let last: { src: string; frames: Promise<Frame[]> } | undefined;
const framesOf = (src: string) => (last?.src === src ? last : last = { src, frames: decode(src) }).frames;

function SteppedPicture({ src }: { src: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true, asked = false, shown = -1;
    let frames: Frame[] = [];
    const draw = (picture: CanvasImageSource, width: number, height: number) => {
      const element = canvas.current, context = element?.getContext("2d");
      if (!element || !context) return;
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
      else context.clearRect(0, 0, width, height);
      context.drawImage(picture, 0, 0);
    };
    // Until the motion runs: the first picture (drawImage draws the first frame of an animation).
    const first = new Image();
    first.onload = () => { if (live && shown < 0) draw(first, first.naturalWidth, first.naturalHeight); };
    first.src = src;
    const leave = followDecor((now) => {
      // A damaged animation keeps its first picture.
      if (!asked) { asked = true; void framesOf(src).then((all) => { if (live) frames = all; }).catch(() => undefined); }
      if (!frames.length) return;
      const index = frameAt(frames, now);
      if (index === shown) return;
      shown = index;
      const { picture } = frames[index];
      draw(picture, picture.width, picture.height);
    });
    return () => { live = false; leave(); };
  }, [src]);
  return <canvas ref={canvas} aria-hidden="true" />;
}

/** A decorative picture given as a data address; a GIF moves with the decoration. Browsers without a decoder for single
 * frames (older Safari) play it themselves as before. */
export function AnimatedPicture({ src }: { src: string }) {
  return src.startsWith("data:image/gif") && typeof ImageDecoder !== "undefined"
    ? <SteppedPicture src={src} /> : <img src={src} alt="" draggable={false} />;
}
