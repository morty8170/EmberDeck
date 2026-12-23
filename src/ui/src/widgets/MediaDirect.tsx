// The media widget on a phone or tablet: one player with two ways to use it (useControlStyle in Media.tsx), so a card
// keeps its look from its smallest size to the whole page and in both ways. The panel keeps its own (Media.tsx).
//
// The card's size decides the form and what joins cover, names and buttons (mediaLayout.ts; mediaDirect.css has one block
// per form). The cover takes the room the rest leaves, so no size has a hole, and a larger card never shows less than a
// smaller one.
//
// Buttons (`buttons`, the normal controls): previous, play/pause and next in a row; with room Spotify's heart, library and
// next titles, else "⋯" opens the sheet with them.
//
// Direct (lane L9m, "Das Ding selbst ist der Knopf"; widgets/direct/README.md): the content is the control.
// - Tap the cover = play/pause; its small mark shows the state at once (the player's confirmation replaces it, as the
//   normal play button does).
// - Swipe over the card (also starting on the cover or the title) = next/previous title; the real "Vorheriger Titel" and
//   "Nächster Titel" buttons stay for the eye, keyboard and screen readers (previous tucked away on the smallest cards).
// - Tap the title or the "⋯" button beside next (0.31.1: the visible way, the title tap alone was not found) = a sheet
//   with what the player really offers: album and app, the timeline (only with seek), shuffle and repeat (only where
//   offered), previous/play/next, and with Spotify (connected account, Spotify playing) the heart, the next titles and
//   the Spotify library (queue, playlists, devices = the output device). Windows' media session gives no volume or output
//   device of its own; those are the mixer's and the audio devices' widgets (own rights).
//
// Rights: the tier "Bedienen" (media.control, spotify.act); without it a tap names the way to it (RefusalTextContext)
// instead of sending – the Spotify heart and library too (SpotifyGate). The device centre's preview shows it but never
// sends, and without its link it stays quiet (no refusal). A player without play/pause keeps the cover a button that says
// why (aria-disabled, its reason as description, tooltip and message). The one-time hint stands in the artist line until
// the cover is tapped or a swipe was used; the title button's name keeps title and artist. Loaded only where it is used
// (Media.tsx lazyPart), so the panel never loads it.
import { useContext, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Ellipsis, Music2, Pause, Play, Repeat2, Shuffle, SkipBack, SkipForward } from "lucide-react";
import type { MediaAction } from "../commands";
import { useDeckActions } from "../DeckContext";
import { msg, t } from "../i18n";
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
import type { CardSize } from "./direct/controlStyle";
import { mediaLayout, titleWidth } from "./mediaLayout";
import "./mediaDirect.css";

/** The one-time hint of these controls. */
export const MEDIA_COVER_HINT = "media-cover";
/** The name of the visible button beside next that opens the sheet. */
const MORE = msg("Mehr: Warteschlange, Lieblingssongs, Bibliothek");
/** A title for the card: a file name's line may also end after "_" (titleWidth counts with it). */
const titleWords = (title: string) => title.split("_").flatMap((part, i) => i ? ["_", <wbr key={i} />, part] : [part]);
/** Why the cover does nothing: the player offers no play/pause (its name, tooltip and the message of a tap). */
const NO_PLAY = msg("Der Player bietet gerade kein Abspielen oder Pausieren.");

export interface MediaDirectProps {
  /** The shown state (the optimistic play/pause of Media.tsx applied). */
  media: Media;
  /** The player's own state (the timeline ticks from it). */
  raw: Media;
  /** Media.tsx's control: flips play/pause at once and sends media.control. */
  control: (action: MediaAction) => void;
  /** Spotify plays and its account is connected: the Spotify extras. */
  spotify: boolean;
  visualizer: VisualizerStyle | null;
  tint: string | null;
  /** The card's inner box. */
  size: CardSize;
  /** The normal controls: a play button in the row, the cover is a picture. */
  buttons: boolean;
}

export function MediaDirect({ media, raw, control, spotify, visualizer, tint, size, buttons }: MediaDirectProps) {
  const link = useLinkState();
  const allowed = link?.tier === "control" || link?.tier === "launch";
  const { run, toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const [open, setOpen] = useState(false);
  // The button that opened the sheet (title or "⋯") gets the focus back when it closes.
  const opener = useRef<HTMLElement | null>(null);
  const openSheet = (event: { currentTarget: HTMLElement }) => { opener.current = event.currentTarget; setOpen(true); };
  const parts = mediaLayout(size, buttons, { timeline: (raw.duration ?? 0) > 0, spotify });
  const { extras } = parts;
  const hint = useOnceHint(MEDIA_COVER_HINT, allowed && !buttons && parts.hint);
  const noPlayId = useId();
  const offered = media.controls;
  const title = media.title || t("Unbekannter Titel");
  const artist = media.artist || media.source;
  const preview = hostRole() !== "remote";
  // A preview frame without its link yet: as the preview everywhere, it shows the controls and stays quiet.
  const quiet = preview && !link;

  /** Whether a tap may act: without the right the way to it; the preview shows but never sends. `gesture`: the cover
   * or a swipe was used, the hint has done its job. `method`: the command the tap would send (for the way). */
  const may = (gesture: boolean, method: "media.control" | "spotify.act" = "media.control") => {
    if (quiet) return false;
    if (!allowed) { toast(refusal?.(method) ?? t("Für dieses Gerät nicht freigegeben.")); return false; }
    if (gesture) dismissHint(MEDIA_COVER_HINT);
    return !preview;
  };
  const act = (action: MediaAction, gesture = false) => { if (may(gesture)) control(action); };
  // A player without play/pause: the cover says why instead of doing nothing (it stays a button with that reason).
  const tapCover = () => {
    if (!offered?.play) { if (!quiet) toast(t(NO_PLAY)); return; }
    act("toggle", true);
  };
  const skip = (step: 1 | -1, gesture = false) => {
    if (!(step === 1 ? offered?.next : offered?.previous)) return;
    act(step === 1 ? "next" : "previous", gesture);
  };
  const seek = (position: number) => { if (may(false)) void run("media.control", { action: "seek", position }); };
  const card = useDirectGesture({ onSwipe: (step) => skip(step, true), label: t("Titel wechseln") });
  const surface = buttons ? undefined : card.surface;
  const cover = media.cover ? <img src={media.cover} alt={buttons ? t("Albumcover") : ""} draggable={false} /> : <Music2 size={36} aria-hidden="true" />;
  const album = parts.modes && media.album ? <small className="media-device-album" title={media.album}>{media.album}</small> : null;
  const shuffle = parts.modes && offered?.shuffle && <button type="button" className="icon-button media-device-mode" aria-label={t("Shuffle umschalten")}
    aria-pressed={media.shuffle ?? false} onClick={() => act("shuffle")}><Shuffle size={20} /></button>;
  const repeat = parts.modes && offered?.repeat && <button type="button" className="icon-button media-device-mode" aria-label={t("Wiederholung umschalten")}
    aria-pressed={!!media.repeat && media.repeat !== "None"} onClick={() => act("repeat")}><Repeat2 size={20} /></button>;
  const playName = media.playing ? t("Pause") : t("Abspielen");
  // "⋯" opens the sheet, unless the card itself shows everything the sheet has.
  const more = !(buttons && parts.modes && (extras || !spotify));
  // The buttons of the row that has the most, and of the first of two rows: the cover leaves them their room (mediaDirect.css).
  const main = buttons ? 3 : 2, side = (shuffle ? 1 : 0) + (repeat ? 1 : 0) + (extras ? 2 : 0) + (more ? 1 : 0);
  const split = parts.split && side > 1;
  const style = { ...surface?.style, "--count": split ? side : main + side, "--main": main, "--word": titleWidth(title),
    "--one": titleWidth(title, 1), "--two": titleWidth(title, 2), "--three": titleWidth(title, 3), ...(visualizer && tint ? { "--np-tint": tint } : {}) } as CSSProperties;

  return <>
    <div className={`media-player media-device${buttons ? "" : " media-direct"}${visualizer ? " with-visualizer" : ""}`} data-form={parts.form}
      data-split={split || undefined} {...surface} style={style}>
      {visualizer && <Visualizer live style={visualizer} count={size.width < 300 ? 12 : 24} className="media-visualizer" />}
      <div className="media-device-art">
        {buttons ? <div className="media-device-cover">{cover}</div>
          : <button type="button" className="media-device-cover media-direct-cover" data-playing={media.playing || undefined}
            aria-disabled={!offered?.play || undefined} aria-describedby={offered?.play ? undefined : noPlayId}
            aria-label={playName} title={offered?.play ? playName : t(NO_PLAY)} onClick={tapCover}>
            {cover}
            <span className="media-direct-state" aria-hidden="true">{media.playing ? <Pause size={16} /> : <Play size={22} />}</span>
          </button>}
      </div>
      {!buttons && !offered?.play && <span id={noPlayId} hidden>{t(NO_PLAY)}</span>}
      {buttons ? <div className="media-device-text media-title"><strong title={title}>{titleWords(title)}</strong><small title={artist}>{artist}</small>{album}</div>
        : <div className="media-device-text media-direct-text">
          <button type="button" className="media-direct-title" aria-haspopup="dialog"
            aria-label={artist ? t("{title}, {artist} – Warteschlange und mehr", { title, artist }) : t("{title} – Warteschlange und mehr", { title })}
            title={title} onClick={openSheet}>
            <strong>{titleWords(title)}</strong>
            {!hint.visible && <><small className="media-direct-artist" title={artist}>{artist}</small>{album}</>}
          </button>
          {hint.visible && <HintChip short={t("Cover tippen · ⋯ für mehr").replace(" · ", "\u00a0· ")} text={t("Tippe auf ⋯ für Lieblingssongs und Bibliothek, aufs Cover zum Abspielen.")} onDismiss={hint.dismiss} />}
        </div>}
      {/* A finger on the timeline seeks; it never swipes to the next title. */}
      {parts.time && <div className="media-device-time" onPointerDown={(event) => event.stopPropagation()}>
        <MediaTimeline media={raw} onSeek={seek} /></div>}
      <div className="media-device-buttons">
        <span className="media-device-main">
          {buttons && !split && shuffle}
          <button type="button" className={`icon-button media-device-prev${parts.tuck ? " tucked" : ""}`} disabled={!offered?.previous} aria-label={t("Vorheriger Titel")} onClick={() => skip(-1)}><SkipBack size={22} /></button>
          {buttons && <button type="button" className="play-button" disabled={!offered?.play} aria-label={playName} onClick={() => act("toggle")}>
            {media.playing ? <Pause size={24} /> : <Play size={24} />}</button>}
          <button type="button" className="icon-button" disabled={!offered?.next} aria-label={t("Nächster Titel")} onClick={() => skip(1)}><SkipForward size={22} /></button>
          {buttons && !split && repeat}
        </span>
        <span className="media-device-side">
          {(!buttons || split) && <>{shuffle}{repeat}</>}
          {extras && <SpotifyGate may={() => may(false, "spotify.act")}><SpotifyHeart title={media.title} size={20} /><SpotifyLibraryButton /></SpotifyGate>}
          {more && <button type="button" className="icon-button media-direct-more" aria-haspopup="dialog" aria-label={t(MORE)} title={t(MORE)}
            onClick={openSheet}><Ellipsis size={22} aria-hidden="true" /></button>}
        </span>
      </div>
      {parts.next && <SpotifyNext title={media.title} />}
    </div>
    {open && <MediaSheet media={media} raw={raw} title={title} act={act} skip={skip} seek={seek} spotify={spotify}
      maySpotify={() => may(false, "spotify.act")} returnFocus={opener} onClose={() => setOpen(false)} />}
  </>;
}

/** A Spotify control of the sheet (the heart, the library with its queue and devices) acts only where the media
 * actions do: without the right its tap names the way, in the preview nothing happens. Its own state (liked or not)
 * still shows; only the click stops here (capture phase, before the control's own handler). */
function SpotifyGate({ may, children }: { may: () => boolean; children: ReactNode }) {
  return <span className="media-sheet-gate" onClickCapture={(event) => { if (!may()) { event.preventDefault(); event.stopPropagation(); } }}>{children}</span>;
}

/** The sheet of the title: only what the player offers (rendered beside the card's surface, never inside it). */
function MediaSheet({ media, raw, title, act, skip, seek, spotify, maySpotify, returnFocus, onClose }: { media: Media; raw: Media; title: string;
  act: (action: MediaAction) => void; skip: (step: 1 | -1) => void; seek: (position: number) => void; spotify: boolean;
  maySpotify: () => boolean; returnFocus: RefObject<HTMLElement | null>; onClose: () => void }) {
  const offered = media.controls;
  const app = media.appName || media.source;
  return <WidgetSheet title={title} subtitle={media.artist || undefined} icon={<Music2 size={18} />} returnFocus={returnFocus} className="media-sheet" onClose={onClose}>
    <div className="media-sheet-now">
      <span className="media-sheet-cover">{media.cover ? <img src={media.cover} alt="" draggable={false} /> : <Music2 size={40} aria-hidden="true" />}</span>
      <span className="media-sheet-text">
        {media.album && <strong>{media.album}</strong>}
        {app && <small>{app}</small>}
      </span>
      {spotify && <SpotifyGate may={maySpotify}><SpotifyHeart title={media.title} size={22} className="media-sheet-heart" /></SpotifyGate>}
    </div>
    {(offered?.seek || (raw.duration ?? 0) > 0) && <MediaTimeline media={raw} onSeek={seek} />}
    <div className="media-sheet-buttons">
      {offered?.shuffle && <button type="button" className="icon-button" aria-label={t("Shuffle umschalten")} aria-pressed={media.shuffle ?? false}
        onClick={() => act("shuffle")}><Shuffle size={21} /></button>}
      <button type="button" className="icon-button" disabled={!offered?.previous} aria-label={t("Vorheriger Titel")} onClick={() => skip(-1)}><SkipBack size={24} /></button>
      <button type="button" className="media-sheet-play" disabled={!offered?.play} aria-label={media.playing ? t("Pause") : t("Abspielen")}
        onClick={() => act("toggle")}>{media.playing ? <Pause size={27} /> : <Play size={27} />}</button>
      <button type="button" className="icon-button" disabled={!offered?.next} aria-label={t("Nächster Titel")} onClick={() => skip(1)}><SkipForward size={24} /></button>
      {offered?.repeat && <button type="button" className="icon-button" aria-label={t("Wiederholung umschalten")} aria-pressed={!!media.repeat && media.repeat !== "None"}
        onClick={() => act("repeat")}><Repeat2 size={21} /></button>}
    </div>
    {spotify && <div className="media-sheet-spotify">
      {/* The next titles only show (a read, allowed while the device views); their actions are in the library. */}
      <SpotifyNext title={media.title} />
      <SpotifyGate may={maySpotify}><SpotifyLibraryButton className="media-sheet-library" /></SpotifyGate>
    </div>}
  </WidgetSheet>;
}
