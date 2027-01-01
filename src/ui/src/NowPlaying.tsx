// Music: the live frequency bars, and the audio island at the top of the views without a player of their own (tap to open a
// compact player, like a Dynamic Island). The media page and its parts are in media/.
// Everything shows only real Windows media data; the bars come from the host's loopback analysis.
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Music2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { call, nativeAvailable, onLinkReady, subscribe } from "./bridge";
import { hostRole } from "./transport";
import { barLevels, curveBox, leveller, spectrumPath, type VisualizerStyle } from "./bars";
import { useDeckActions, useSnapshot } from "./DeckContext";
import { isApp } from "./musicApps";
import { onPageVisibility, pageVisibleNow } from "./lease";
import { useAccentOnBlack } from "./media/coverTones";
import type { Media } from "./types";
import type { MediaAction } from "./commands";
import { t } from "./i18n";
import { StillPreviewContext } from "./widgetContext";
import { formatClock as clock, gameRunning, PlaybackTimes, usePlaybackPosition, usePlaybackSteps } from "./playbackTime";

/* ---------------- live bands, shared by every visualizer ---------------- */
let users = 0, renewTimer = 0, silenceTimer = 0;
let unsubscribe: (() => void) | null = null;
let renewingWithSessions = false;
const listeners = new Set<(bands: number[]) => void>(), levelled = leveller();
const emit = (bands: number[]) => { const even = bands.length ? levelled(bands, performance.now()) : bands; listeners.forEach((listener) => listener(even)); };
// The host stops by itself 10 s after the last request: a failed renewal needs no handling (the next follows in 4 s).
// Hidden (minimised, behind another app on a phone) nobody sees the bars: not asked for, and at once again when they show.
const renew = () => { if (pageVisibleNow()) void call("audio.spectrum", { enabled: true }).catch(() => undefined); };
let unwatch: (() => void) | null = null;
function acquire() {
  // On a phone or tablet a new session on the PC knows no spectrum yet: asked for at once while bars are shown.
  if (!renewingWithSessions && hostRole() === "remote") { renewingWithSessions = true; onLinkReady(() => { if (users > 0) renew(); }); }
  if (users++ > 0 || !nativeAvailable()) return;
  renew(); renewTimer = window.setInterval(renew, 4000); unwatch = onPageVisibility((visible) => { if (visible) renew(); });
  unsubscribe = subscribe("spectrum", (bands) => {
    emit(bands);
    // Windows sends no loopback data during silence: let the bars fall.
    window.clearTimeout(silenceTimer); silenceTimer = window.setTimeout(() => emit([]), 300);
  });
}
function release() {
  if (--users > 0 || !nativeAvailable()) return;
  window.clearInterval(renewTimer); window.clearTimeout(silenceTimer); unsubscribe?.(); unsubscribe = null; unwatch?.(); unwatch = null;
  // A failed stop is harmless: without renewals the host stops by itself after 10 s.
  void call("audio.spectrum", { enabled: false }).catch(() => undefined);
}
/** Paints the live bands while `live`: at most once per frame (the host sends about 20 sets a second), and flat at the
 *  start, while silent and when it ends. The visualizers write straight to their elements instead of re-rendering the
 *  page for every set. */
export function useBands(live: boolean, paint: (bands: number[]) => void, deps: unknown[]) {
  useEffect(() => {
    paint([]);
    if (!live) return;
    let frame = 0, latest: number[] = [];
    const listener = (bands: number[]) => {
      latest = bands;
      if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; paint(latest); });
    };
    acquire(); listeners.add(listener);
    return () => { listeners.delete(listener); release(); window.cancelAnimationFrame(frame); paint([]); };
    // `paint` belongs to the same render as `deps`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ...deps]);
}

/** How fast a level rises and falls (ms to about two thirds of the way); screens with more than about 80 frames a second leave some out;
 * beside a game there is no glide, and a new picture at most so often. */
const RISE = 45, SINK = 130, FRAME = 11, GAME_MS = 95;
const SILENT: readonly number[] = Array(24).fill(0);
/** Paints the live bands as levels that glide from one set to the next, on every device alike, for a shape that is drawn anew as a whole
 * (media/RingMusic.tsx). They sink to rest when `live` ends; at rest and while the page is hidden nothing runs. */
export function useGlide(live: boolean, paint: (levels: readonly number[]) => void, deps: unknown[]) {
  const shown = useRef(SILENT);
  useEffect(() => {
    let to = SILENT, frame = 0, last = 0, painted = 0;
    const show = (levels: readonly number[]) => { shown.current = levels; paint(levels); };
    const step = (time: number) => {
      const since = last ? time - last : 16;
      if (since < FRAME) { frame = window.requestAnimationFrame(step); return; }
      last = time;
      const up = 1 - Math.exp(-since / RISE), down = 1 - Math.exp(-since / SINK);
      let moves = false;
      show(shown.current.map((level, i) => { const by = to[i]! - level; if (Math.abs(by) < .004) return to[i]!; moves = true; return level + by * (by > 0 ? up : down); }));
      frame = moves ? window.requestAnimationFrame(step) : 0;
      if (!moves) last = 0;
    };
    const go = (next: readonly number[]) => {
      to = next;
      if (gameRunning()) {
        const now = performance.now();
        if (next !== SILENT && now - painted < GAME_MS) return;
        painted = now;
        window.cancelAnimationFrame(frame);
        frame = last = 0;
        show(next);
      } else if (!frame && to.some((level, i) => level !== shown.current[i])) frame = window.requestAnimationFrame(step);
    };
    paint(shown.current);
    if (!live) { go(SILENT); return () => window.cancelAnimationFrame(frame); }
    const listener = (bands: number[]) => go(bands.length ? bands : SILENT);
    acquire(); listeners.add(listener);
    return () => { listeners.delete(listener); release(); window.cancelAnimationFrame(frame); };
    // `paint` belongs to the same render as `deps`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, ...deps]);
}

/** Live frequency bars while `live`; `count` groups the 24 bands, `steps` lights whole LED segments ("blocks"). React
 *  renders the bars once; only a height that changed is written. Flat while silent or not live. */
export function Bars({ live, count, steps, className = "" }: { live: boolean; count: number; steps?: number; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const shown = useRef<string[]>([]);
  useBands(live, (bands) => {
    const bars = root.current?.children;
    barLevels(bands, count, steps).forEach((level, i) => {
      const bar = bars?.[i] as HTMLElement | undefined;
      // A flat paint (start, silence, end) always writes: the bars may be new elements after a change of count or style.
      if ((bands.length && shown.current[i] === level) || !bar) return;
      shown.current[i] = level; bar.style.setProperty("--v", level);
    });
  }, [count, steps]);
  return <span ref={root} className={`eq-bars ${className}`} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}
  </span>;
}

// Chromium (the panel) animates a path's shape between two sets; elsewhere the shape simply follows the bands.
const cssPath = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("d", "path('M0 0')");

/** The line or the mirrored wave through the live bands, drawn in one SVG path. */
function Curve({ live, kind, count, className }: { live: boolean; kind: "line" | "wave"; count: number; className: string }) {
  const path = useRef<SVGPathElement>(null);
  const shown = useRef("");
  useBands(live, (bands) => {
    const d = spectrumPath(bands, kind, count);
    if ((bands.length && d === shown.current) || !path.current) return;
    shown.current = d;
    path.current.setAttribute("d", d);
    if (cssPath) path.current.style.setProperty("d", `path("${d}")`);
  }, [kind, count]);
  return <span className={`eq-curve eq-${kind} ${className}`} aria-hidden="true">
    <svg viewBox={`0 0 ${curveBox.width} ${curveBox.height}`} preserveAspectRatio="none" focusable="false"><path ref={path} /></svg>
  </span>;
}

/** A music visualizer in one of the styles (setting "Visualizer" of the media page and the media widget). */
export function Visualizer({ live, style, count = 24, className = "" }: { live: boolean; style: VisualizerStyle; count?: number; className?: string }) {
  if (style === "line" || style === "wave") return <Curve live={live} kind={style} count={count} className={className} />;
  return <Bars live={live} count={count} steps={style === "blocks" ? 10 : undefined} className={`${style === "blocks" ? "eq-blocks " : ""}${className}`} />;
}
/* ---------------- shared player state ---------------- */
/** Name of the playing app: the host's catalogue name first (Apple Music, Amazon Music …), else from the app id. */
export const appLabel = (source?: string, appName?: string | null) => appName ? t(appName) : !source ? "" : /spotify/i.test(source) ? "Spotify" : /zunemusic|microsoft\.media\.player/i.test(source) ? t("Medienwiedergabe")
  // (Firefox calls itself by 16 hexadecimal digits, made from the folder it is in.)
  : /chrome|msedge|firefox|opera|brave|^[\dA-F]{16}$/i.test(source) ? t("Browser") : source.replace(/\.exe$/i, "").split(/[!\\._]/).filter(Boolean).at(-1) ?? source;
function useControl(source: string | undefined) {
  const { run } = useDeckActions();
  return (action: MediaAction, extra: { position?: number } = {}) => void run("media.control", { action, ...extra, source });
}
/** Seconds the timeline keys jump: arrows 5 s, Page Up/Down 30 s; Home and End go to the start and the end. */
export const timelineKeySteps: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -30, PageUp: 30 };
export function Timeline({ media, seekable }: { media: Media; seekable: boolean }) {
  const position = usePlaybackPosition(media);
  const duration = media.duration ?? 0;
  const control = useControl(media.source);
  const bar = useRef<HTMLDivElement>(null), gone = useRef<HTMLElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  usePlaybackSteps(media, () => bar.current?.clientWidth ?? 0, (seconds) => { if (gone.current) gone.current.style.width = `${(seconds / duration) * 100}%`; }, drag !== null);
  // A pull is for this title of this player (as on the record, media/Disc.tsx).
  useLayoutEffect(() => setDrag(null), [media.title, media.source, !duration, seekable]);
  if (!duration) return null;
  const seek = (to: number) => control("seek", { position: Math.min(Math.max(0, duration - 1), Math.max(0, to)) });
  const shown = Math.min(duration, drag ?? position);
  const at = (x: number) => { const r = bar.current!.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / (r.width || 1))) * duration; };
  return <div className="np-timeline">
    <div ref={bar} className={`np-track ${seekable ? "seekable" : ""}`} role="slider" aria-label={t("Position im Titel")} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(shown)}
      aria-valuetext={`${clock(shown)} / ${clock(duration)}`} aria-disabled={!seekable || undefined} tabIndex={seekable ? 0 : -1}
      onKeyDown={(e) => {
        if (!seekable) return;
        const by = timelineKeySteps[e.key];
        if (by !== undefined) { e.preventDefault(); seek(position + by); }
        else if (e.key === "Home") { e.preventDefault(); seek(0); }
        else if (e.key === "End") { e.preventDefault(); seek(duration); }
      }}
      // A gesture the system takes over (or a lost capture) leaves the bar at the real position instead of the finger's.
      onPointerCancel={() => setDrag(null)}
      onLostPointerCapture={() => setDrag(null)}
      onPointerDown={(e) => { if (!seekable || e.button > 0) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDrag(at(e.clientX)); }}
      onPointerMove={(e) => { if (drag !== null) setDrag(at(e.clientX)); }}
      onPointerUp={(e) => { if (drag === null) return; control("seek", { position: at(e.clientX) }); setDrag(null); }}>
      <i ref={gone} style={{ width: `${(shown / duration) * 100}%` }} />
    </div>
    <PlaybackTimes position={shown} duration={duration} />
  </div>;
}

/* ---------------- music apps ---------------- */
export type MusicApp = { id: string; name: string; icon?: string | null; running: boolean };
/** Icon of the app that is playing (Spotify, Apple Music, VLC …) from the installed music apps; a note otherwise. */
export function MediaAppIcon({ size = 24 }: { size?: number }) {
  const { run } = useDeckActions();
  const source = useSnapshot((s) => (s.media?.available ? s.media.source : s.mediaLast?.source) ?? "");
  const [icon, setIcon] = useState<string | null>(null);
  const still = useContext(StillPreviewContext);
  useEffect(() => {
    let live = true;
    if (still || !source) { setIcon(null); return; }
    void run("media.apps").then((apps) => {
      if (!live) return;
      setIcon((apps ?? []).find((app) => isApp(app, source))?.icon ?? null);
    });
    return () => { live = false; };
  }, [source, run, still]);
  return icon ? <img className="app-logo" src={icon} alt="" width={size} height={size} draggable={false} /> : <Music2 size={size} />;
}

/* ---------------- audio island ---------------- */
/**
 * A small pill at the top centre while something plays or is paused: cover and live bars. A tap opens
 * a compact player (previous, play/pause, next, position); it closes again on a tap outside or after
 * a while without touching it.
 *
 * It lies in a row kept free above the cards of a Start page (design/details.css). Without media, and while the page is
 * edited, an empty slot keeps that row, so the cards never move when music starts, ends or changes its source. App shows
 * neither where no island can appear (switched off, a page with a media widget, Media, Standby …): no row there.
 */
export function MediaIsland({ slot = false }: { slot?: boolean }) {
  const raw = useSnapshot((s) => s.media);
  const media = raw?.available ? raw : undefined;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const idle = useRef(0);
  // Live bars with "Bewegung reduzieren" too, like the media page.
  const live = !!media?.playing, tone = useAccentOnBlack(media?.cover);
  const control = useControl(media?.source);
  const touch = () => { window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setOpen(false), 9000); };
  useEffect(() => {
    if (!open) return;
    touch();
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); window.clearTimeout(idle.current); };
  }, [open]);
  useEffect(() => { if (!media) setOpen(false); }, [media]);
  if (!media || slot) return <span className="media-island-slot" hidden aria-hidden="true" />;
  const can = media.controls;
  return <div ref={root} className={`media-island ${open ? "open" : ""} ${media.playing ? "playing" : ""}`} data-tone={tone ? "" : undefined} style={tone ?? undefined} onPointerDown={touch}>
    {!open ? <button className="mi-pill" aria-label={t("{title}: Player öffnen", { title: media.title ?? t("Wiedergabe") })} onClick={() => setOpen(true)}>
      <span className="mi-cover">{media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={22} />}</span>
      {media.playing ? <Bars live={live} count={5} className="mi-bars" /> : <Pause size={22} className="mi-paused" />}
    </button> : <div className="mi-player" role="region" aria-label={t("Wiedergabe")}>
      <span className="mi-cover big">{media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={30} />}</span>
      <div className="mi-text"><strong>{media.title || t("Wiedergabe")}</strong><span>{media.artist || appLabel(media.source, media.appName)}</span><Timeline media={media} seekable={!!can?.seek} /></div>
      <div className="mi-controls">
        <button aria-label={t("Vorheriger Titel")} disabled={!can?.previous} onClick={() => control("previous")}><SkipBack size={28} fill="currentColor" /></button>
        <button className="mi-play" aria-label={media.playing ? t("Pause") : t("Abspielen")} disabled={!can?.play} onClick={() => control("toggle")}>
          {media.playing ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}</button>
        <button aria-label={t("Nächster Titel")} disabled={!can?.next} onClick={() => control("next")}><SkipForward size={28} fill="currentColor" /></button>
      </div>
    </div>}
  </div>;
}
