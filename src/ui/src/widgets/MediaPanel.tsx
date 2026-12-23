// The media card on a page of the PC: cover, title, timeline and buttons, placed and sized for its card (mediaPlan.ts). The
// player of the media dialog is in Media.tsx, the one of a phone or tablet in MediaDirect.tsx.
import { useRef, type CSSProperties } from "react";
import { Music2, Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward } from "lucide-react";
import type { MediaAction } from "../commands";
import { t } from "../i18n";
import { Visualizer } from "../NowPlaying";
import { SpotifyHeart, SpotifyLibraryButton, SpotifyNext } from "../Spotify";
import type { Media, WidgetConfig } from "../types";
import { mediaPlan } from "./mediaPlan";
import { MediaTimeline } from "./MediaTimeline";
import { px, usePanelRoom } from "./panelRoom";

export function MediaPanel({ media, raw, control, onSeek, spotify, visualizer, tint }: {
  /** The shown state (with the play/pause just tapped), and the player's own, from which the timeline ticks. */
  media: Media; raw: Media;
  control: (action: MediaAction) => void; onSeek: (position: number) => void;
  /** Spotify plays and its account is connected. */
  spotify: boolean;
  visualizer: WidgetConfig["visualizer"] | null; tint: string | null;
}) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root);
  // A finger's buttons on every PC, as this card always had them.
  const plan = mediaPlan({ ...room, target: room.finger }, spotify), can = media.controls;
  const shuffle = plan.modes && <button className="icon-button" disabled={!can?.shuffle} aria-label={t("Shuffle umschalten")} aria-pressed={media.shuffle ?? false} onClick={() => control("shuffle")}><Shuffle /></button>;
  const repeat = plan.modes && <button className="icon-button" disabled={!can?.repeat} aria-label={t("Wiederholung umschalten")} aria-pressed={!!media.repeat && media.repeat !== "None"} onClick={() => control("repeat")}><Repeat2 /></button>;
  const extras = <>{plan.heart && <SpotifyHeart title={media.title} className="media-heart" />}{plan.library && <SpotifyLibraryButton className="media-library" />}</>;
  return <div ref={root} className={`media-player media-panel${visualizer ? " with-visualizer" : ""}`} data-look={plan.look} data-timeline={plan.timeline ?? undefined}
    style={{ "--art": px(plan.art), "--near": px(plan.near), "--gap": px(plan.gap), "--title": px(plan.title), "--lines": plan.lines, "--artist": px(plan.artist), "--album": px(plan.album), "--button": px(plan.button), "--play": px(plan.play), "--space": px(plan.space),
      ...(visualizer && tint ? { "--np-tint": tint } : {}) } as CSSProperties}>
    {visualizer && <Visualizer live style={visualizer} count={Math.max(12, Math.min(48, Math.round(room.width / 26)))} className="media-visualizer" />}
    {plan.art > 0 && <div className="media-art">{media.cover ? <img src={media.cover} alt={t("Albumcover")} /> : <Music2 />}</div>}
    <div className="media-title"><strong title={media.title}>{media.title || t("Unbekannter Titel")}</strong>
      {plan.artist > 0 && <span title={media.artist || media.source}>{media.artist || media.source}</span>}{plan.album > 0 && media.album && <small title={media.album}>{media.album}</small>}</div>
    {plan.timeline && <MediaTimeline media={raw} onSeek={onSeek} />}
    <div className="media-buttons">
      {!plan.split && shuffle}
      {plan.previous && <button className="icon-button" disabled={!can?.previous} aria-label={t("Vorheriger Titel")} onClick={() => control("previous")}><SkipBack /></button>}
      <button className="play-button" disabled={!can?.play} aria-label={media.playing ? t("Pause") : t("Abspielen")} onClick={() => control("toggle")}>{media.playing ? <Pause /> : <Play />}</button>
      <button className="icon-button" disabled={!can?.next} aria-label={t("Nächster Titel")} onClick={() => control("next")}><SkipForward /></button>
      {!plan.split && <>{repeat}{extras}</>}
    </div>
    {plan.split && <div className="media-buttons media-more">{shuffle}{extras}{repeat}</div>}
    {plan.queue && <SpotifyNext title={media.title} />}
  </div>;
}
