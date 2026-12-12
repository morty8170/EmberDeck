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
  // Two layers cross-fade: the current one on top, the previous one below.
  return <>{urls.map((url, i) => (i === index || i === (index - 1 + urls.length) % urls.length) &&
    <img key={url} className={`wall-media ${i === index ? "current" : "previous"}`} src={url} alt="" draggable={false} />)}</>;
}

function Media({ media, paused }: { media: BackgroundMedia; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [media]);
  useEffect(() => { const v = video.current; if (!v) return; if (paused) v.pause(); else void v.play().catch(() => undefined); }, [paused, media]);
  if (failed) return null;
  if (media.type === "folder") return <Slideshow seconds={media.seconds} paused={paused} />;
  const isVideo = media.type === "video" || (media.type === "wallpaper" && media.kind === "video");
  if (isVideo) return <video ref={video} className="wall-media current" src={media.url} autoPlay={!paused} muted loop playsInline onError={() => setFailed(true)} />;
  // Wallpaper Engine web wallpapers run sandboxed: own origin, no access to EmberDeck or the host bridge.
  if (media.type === "wallpaper" && media.kind === "web")
    // allow-same-origin gives the wallpaper its own origin (wallpaper.emberdeck.local) for its storage; it stays cross-origin to EmberDeck.
    return <iframe className="wall-media current wall-frame" src={media.url} sandbox="allow-scripts allow-same-origin" tabIndex={-1} aria-hidden="true" title={t("Hintergrund")} />;
  return <img className="wall-media current" src={media.url} alt="" draggable={false} onError={() => setFailed(true)} />;
}

export function Wallpaper({ values, paused, cover, scheme }: { values: ThemeValues; paused: boolean; cover?: string | null; scheme: Scheme }) {
  return <>
    <BackgroundArt id={values.background} scheme={scheme} />
    {cover ? <img className="wall-media current wall-cover" src={cover} alt="" draggable={false} />
      : values.backgroundMedia && <Media media={values.backgroundMedia} paused={paused} />}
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
