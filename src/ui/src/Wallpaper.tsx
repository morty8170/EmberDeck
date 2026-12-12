// The dashboard background: a drawn motif, or the user's own picture, video, slideshow or Wallpaper Engine item.
// The motif always stays underneath, so a missing file falls back to it instead of a black screen.
import { useEffect, useRef, useState } from "react";
import { BackgroundArt } from "./Backgrounds";
import { useDeckActions } from "./DeckContext";
import { dominantColor } from "./themes";
import type { BackgroundMedia, Scheme, ThemeValues } from "./types";
import { t } from "./i18n";

function Slideshow({ seconds, paused }: { seconds: number; paused: boolean }) {
  const { run } = useDeckActions();
  const [urls, setUrls] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  useEffect(() => { void run<string[]>("background.folder").then((list) => setUrls(Array.isArray(list) ? list : [])); }, [run]);
  useEffect(() => {
    if (paused || urls.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % urls.length), seconds * 1000);
    return () => window.clearInterval(timer);
  }, [urls.length, seconds, paused]);
  if (!urls.length) return null;
  // Two layers cross-fade: the current one on top, the previous one below. A picture that cannot be loaded (deleted,
  // unreadable) leaves the show instead of staying empty.
  const drop = (url: string) => { setUrls((list) => list.filter((u) => u !== url)); setIndex(0); };
  return <>{urls.map((url, i) => (i === index || i === (index - 1 + urls.length) % urls.length) &&
    <img key={url} className={`wall-media ${i === index ? "current" : "previous"}`} src={url} alt="" draggable={false} onError={() => drop(url)} />)}</>;
}

/** Identity of a slideshow: the chosen folder (its name; the host keeps one folder, so a new choice has a new name). */
export const slideshowKey = (media: { name: string }) => `folder:${media.name}`;

/** An animated picture (GIF) keeps playing in an <img>; while the motion is paused its first frame stands still on a
 * canvas instead (drawImage draws the first frame of an animation). */
export const isAnimatedPicture = (url: string) => /\.gif($|[?#])/i.test(url);
function StillPicture({ url, onError }: { url: string; onError: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    const image = new Image();
    image.onload = () => {
      const c = canvas.current; const context = c?.getContext("2d");
      if (!live || !c || !context) return;
      c.width = image.naturalWidth; c.height = image.naturalHeight;
      context.drawImage(image, 0, 0);
    };
    image.onerror = () => { if (live) onError(); };
    image.src = url;
    return () => { live = false; };
  }, [url, onError]);
  return <canvas ref={canvas} className="wall-media current" aria-hidden="true" />;
}

// Preview pictures of Wallpaper Engine items (from "wallpaper.list"), asked once per session.
const previews = new Map<string, Promise<string | null>>();
function useWallpaperPreview(id: string, active: boolean) {
  const { run } = useDeckActions();
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    if (!previews.has(id)) previews.set(id, run<{ items?: { id: string; preview: string | null }[] }>("wallpaper.list")
      .then((list) => list?.items?.find((item) => item.id === id)?.preview ?? null).catch(() => null));
    void previews.get(id)!.then((url) => { if (live) setPreview(url); });
    return () => { live = false; };
  }, [id, active, run]);
  return active ? preview : null;
}

function Media({ media, paused, hidden }: { media: BackgroundMedia; paused: boolean; hidden: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const fail = useRef(() => setFailed(true)).current;
  useEffect(() => setFailed(false), [media]);
  const still = paused || hidden;
  // play() is refused when a pause or a new source interrupts it: nothing to do, this effect runs again on the next change.
  useEffect(() => { const v = video.current; if (!v) return; if (still) v.pause(); else void v.play().catch(() => undefined); }, [still, media]);
  const web = media.type === "wallpaper" && media.kind === "web";
  const preview = useWallpaperPreview(media.type === "wallpaper" ? media.id : "", web && paused);
  if (failed) return null;
  // A newly chosen folder starts a new show (its pictures are read again); until 0.25 the old file names were kept.
  if (media.type === "folder") return <Slideshow key={slideshowKey(media)} seconds={media.seconds} paused={still} />;
  const isVideo = media.type === "video" || (media.type === "wallpaper" && media.kind === "video");
  if (isVideo) return <video ref={video} className="wall-media current" src={media.url} autoPlay={!still} muted loop playsInline onError={() => setFailed(true)} />;
  // Wallpaper Engine web wallpapers run sandboxed: own origin, no access to EmberDeck or the host bridge. Paused (a game,
  // standby, less motion) the page is closed and its preview picture shown, so it costs nothing while a game runs;
  // without a preview the drawn motif underneath shows. It starts again afterwards.
  if (web) {
    if (paused) return preview ? <img className="wall-media current" src={preview} alt="" draggable={false} /> : null;
    // allow-same-origin gives the wallpaper its own origin (wallpaper.emberdeck.local) for its storage; it stays cross-origin to EmberDeck.
    return <iframe className="wall-media current wall-frame" src={media.url} sandbox="allow-scripts allow-same-origin" tabIndex={-1} aria-hidden="true" title={t("Hintergrund")} />;
  }
  if (paused && isAnimatedPicture(media.url)) return <StillPicture url={media.url} onError={fail} />;
  return <img className="wall-media current" src={media.url} alt="" draggable={false} onError={() => setFailed(true)} />;
}

export function Wallpaper({ values, paused, hidden = false, cover, scheme }: { values: ThemeValues; paused: boolean; hidden?: boolean; cover?: string | null; scheme: Scheme }) {
  return <>
    <BackgroundArt id={values.background} scheme={scheme} />
    {cover ? <img className="wall-media current wall-cover" src={cover} alt="" draggable={false} />
      : values.backgroundMedia && <Media media={values.backgroundMedia} paused={paused} hidden={hidden} />}
  </>;
}

/** Dominant colour of an image (data URI or EmberDeck host), for the automatic accent. */
export function useImageColor(src: string | null | undefined) {
  const [color, setColor] = useState<string | null>(null);
  useEffect(() => {
    if (!src) { setColor(null); return; }
    let live = true;
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas"); canvas.width = 48; canvas.height = 48;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context || !live) return;
      context.drawImage(image, 0, 0, 48, 48);
      try { setColor(dominantColor(context.getImageData(0, 0, 48, 48).data)); } catch { setColor(null); }
    };
    image.onerror = () => { if (live) setColor(null); };
    // Album covers come from the host's cover store, which allows the dashboard to read their pixels (CORS).
    if (src.startsWith("https://cover.emberdeck.local/")) image.crossOrigin = "anonymous";
    image.src = src;
    return () => { live = false; };
  }, [src]);
  return color;
}
