// The media card on a page of the PC: cover, title, timeline and buttons, placed and sized for its card (mediaPlan.ts), in the
// language of the media page (media/): the cover's accent on what is filled or on, a breath of its tone on the card, the cover round
// with the music around it (a video keeps its square picture, the music below title and buttons). The card while nothing plays is in
// PanelMedia.tsx, the window behind "⋯" and the cover in media/MediaWindow.tsx, the player of a phone or tablet in MediaDirect.tsx.
// Loaded with the first title a card shows (Media.tsx).
import { useRef, useState, type CSSProperties } from "react";
import { Ellipsis, Music2, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward } from "lucide-react";
import type { MediaAction } from "../commands";
import { t } from "../i18n";
import { artistOf } from "../MediaSources";
import { useCardTint } from "../media/cardTint";
import { accentVars, useCoverLook, WIDE } from "../media/coverTones";
import { RoundCover } from "../media/RoundCover";
import { Visualizer } from "../NowPlaying";
import { SpotifyHeart, SpotifyLibrary, SpotifyLibraryButton, SpotifyNext } from "../Spotify";
import type { VisualizerStyle } from "../bars";
import type { Media } from "../types";
import { canSeek, useSeek } from "../useSeek";
import { mediaPlan } from "./mediaPlan";
import { MediaTimeline } from "./MediaTimeline";
import { px, usePanelRoom } from "./panelRoom";
import { SkipButton } from "./SkipButton";

export function MediaPanel({ media, raw, control, skips = false, onOpen, spotify, visualizer }: {
  /** The shown state (with the play/pause just tapped), and the player's own, from which the timeline ticks. */
  media: Media; raw: Media;
  control: (action: MediaAction) => void;
  /** The buttons for 5 seconds are wanted on this card (WidgetConfig.mediaSkip); they need a player that lets one jump. */
  skips?: boolean;
  /** Opens the window with every player, everything this one offers and the music apps (PanelMedia.tsx MediaWindow). */
  onOpen?: () => void;
  /** Spotify plays and its account is connected. */
  spotify: boolean;
  /** The look of the music around the cover; null: switched off (WidgetConfig.visualizerOff). */
  visualizer: VisualizerStyle | null;
}) {
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), { shown, seek, skip } = useSeek(raw), artist = artistOf(media), look = useCoverLook(media.cover);
  const [library, setLibrary] = useState(false);
  useCardTint(root, look);
  // A finger's buttons on every PC, as this card always had them.
  const plan = mediaPlan({ ...room, target: room.finger }, { spotify, skip: skips && canSeek(media) }), film = look.ratio >= WIDE, strip = visualizer && film && media.playing, can = media.controls, more = t("Mehr: Player wechseln, Musik-Apps öffnen");
  const shuffle = plan.modes && <button className="icon-button" disabled={!can?.shuffle} aria-label={t("Shuffle umschalten")} aria-pressed={media.shuffle ?? false} onClick={() => control("shuffle")}><Shuffle /></button>;
  const repeat = plan.modes && <button className="icon-button" disabled={!can?.repeat} aria-label={t("Wiederholung umschalten")} aria-pressed={!!media.repeat && media.repeat !== "None"} onClick={() => control("repeat")}><Repeat /></button>;
  const books = plan.library && <SpotifyLibraryButton className="media-library" onOpen={() => setLibrary(true)} />;
  const others = plan.more && <button className="icon-button" aria-haspopup="dialog" aria-label={more} title={more} onClick={onOpen}><Ellipsis /></button>;
  const open = <button type="button" className="media-open" aria-haspopup="dialog" aria-label={more} title={more} onClick={onOpen}>{media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 aria-hidden="true" />}</button>;
  // The heart stands opposite the library, so play keeps the middle.
  const even = plan.library && !plan.split, heart = plan.heart && <SpotifyHeart title={media.title} className="media-heart" />;
  return <div ref={root} className={`media-player media-panel${strip ? " with-visualizer" : ""}`} data-look={plan.look} data-timeline={plan.timeline ?? undefined}
    style={{ "--art": px(plan.art), "--near": px(plan.near), "--gap": px(plan.gap), "--title": px(plan.title), "--lines": plan.lines, "--artist": px(plan.artist), "--album": px(plan.album), "--button": px(plan.button), "--play": px(plan.play), "--space": px(plan.space), ...accentVars(look) } as CSSProperties}>
    {strip && <Visualizer live style={visualizer} count={Math.max(12, Math.min(48, Math.round(room.width / 26)))} className="media-visualizer" />}
    {plan.art > 0 && (film ? <div className="media-art">{open}</div> : <RoundCover look={visualizer} live={!!media.playing}>{open}</RoundCover>)}
    <div className="media-title"><strong title={media.title}>{media.title || t("Unbekannter Titel")}</strong>
      {plan.artist > 0 && <span title={artist}>{artist}</span>}{plan.album > 0 && media.album && <small title={media.album}>{media.album}</small>}</div>
    {plan.timeline && <MediaTimeline media={shown} onSeek={seek} />}
    <div className="media-buttons">
      {plan.free && <span className="media-free" aria-hidden="true" />}{even && heart}{!plan.split && shuffle}
      {plan.previous && <button className="icon-button" disabled={!can?.previous} aria-label={t("Vorheriger Titel")} onClick={() => control("previous")}><SkipBack fill="currentColor" /></button>}
      {plan.skip && <SkipButton back onSkip={skip} />}
      <button className="play-button" disabled={!can?.play} aria-label={media.playing ? t("Pause") : t("Abspielen")} onClick={() => control("toggle")}>{media.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button>
      {plan.skip && <SkipButton onSkip={skip} />}
      <button className="icon-button" disabled={!can?.next} aria-label={t("Nächster Titel")} onClick={() => control("next")}><SkipForward fill="currentColor" /></button>
      {!plan.split && <>{repeat}{!even && heart}{books}{others}</>}
    </div>
    {plan.split && <div className="media-buttons media-more">{shuffle}{heart}{books}{repeat}{others}</div>}
    {plan.queue && <SpotifyNext title={media.title} />}
    {library && <SpotifyLibrary onClose={() => setLibrary(false)} />}
  </div>;
}
