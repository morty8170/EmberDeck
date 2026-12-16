// Media: the player card (small, or large with a timeline on tall cards); its other side shows the weather while
// nothing plays.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CloudSun, Music2, Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { allPages } from "../deviceLayouts";
import { useCardSize } from "../featureHooks";
import { lazyPart } from "../lazyPart";
import { SpotifyHeart, SpotifyLibraryButton, SpotifyNext, useSpotifyConnected } from "../Spotify";
import { spotifyExtras } from "../layoutRules";
import { PlaybackTimes, usePlaybackPosition } from "../playbackTime";
import type { Media, Widget } from "../types";
import type { MediaAction } from "../commands";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { Visualizer } from "../NowPlaying";
import { useImageColor } from "../Wallpaper";
import { Slider } from "./Basics";
import { ControlStyleMark, useControlStyle } from "./direct/controlStyle";
import { DeviceMusic } from "./deviceParts";
import { WeatherWidget } from "./Weather";

/** What the normal player needs in a card (box of the whole card at --font-scale 1, widgets/direct/README.md): cover,
 * title and previous/play/next in one row. A first value; the phone fit bench measures it. */
export const mediaNormalSize = { width: 285, height: 73 } as const;
/** The direct controls of a phone or tablet (lane L9m): loaded only on a device that uses them, never on the panel. */
const MediaDirect = lazyPart(() => import("./MediaDirect").then((m) => m.MediaDirect));
/** Timeline of the large media card. The position ticks only here (small cards have no timeline), once per second. */
export function MediaTimeline({ media, onSeek }: { media: Media; onSeek: (position: number) => void }) {
  const position = usePlaybackPosition(media);
  const duration = media.duration ?? 0;
  return <div className="media-timeline"><Slider label={t("Wiedergabeposition")}
    value={duration ? position / duration : 0} disabled={!media.controls?.seek}
    onCommit={(value) => onSeek(value * duration)} />
    <div><PlaybackTimes position={position} duration={duration} /></div></div>;
}
/** The media widget on a page: the large player (timeline, shuffle, repeat, album) on tall cards. Measured on the card,
 * so the picture while resizing in edit mode is the one after release. A hidden probe finds the card. */
export function MediaCard({ widget }: { widget: Widget }) {
  const probe = useRef<HTMLSpanElement>(null);
  const card = useCardSize(probe);
  // On a phone or tablet: the cover is the button when the card is too small for the player (never on the panel).
  const direct = useControlStyle("media", probe, mediaNormalSize) === "direct";
  return <><span ref={probe} hidden />{card.height > 0 && <MediaWidget expanded={card.height >= 460} widget={widget} size={card} direct={direct} />}</>;
}
/** Paused media keeps its controls this long before an idle media card turns to the weather. */
const MEDIA_IDLE_MS = 120_000;
export function MediaWidget({ expanded = false, widget, size, direct = false }: { expanded?: boolean; widget?: Widget; size?: { width: number; height: number }; direct?: boolean } = {}) {
  const { run, update } = useDeckActions();
  const profile = useProfile();
  const { media: raw, mediaError } = useSnapshotOf("media", "mediaError");
  const spotifyConnected = useSpotifyConnected();
  // Optimistic play/pause: show the new state immediately; the player's confirmation replaces it.
  const [pending, setPending] = useState<{ playing: boolean; until: number } | null>(null);
  useEffect(() => { setPending(null); }, [raw?.playing, raw?.title]);
  const media = raw && pending && Date.now() < pending.until ? { ...raw, playing: pending.playing } : raw;
  // Two-sided card: while nothing plays it shows the weather (if a location is set), while audio plays the
  // controls. Paused media stays for two minutes; the corner button flips by hand until playback changes.
  const playing = !!media?.available && !!media.playing;
  const [lastPlayed, setLastPlayed] = useState(0);
  const [, setTick] = useState(0);
  const [side, setSide] = useState<"auto" | "media" | "weather">("auto");
  useEffect(() => { if (playing) setLastPlayed(Date.now()); setSide("auto"); }, [playing, media?.title]);
  const recentlyPlayed = Date.now() - lastPlayed < MEDIA_IDLE_MS;
  // The visualizer's colour comes from the cover; read only when the card has a visualizer.
  const tint = useImageColor(widget?.config.visualizer ? media?.cover : null);
  useEffect(() => {
    if (playing || !recentlyPlayed) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), MEDIA_IDLE_MS - (Date.now() - lastPlayed) + 50);
    return () => window.clearTimeout(timer);
  }, [playing, recentlyPlayed, lastPlayed]);
  // The weather side is off until it is switched on (widget settings, or the hint on the idle card).
  const weatherSide = !!widget && (widget.config.idleWeather ?? false) && profile.settings.weather.enabled;
  const autoWeather = !playing && !(media?.available && recentlyPlayed);
  if (weatherSide && (side === "weather" || (side === "auto" && autoWeather)))
    return <div className="media-weather">
      {/* Nested in the media card: the card's mark stays the media widget's (controlStyle.ts ControlStyleMark). */}
      <ControlStyleMark.Provider value={false}><WeatherWidget /></ControlStyleMark.Provider>
      {media?.available && <button className="icon-button media-flip" aria-label={t("Mediensteuerung zeigen")} onClick={() => setSide("media")}><Music2 size={20} /></button>}
    </div>;
  if (!media?.available) return <div className="media-rest"><div className="media-rest-art"><Music2 size={54}/></div>
    <strong>{t("Keine Wiedergabe")}</strong>{mediaError ? <span>{t(mediaError)}</span>
      // Switching the weather side on changes the profile: only at the PC, never on a phone, tablet or in the preview.
      : widget && !widget.config.idleWeather && hostRole() === "panel" && <>
        <span>{t("Diese Karte kann das Wetter zeigen, solange keine Musik läuft.")}</span>
        <button className="secondary-button media-weather-on" onClick={() => {
          if (!profile.settings.weather.enabled) { window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: "weather" })); return; }
          update((p) => { for (const page of allPages(p)) for (const w of page.widgets) if (w.id === widget.id) w.config.idleWeather = true; });
        }}><CloudSun size={18} />{profile.settings.weather.enabled ? t("Wetter zeigen, solange nichts läuft") : t("Wetterstandort wählen")}</button>
      </>}
      {/* A phone or tablet with "Programme starten": resume or open a music app on the PC (lane L8b, loaded there only). */}
      {hostRole() !== "panel" && <DeviceMusic />}</div>;
  const control = (action: MediaAction) => {
    if (action === "toggle") setPending({ playing: !media.playing, until: Date.now() + 3000 });
    void run("media.control", {action});
  };
  // A device gets a path-like player id as an opaque handle (RemoteProjection.MediaId): the app's name still says Spotify.
  const spotify = /spotify/i.test(media.source ?? "") || /spotify/i.test(media.appName ?? "");
  const extras = spotifyExtras(size, expanded);
  // The card's own visualizer: while music plays (also with "Bewegung reduzieren"), in the colours of the cover.
  const visualizer = widget?.config.visualizer && media.playing ? widget.config.visualizer : null;
  if (direct) return <MediaDirect media={media} raw={raw!} control={control} spotify={spotify && spotifyConnected}
    visualizer={visualizer} tint={tint} narrow={!!size && size.width < 300} />;
  return <div className={`media-player ${expanded ? "media-player-large" : "media-player-small"}${visualizer ? " with-visualizer" : ""}`}
    style={visualizer && tint ? { "--np-tint": tint } as CSSProperties : undefined}>
    {visualizer && <Visualizer live style={visualizer} count={size && size.width < 300 ? 12 : 24} className="media-visualizer" />}
    <div className="media-record">
      <div className="media-art">{media.cover ? <img src={media.cover} alt={t("Albumcover")}/> : <Music2 size={52}/>}</div>
      <div className="media-title"><strong title={media.title}>{media.title || t("Unbekannter Titel")}</strong>
        <span>{media.artist || media.source}</span>{expanded && <small>{media.album}</small>}</div>
    </div>
    {expanded && <MediaTimeline media={raw!} onSeek={(position) => void run("media.control", { action: "seek", position })} />}
    <div className="media-buttons">
      {expanded && <button className="icon-button media-shuffle" disabled={!media.controls?.shuffle} aria-label={t("Shuffle umschalten")}
        aria-pressed={media.shuffle ?? false} onClick={() => control("shuffle")}><Shuffle size={21}/></button>}
      <button className="icon-button media-prev" disabled={!media.controls?.previous} aria-label={t("Vorheriger Titel")} onClick={() => control("previous")}><SkipBack size={24}/></button>
      <button className="play-button" disabled={!media.controls?.play} aria-label={media.playing ? t("Pause") : t("Wiedergabe")} onClick={() => control("toggle")}>
        {media.playing ? <Pause size={27}/> : <Play size={27}/>}</button>
      <button className="icon-button" disabled={!media.controls?.next} aria-label={t("Nächster Titel")} onClick={() => control("next")}><SkipForward size={24}/></button>
      {expanded && <button className="icon-button media-repeat" disabled={!media.controls?.repeat} aria-label={t("Wiederholung umschalten")}
        aria-pressed={!!media.repeat && media.repeat !== "None"} onClick={() => control("repeat")}><Repeat2 size={21}/></button>}
      {spotify && extras.heart && <SpotifyHeart title={media.title} size={20} className="media-heart" />}
      {spotify && spotifyConnected && extras.library && <SpotifyLibraryButton className="media-library" />}
    </div>
    {spotify && spotifyConnected && extras.next && <SpotifyNext title={media.title} />}
  </div>;
}
export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
