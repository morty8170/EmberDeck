// Media: what a media card shows – the player (on the PC MediaPanel.tsx, on a phone or tablet MediaDirect.tsx), the weather as
// its other side, or what to go on with while nothing plays (PanelMedia.tsx, DeviceMusic.tsx) – and the window "Mediensteuerung"
// of the PC (media/MediaWindow.tsx).
import { useEffect, useRef, useState } from "react";
import { Music2 } from "lucide-react";
import { defaultLook } from "../bars";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { useCardSize } from "../featureHooks";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { isSpotifySource, useSpotifyConnected } from "../Spotify";
import type { Widget } from "../types";
import type { MediaAction } from "../commands";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { ControlStyleMark, useControlStyle } from "./direct/controlStyle";
import { DeviceMusic } from "./deviceParts";
import { WeatherWidget } from "./Weather";

/** What the normal player needs in a card (box of the whole card at --font-scale 1, widgets/direct/README.md): cover,
 * title and previous/play/next in one row. A first value; the phone fit bench measures it. */
export const mediaNormalSize = { width: 285, height: 73 } as const;
/** The same on a tablet's card that is less than twice as wide as high: its buttons stand below cover and title (mediaLayout.ts "foot"), so a
 * narrower one holds them, too. A phone's cover stays its play key. */
const mediaHighSize = { width: 236, height: 142 } as const;
/** The player of a phone or tablet, direct (lane L9m) or with buttons: loaded only there, never on the panel. */
const MediaDirect = lazyPart(() => import("./MediaDirect").then((m) => m.MediaDirect));
/** What "⋯" opens there, playing or not. */
const MediaSheet = lazyPart(() => import("../media/MediaSheet").then((m) => m.MediaSheet), inCard);
/** The player on a page of the PC, its card while nothing plays, and the window behind "⋯": loaded when they are first needed. */
const MediaPanel = lazyPart(notOnPhone("widgets/MediaPanel.tsx", () => import("./MediaPanel").then((m) => m.MediaPanel)), inCard);
const IdleMedia = lazyPart(notOnPhone("widgets/PanelMedia.tsx", () => import("./PanelMedia").then((m) => m.IdleMedia)), inCard);
const MediaWindow = lazyPart(notOnPhone("media/MediaWindow.tsx", () => import("../media/MediaWindow").then((m) => m.MediaWindow)));
/** The media widget on a page. Measured on the card, so the picture while resizing in edit mode is the one after release.
 * A hidden probe finds the card. */
export function MediaCard({ widget, onOpen }: { widget: Widget; onOpen?: () => void }) {
  const probe = useRef<HTMLSpanElement>(null), tablet = useProfile().deviceLayouts?.[0]?.form === "tablet";
  const card = useCardSize(probe);
  // On a phone or tablet: the cover is the button when the card is too small for the player (never on the panel).
  const direct = useControlStyle("media", probe, tablet && card.width < 2 * card.height ? mediaHighSize : mediaNormalSize) === "direct";
  return <><span ref={probe} hidden />{card.height > 0 && <MediaWidget widget={widget} size={card} direct={direct} onOpen={onOpen} />}</>;
}
/** Paused media keeps its controls this long before an idle media card turns to the weather. */
const MEDIA_IDLE_MS = 120_000;
/** `size`: the card it stands on. `expanded`: the window "Mediensteuerung" of the PC, which `onOpen` opens (in the window
 * itself it opens the mixer); `hidden` are the music apps it does not offer: those of the card it was opened from, else the media page's choice (settings.musicAppsHidden). */
export function MediaWidget({ expanded = false, widget, size, direct = false, hidden, onOpen }: { expanded?: boolean; widget?: Widget; size?: { width: number; height: number }; direct?: boolean; hidden?: string[]; onOpen?: () => void } = {}) {
  const { run } = useDeckActions();
  const profile = useProfile();
  const { media: raw, mediaError } = useSnapshotOf("media", "mediaError");
  const spotifyConnected = useSpotifyConnected();
  // Optimistic play/pause: show the new state immediately; the player's confirmation replaces it.
  const [pending, setPending] = useState<{ playing: boolean; until: number } | null>(null);
  useEffect(() => { setPending(null); }, [raw?.playing, raw?.title]);
  const media = raw && pending && Date.now() < pending.until ? { ...raw, playing: pending.playing } : raw;
  // Two-sided card: while nothing plays it shows the weather (if a location is set), while audio plays the
  // controls. Paused media stays for two minutes; the corner button flips by hand until playback changes.
  const available = !!media?.available, playing = available && !!media.playing;
  const [lastPlayed, setLastPlayed] = useState(0);
  const [, setTick] = useState(0);
  const [side, setSide] = useState<"auto" | "media" | "weather">("auto");
  /** A device's sheet is open, and what opened it. Held here: the card below it changes when the music starts or ends. */
  const [sheet, setSheet] = useState(false), opener = useRef<HTMLElement | null>(null);
  const openSheet = (event: { currentTarget: HTMLElement }) => { opener.current = event.currentTarget; setSheet(true); };
  // (Flipped to a paused player, it stays there when another one is chosen in its sheet, until there is none any more.)
  useEffect(() => { if (playing) setLastPlayed(Date.now()); setSide((side) => side === "media" && available && !playing ? side : "auto"); }, [playing, available, media?.title]);
  const recentlyPlayed = Date.now() - lastPlayed < MEDIA_IDLE_MS;
  useEffect(() => {
    if (playing || !recentlyPlayed) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), MEDIA_IDLE_MS - (Date.now() - lastPlayed) + 50);
    return () => window.clearTimeout(timer);
  }, [playing, recentlyPlayed, lastPlayed]);
  // The weather side is off until it is switched on (widget settings, or the hint on the idle card).
  const weatherSide = !!widget && (widget.config.idleWeather ?? false) && profile.settings.weather.enabled;
  const autoWeather = !playing && !(media?.available && recentlyPlayed);
  if (weatherSide && !sheet && (side === "weather" || (side === "auto" && autoWeather)))
    return <div className="media-weather">
      {/* Nested in the media card: the card's mark stays the media widget's (controlStyle.ts ControlStyleMark). */}
      <ControlStyleMark.Provider value={false}><WeatherWidget /></ControlStyleMark.Provider>
      {media?.available && <button className="icon-button media-flip" aria-label={t("Mediensteuerung zeigen")} onClick={() => setSide("media")}><Music2 size={20} /></button>}
    </div>;
  const control = (action: MediaAction) => {
    if (action === "toggle") setPending({ playing: !media?.playing, until: Date.now() + 3000 });
    void run("media.control", { action, source: media?.source });
  };
  // A device gets a path-like player id as an opaque handle (RemoteProjection.MediaId): the app's name still says Spotify.
  const spotify = !!media && isSpotifySource(media) && spotifyConnected;
  if (expanded) return <MediaWindow hidden={hidden ?? profile.settings.musicAppsHidden} onMixer={onOpen} />;
  const panel = hostRole() === "panel";
  if (!media?.available && panel) return <IdleMedia widget={widget} error={mediaError} onOpen={onOpen} />;
  // The look of the music around the cover, in its colours (also with "Bewegung reduzieren").
  const visualizer = widget?.config.visualizerOff ? null : widget?.config.visualizer ?? defaultLook;
  const player = media?.available ? { media, raw: raw!, control, skips: widget?.config.mediaSkip, spotify, visualizer } : null;
  if (panel) return player && <MediaPanel {...player} onOpen={onOpen} />;
  // A phone or tablet has its own cards, loaded there only; while nothing plays without the offer of the weather, which changes the
  // profile (only at the PC).
  const own = { size: size ?? { width: 0, height: 0 }, buttons: !direct, onSheet: openSheet }, off = widget?.config.musicAppsHidden;
  return <>{player ? <MediaDirect {...player} {...own} /> : <DeviceMusic {...own} error={mediaError} hidden={off} />}
    {sheet && <MediaSheet hidden={off} back={opener} onClose={() => setSheet(false)} />}</>;
}
export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
