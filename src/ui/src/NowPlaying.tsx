// Music: the live frequency bars, the media page (song in the foreground) and the audio island at the
// top of the other views (tap to open a compact player, like a Dynamic Island).
// Everything shows only real Windows media data; the bars come from the host's loopback analysis.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronRight, Headphones, ListMusic, LoaderCircle, Music2, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { SleepTimerButton } from "./SleepTimer";
import { SpotifyConnectHint, SpotifyHeart, SpotifyLibrary, useSpotifyConnected } from "./Spotify";
import { call, nativeAvailable, subscribe } from "./bridge";
import { barLevels } from "./bars";
import { useDeck } from "./DeckContext";
import { GlassSurface } from "./GlassSurface";
import { AudioDevices } from "./widgets";
import { useImageColor } from "./Wallpaper";
import { MediaSources } from "./MediaSources";
import type { Media } from "./types";
import { t } from "./i18n";

/* ---------------- live bands, shared by every visualizer ---------------- */
let users = 0, renewTimer = 0, silenceTimer = 0;
let unsubscribe: (() => void) | null = null;
const listeners = new Set<(bands: number[]) => void>();
const emit = (bands: number[]) => listeners.forEach((listener) => listener(bands));
function acquire() {
  if (users++ > 0 || !nativeAvailable()) return;
  // The host stops by itself 10 s after the last request.
  const renew = () => void call("audio.spectrum", { enabled: true }).catch(() => undefined);
  renew(); renewTimer = window.setInterval(renew, 4000);
  unsubscribe = subscribe<number[]>("spectrum", (bands) => {
    emit(bands);
    // Windows sends no loopback data during silence: let the bars fall.
    window.clearTimeout(silenceTimer); silenceTimer = window.setTimeout(() => emit([]), 300);
  });
}
function release() {
  if (--users > 0 || !nativeAvailable()) return;
  window.clearInterval(renewTimer); window.clearTimeout(silenceTimer); unsubscribe?.(); unsubscribe = null;
  void call("audio.spectrum", { enabled: false }).catch(() => undefined);
}
/** Live frequency bars while `live`; `count` groups the 24 bands. React renders the bars once: the bands (about 20 a
 *  second) are written straight to the bars, at most once per frame and only where a height changed, instead of
 *  re-rendering the whole media page for every set. Flat while silent or not live. */
export function Bars({ live, count, className = "" }: { live: boolean; count: number; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bars = Array.from(root.current?.children ?? []) as HTMLElement[];
    const shown: string[] = [];
    const paint = (bands: number[]) => barLevels(bands, count).forEach((level, i) => {
      if (shown[i] === level || !bars[i]) return;
      shown[i] = level; bars[i].style.setProperty("--v", level);
    });
    paint([]);
    if (!live) return;
    let frame = 0, latest: number[] = [];
    const listener = (bands: number[]) => {
      latest = bands;
      if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; paint(latest); });
    };
    acquire(); listeners.add(listener);
    return () => { listeners.delete(listener); release(); window.cancelAnimationFrame(frame); paint([]); };
  }, [live, count]);
  return <span ref={root} className={`eq-bars ${className}`} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}
  </span>;
}

/* ---------------- shared player state ---------------- */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
/** Name of the playing app: the host's catalogue name first (Apple Music, Amazon Music …), else from the app id. */
export const appLabel = (source?: string, appName?: string | null) => appName ? t(appName) : !source ? "" : /spotify/i.test(source) ? "Spotify" : /zunemusic|microsoft\.media\.player/i.test(source) ? t("Medienwiedergabe")
  : /chrome|msedge|firefox|opera|brave/i.test(source) ? t("Browser") : source.replace(/\.exe$/i, "").split(/[!\\._]/).filter(Boolean).at(-1) ?? source;
/** Position that keeps running between the player's reports. */
function usePosition(media: Media | undefined) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!media?.playing) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [media?.playing]);
  if (!media?.duration) return { position: 0, duration: 0 };
  const elapsed = media.playing && media.positionAt ? (Date.now() - media.positionAt) / 1000 : 0;
  return { position: Math.min(media.duration, (media.position ?? 0) + elapsed), duration: media.duration };
}
function useControl() {
  const { run } = useDeck();
  return (action: string, extra: Record<string, unknown> = {}) => void run("media.control", { action, ...extra });
}
function Timeline({ media, seekable }: { media: Media; seekable: boolean }) {
  const { position, duration } = usePosition(media);
  const control = useControl();
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  if (!duration) return null;
  const step = (by: number) => control("seek", { position: Math.min(duration, Math.max(0, position + by)) });
  const shown = drag ?? position;
  const at = (x: number) => { const r = bar.current!.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)) * duration; };
  return <div className="np-timeline">
    <div ref={bar} className={`np-track ${seekable ? "seekable" : ""}`} role="slider" aria-label={t("Position im Titel")} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(shown)}
      aria-valuetext={`${clock(shown)} / ${clock(duration)}`} tabIndex={seekable ? 0 : -1}
      onKeyDown={(e) => {
        if (!seekable) return;
        const keys: Record<string, () => void> = { ArrowLeft: () => step(-5), ArrowDown: () => step(-5), ArrowRight: () => step(5), ArrowUp: () => step(5), Home: () => control("seek", { position: 0 }), End: () => control("seek", { position: Math.max(0, duration - 1) }) };
        if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
      }}
      onPointerCancel={() => setDrag(null)}
      onPointerDown={(e) => { if (!seekable) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag(at(e.clientX)); }}
      onPointerMove={(e) => { if (drag !== null) setDrag(at(e.clientX)); }}
      onPointerUp={(e) => { if (drag === null) return; control("seek", { position: at(e.clientX) }); setDrag(null); }}>
      <i style={{ width: `${(shown / duration) * 100}%` }} />
    </div>
    <span>{clock(shown)}</span><span>-{clock(Math.max(0, duration - shown))}</span>
  </div>;
}

/* ---------------- media page ---------------- */
type MusicApp = { id: string; name: string; icon?: string | null; running: boolean };
/** Icon of the app that is playing (Spotify, Apple Music, VLC …) from the installed music apps; a note otherwise. */
export function MediaAppIcon({ size = 24 }: { size?: number }) {
  const { snapshot, run } = useDeck();
  const source = (snapshot.media?.available ? snapshot.media.source : snapshot.mediaLast?.source) ?? "";
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const key = source.toLowerCase();
    if (!key) { setIcon(null); return; }
    void run<{ id: string; name: string; icon?: string | null }[]>("media.apps").then((apps) => {
      if (!live) return;
      const app = (apps ?? []).find((a) => key.includes(a.id) || key.includes(a.name.toLowerCase().replace(/\s+/g, "")));
      setIcon(app?.icon ?? null);
    });
    return () => { live = false; };
  }, [source, run]);
  return icon ? <img className="app-logo" src={icon} alt="" width={size} height={size} draggable={false} /> : <Music2 size={size} />;
}

export function MediaPage({ onOpen }: { onOpen: (panel: string) => void }) {
  const { snapshot, run, profile } = useDeck();
  const [apps, setApps] = useState<MusicApp[] | null>(null);
  const [resuming, setResuming] = useState(false);
  const loadApps = () => void run<MusicApp[]>("media.apps").then((list) => setApps(Array.isArray(list) ? list : []));
  useEffect(loadApps, [run]);
  const media = snapshot.media?.available ? snapshot.media : undefined;
  const last = snapshot.mediaLast;
  const control = useControl();
  const reduced = profile.settings.reducedMotion;
  const live = !!media?.playing && !reduced;
  const cover = media?.cover ?? (!media ? last?.cover : null) ?? null;
  // The spectrum takes its colours from the cover (falls back to the accent).
  const tint = useImageColor(cover);
  const resume = async () => { setResuming(true); try { await run("media.resume"); } finally { setResuming(false); } };
  const title = media?.title || (!media && last?.title) || "";
  const can = media?.controls;
  const [library, setLibrary] = useState(false);
  const spotify = useSpotifyConnected();
  return <div className={`mode-page media-page np-page ${media?.playing ? "playing" : ""}`} style={tint ? { "--np-tint": tint } as CSSProperties : undefined}>
    {/* Player card: the cover, large and blurred, slowly drifting behind it. The strips below are separate cards. */}
    <section className="np-hero" aria-label={t("Wiedergabe")}>
      <div className="np-backdrop" aria-hidden="true">{cover && <img src={cover} alt="" draggable={false} />}</div>
      <div className="np-cover">
        {cover ? <img src={cover} alt="" draggable={false} /> : <Music2 size={88} />}
      </div>
      <div className="np-info">
        <span className="np-source">{media ? <>{media.playing ? <Bars live={live} count={4} className="mini" /> : <Pause size={16} />}{appLabel(media.source, media.appName) || t("Wiedergabe")}{media.playing ? "" : t(" · Pausiert")}</>
          : last ? t("Zuletzt gehört") + (last.appName ? ` · ${last.appName}` : "") : t("Nichts läuft")}</span>
        <MediaSources media={media} />
        <h2 className="np-title">{title || t("Noch nichts gehört")}</h2>
        <p className="np-artist">{media ? media.artist : last?.artist}{(media?.album || (!media && last?.album)) && <span> · {media ? media.album : last?.album}</span>}</p>
        {media && /spotify/i.test(media.source ?? "") && <div className="np-spotify-row"><SpotifyHeart title={media.title} /><SpotifyConnectHint source={media.source} /></div>}
        {media ? <>
          <Timeline media={media} seekable={!!can?.seek} />
          <div className="np-controls">
            <button className={`np-small ${media.shuffle ? "on" : ""}`} aria-label={t("Zufallswiedergabe")} aria-pressed={!!media.shuffle} disabled={!can?.shuffle} onClick={() => control("shuffle")}><Shuffle size={24} /></button>
            <button className="np-skip" aria-label={t("Vorheriger Titel")} disabled={!can?.previous} onClick={() => control("previous")}><SkipBack size={34} fill="currentColor" /></button>
            <button className="np-play" aria-label={media.playing ? t("Pause") : t("Abspielen")} disabled={!can?.play} onClick={() => control("toggle")}>
              {media.playing ? <Pause size={40} fill="currentColor" /> : <Play size={40} fill="currentColor" />}</button>
            <button className="np-skip" aria-label={t("Nächster Titel")} disabled={!can?.next} onClick={() => control("next")}><SkipForward size={34} fill="currentColor" /></button>
            <button className={`np-small ${media.repeat && media.repeat !== "None" ? "on" : ""}`} aria-label={t("Wiederholen")} aria-pressed={!!media.repeat && media.repeat !== "None"} disabled={!can?.repeat} onClick={() => control("repeat")}><Repeat size={24} /></button>
          </div>
        </> : <div className="np-controls">
          {(last || !!apps?.length) && <button className="primary-button np-resume" disabled={resuming} onClick={() => void resume()}>
            {resuming ? <LoaderCircle className="spin" size={24} /> : <Play size={24} fill="currentColor" />}
            {resuming ? t("{app} startet …", { app: last?.appName ?? apps?.[0]?.name ?? t("App") }) : last ? t("Weiterhören") : t("{app} abspielen", { app: apps![0].name })}</button>}
        </div>}
      </div>
      {media?.playing && <Bars live={live} count={24} className="np-spectrum" />}
      <div className="np-corner">
        <SleepTimerButton className="np-sleep" />
        {(spotify || /spotify/i.test(media?.source ?? last?.appName ?? "")) && <button className="sleep-button np-spotify" aria-label={spotify ? t("Spotify-Bibliothek öffnen") : t("Spotify verbinden")}
          onClick={() => { if (spotify) setLibrary(true); else window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "integrations" })); }}><ListMusic size={22} /></button>}
      </div>
    </section>
    {library && <SpotifyLibrary onClose={() => setLibrary(false)} />}
    <div className="np-strips">
      <GlassSurface className="np-strip" role="region" aria-label={t("Musik-Apps")}>
        <span className="np-strip-label"><Music2 size={18} />{t("Apps")}</span>
        <div className="np-strip-list">
          {apps === null ? <span className="muted"><LoaderCircle className="spin" size={15} /> {" "}{t("Apps werden gesucht …")}</span>
            : !apps.length ? <span className="muted">{t("Keine bekannte Musik-App gefunden.")}</span>
            : apps.map((app) => <button key={app.id} className={app.running ? "running" : ""} onClick={() => { void run("media.launch", { id: app.id }); window.setTimeout(loadApps, 2500); }}>
              <span className="music-app-icon">{app.icon ? <img src={app.icon} alt="" draggable={false} /> : app.name.slice(0, 1)}</span>
              <span><strong>{app.name}</strong><small>{app.running ? t("Läuft") : t("Öffnen")}</small></span>
            </button>)}
        </div>
      </GlassSurface>
      {(profile.settings.pages?.mediaOutput ?? true) && <GlassSurface className="np-strip np-output" role="region" aria-label={t("Ausgabe")}>
        <span className="np-strip-label"><Headphones size={18} />{t("Ausgabe")}</span>
        <div className="np-strip-list"><AudioDevices flow="Render" /></div>
        <button className="np-mixer" onClick={() => onOpen("audio")} aria-label={t("Mixer öffnen")}>{t("Mixer")}<ChevronRight size={18} /></button>
      </GlassSurface>}
    </div>
  </div>;
}

/* ---------------- audio island ---------------- */
/**
 * A small pill at the top centre while something plays or is paused: cover and live bars. A tap opens
 * a compact player (previous, play/pause, next, position); it closes again on a tap outside or after
 * a while without touching it.
 */
export function MediaIsland() {
  const { snapshot, profile } = useDeck();
  const media = snapshot.media?.available ? snapshot.media : undefined;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const idle = useRef(0);
  const reduced = profile.settings.reducedMotion;
  const live = !!media?.playing && !reduced;
  const control = useControl();
  const touch = () => { window.clearTimeout(idle.current); idle.current = window.setTimeout(() => setOpen(false), 9000); };
  useEffect(() => {
    if (!open) return;
    touch();
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); window.clearTimeout(idle.current); };
  }, [open]);
  useEffect(() => { if (!media) setOpen(false); }, [media]);
  if (!media) return null;
  const can = media.controls;
  return <div ref={root} className={`media-island ${open ? "open" : ""} ${media.playing ? "playing" : ""}`} onPointerDown={touch}>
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
