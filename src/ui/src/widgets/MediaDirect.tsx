// The media widget's direct controls (lane L9m, "Das Ding selbst ist der Knopf"; widgets/direct/README.md): on a phone or
// tablet whose media card is too small for the normal player (useControlStyle in Media.tsx), the content is the control.
//
// - Tap the cover = play/pause; its small mark shows the state at once (the player's confirmation replaces it, as the
//   normal play button does).
// - Swipe over the card (also starting on the cover or the title) = next/previous title; the real "Vorheriger Titel" and
//   "Nächster Titel" buttons stay beside it for keyboard and screen readers (visually tucked away on narrow cards).
// - Tap the title = a sheet with what the player really offers: album and app, the timeline (only with seek), shuffle and
//   repeat (only where offered), previous/play/next, and with Spotify (connected account, Spotify playing) the heart,
//   the next titles and the Spotify library (queue, playlists, devices = the output device). Windows' media session gives
//   no volume or output device of its own; those are the mixer's and the audio devices' widgets (own rights).
//
// Rights: the tier "Bedienen" (media.control); without it a tap names the way to it (RefusalTextContext) instead of
// sending. The device centre's preview shows it but never sends. The one-time hint stands in the artist line until the
// cover is tapped or a swipe was used. Loaded only where it is used (Media.tsx lazyPart), so the panel never loads it.
import { useContext, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Music2, Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward } from "lucide-react";
import type { MediaAction } from "../commands";
import { useDeckActions } from "../DeckContext";
import { t } from "../i18n";
import { Visualizer } from "../NowPlaying";
import { useLinkState } from "../remote/useLink";
import { SpotifyHeart, SpotifyLibraryButton, SpotifyNext } from "../Spotify";
import { hostRole } from "../transport";
import type { VisualizerStyle } from "../bars";
import type { Media } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint, HintChip, useOnceHint } from "./direct/OnceHint";
import { useDirectGesture } from "./direct/useDirectGesture";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { MediaTimeline } from "./Media";
import "./mediaDirect.css";

/** The one-time hint of these controls. */
export const MEDIA_COVER_HINT = "media-cover";

export interface MediaDirectProps {
  /** The shown state (the optimistic play/pause of Media.tsx applied). */
  media: Media;
  /** The player's own state (the timeline ticks from it). */
  raw: Media;
  /** Media.tsx's control: flips play/pause at once and sends media.control. */
  control: (action: MediaAction) => void;
  /** Spotify plays and its account is connected: the Spotify extras in the sheet. */
  spotify: boolean;
  visualizer: VisualizerStyle | null;
  tint: string | null;
  narrow: boolean;
}

export function MediaDirect({ media, raw, control, spotify, visualizer, tint, narrow }: MediaDirectProps) {
  const link = useLinkState();
  const allowed = link?.tier === "control" || link?.tier === "launch";
  const { run, toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const [open, setOpen] = useState(false);
  const titleButton = useRef<HTMLButtonElement>(null);
  const hint = useOnceHint(MEDIA_COVER_HINT, allowed);
  const offered = media.controls;
  const title = media.title || t("Unbekannter Titel");

  /** Whether a tap may act: without the right the way to it; the preview shows but never sends. `gesture`: the cover
   * or a swipe was used, the hint has done its job. */
  const may = (gesture: boolean) => {
    if (!allowed) { toast(refusal?.("media.control") ?? t("Für dieses Gerät nicht freigegeben.")); return false; }
    if (gesture) dismissHint(MEDIA_COVER_HINT);
    return hostRole() === "remote";
  };
  const act = (action: MediaAction, gesture = false) => { if (may(gesture)) control(action); };
  const skip = (step: 1 | -1, gesture = false) => {
    if (!(step === 1 ? offered?.next : offered?.previous)) return;
    act(step === 1 ? "next" : "previous", gesture);
  };
  const seek = (position: number) => { if (may(false)) void run("media.control", { action: "seek", position }); };
  const card = useDirectGesture({ onSwipe: (step) => skip(step, true), label: t("Titel wechseln") });
  const style = { ...card.surface.style, ...(visualizer && tint ? { "--np-tint": tint } : {}) } as CSSProperties;

  return <>
    <div className={`media-player media-direct${visualizer ? " with-visualizer" : ""}`} {...card.surface} style={style}>
      {visualizer && <Visualizer live style={visualizer} count={narrow ? 12 : 24} className="media-visualizer" />}
      <button type="button" className="media-direct-cover" disabled={!offered?.play} data-playing={media.playing || undefined}
        aria-label={media.playing ? t("Pause") : t("Wiedergabe")} title={media.playing ? t("Pause") : t("Wiedergabe")} onClick={() => act("toggle", true)}>
        {media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={36} aria-hidden="true" />}
        <span className="media-direct-state" aria-hidden="true">{media.playing ? <Pause size={16} /> : <Play size={22} />}</span>
      </button>
      <div className="media-direct-text">
        <button ref={titleButton} type="button" className="media-direct-title" aria-haspopup="dialog"
          aria-label={t("{title} – Warteschlange und mehr", { title })} title={title} onClick={() => setOpen(true)}>
          <strong>{title}</strong>
          {!hint.visible && <small className="media-direct-artist">{media.artist || media.source}</small>}
        </button>
        {hint.visible && <HintChip text={t("Tippe aufs Cover für Play/Pause, wische zum Titelwechsel.")} onDismiss={hint.dismiss} />}
      </div>
      <div className="media-direct-skips">
        <button type="button" className="icon-button media-direct-skip" disabled={!offered?.previous} aria-label={t("Vorheriger Titel")} onClick={() => skip(-1)}><SkipBack size={22} /></button>
        <button type="button" className="icon-button media-direct-skip" disabled={!offered?.next} aria-label={t("Nächster Titel")} onClick={() => skip(1)}><SkipForward size={22} /></button>
      </div>
    </div>
    {open && <MediaSheet media={media} raw={raw} title={title} act={act} skip={skip} seek={seek} spotify={spotify} returnFocus={titleButton} onClose={() => setOpen(false)} />}
  </>;
}

/** The sheet of the title: only what the player offers (rendered beside the card's surface, never inside it). */
function MediaSheet({ media, raw, title, act, skip, seek, spotify, returnFocus, onClose }: { media: Media; raw: Media; title: string;
  act: (action: MediaAction) => void; skip: (step: 1 | -1) => void; seek: (position: number) => void; spotify: boolean;
  returnFocus: RefObject<HTMLElement | null>; onClose: () => void }) {
  const offered = media.controls;
  const app = media.appName || media.source;
  return <WidgetSheet title={title} subtitle={media.artist || undefined} icon={<Music2 size={18} />} returnFocus={returnFocus} className="media-sheet" onClose={onClose}>
    <div className="media-sheet-now">
      <span className="media-sheet-cover">{media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={40} aria-hidden="true" />}</span>
      <span className="media-sheet-text">
        {media.album && <strong>{media.album}</strong>}
        {app && <small>{app}</small>}
      </span>
      {spotify && <SpotifyHeart title={media.title} size={22} className="media-sheet-heart" />}
    </div>
    {(offered?.seek || (raw.duration ?? 0) > 0) && <MediaTimeline media={raw} onSeek={seek} />}
    <div className="media-sheet-buttons">
      {offered?.shuffle && <button type="button" className="icon-button" aria-label={t("Shuffle umschalten")} aria-pressed={media.shuffle ?? false}
        onClick={() => act("shuffle")}><Shuffle size={21} /></button>}
      <button type="button" className="icon-button" disabled={!offered?.previous} aria-label={t("Vorheriger Titel")} onClick={() => skip(-1)}><SkipBack size={24} /></button>
      <button type="button" className="media-sheet-play" disabled={!offered?.play} aria-label={media.playing ? t("Pause") : t("Wiedergabe")}
        onClick={() => act("toggle")}>{media.playing ? <Pause size={27} /> : <Play size={27} />}</button>
      <button type="button" className="icon-button" disabled={!offered?.next} aria-label={t("Nächster Titel")} onClick={() => skip(1)}><SkipForward size={24} /></button>
      {offered?.repeat && <button type="button" className="icon-button" aria-label={t("Wiederholung umschalten")} aria-pressed={!!media.repeat && media.repeat !== "None"}
        onClick={() => act("repeat")}><Repeat2 size={21} /></button>}
    </div>
    {spotify && <div className="media-sheet-spotify">
      <SpotifyNext title={media.title} />
      <SpotifyLibraryButton className="media-sheet-library" />
    </div>}
  </WidgetSheet>;
}
