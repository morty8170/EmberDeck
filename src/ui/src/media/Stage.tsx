// The player "Mitten im Cover": the cover as a record with the timeline around it, or as a wide picture for a video; beside it who
// plays, title and artist, the buttons, what comes next, the other apps, the volume and the output device. One part for the media
// page of the PC, the view "Medien" of a phone or tablet, the window "Mediensteuerung" and the sheet behind a device's card: where
// its parts stand comes from its room alone (stagePlan.ts), its colours from the cover (coverTones.ts). The soft cover behind the
// page, the window or the sheet is MediaRoom.tsx.
import { useRef, useState, type CSSProperties } from "react";
import { LoaderCircle, Play } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import "../locales/en-media";
import { artistOf } from "../MediaSources";
import { offered } from "../musicApps";
import { Visualizer } from "../NowPlaying";
import { usePageVisible } from "../featureHooks";
import { defaultLook } from "../bars";
import { SpotifyHeart, SpotifyLibrary } from "../Spotify";
import { hostRole } from "../transport";
import { titleWidth } from "../widgets/mediaLayout";
import { MediaTimeline } from "../widgets/MediaTimeline";
import { px, usePanelRoom } from "../widgets/panelRoom";
import { accentVars, useCoverLook, WIDE } from "./coverTones";
import { Disc } from "./Disc";
import { Clock } from "./Clock";
import { Apps, AppsKey, AppsLayer, Keys, LibraryRow, Mode, NextUp, OutputLayer, PageApps, Players, playersOf, shelfWidth, SleepKey, SleepLayer, useApps, type LayerName, type Opens } from "./parts";
import { Loudness } from "./Loudness";
import { artistSize, isTall, OUT_NAMED, pageScale, stagePlan, titleSize } from "./stagePlan";
import { useLargeCover } from "./useLargeCover";
import { usePlayer } from "./usePlayer";
import "./mediaStage.css";

export function Stage({ hidden, onMixer }: {
  /** The music apps not offered here. */
  hidden?: readonly string[];
  /** Opens the PC's mixer. */
  onMixer?: () => void;
}) {
  const { settings } = useProfile(), { toast } = useDeckActions(), player = usePlayer(), { media, last, error, hand, shown, control } = player, visible = usePageVisible();
  const root = useRef<HTMLDivElement>(null), space = usePanelRoom(root), all = useApps(), apps = offered(all, hidden, media);
  /** What a button opened, and the choice of the apps over it. It outlives the button (turning the device, another title). */
  const [layer, setLayer] = useState<LayerName | null>(null), [choosing, choose] = useState(false), back = useRef<HTMLElement | null>(null);
  const open: Opens = (name) => (event) => { back.current = event.currentTarget; setLayer(name); }, close = () => setLayer(null);
  const small = media ? media.cover : last?.cover, look = useCoverLook(small), large = useLargeCover(player), cover = large ?? small ?? null;
  const screen = !!media && look.state === "read" && look.ratio >= WIDE, panel = hostRole() === "panel";
  // Spotify connected, but another player shows: its library stands beside the apps.
  const library = player.connected && !player.plays;
  // Other apps than the players, shown or taken off this page: without any the block is left out. The library alone has the row of the
  // next title then (upright it is behind "Apps").
  const any = offered(all, undefined, media).length > 0, listed = apps.length > 0 || (panel && any), alone = library && !listed && !isTall(space);
  const grow = pageScale(space), target = space.finger * 48 / 44 / grow, least = Math.max(1, target / 48), plan = stagePlan({ width: space.width / grow, height: space.height / grow, target }, { live: !!media, screen, next: alone || (player.plays && (player.connected || panel)), apps: listed ? shelfWidth(apps.map((app) => t(app.name)), Number(library) + Number(panel && any)) : 0 });
  // Without room for the next title its library is behind "Apps".
  const shelf = library ? !(alone && plan.next) : player.connected && player.plays && !plan.next;
  const title = media ? media.title || t("Unbekannter Titel") : last?.title ?? t("Noch nichts gehört"), artist = media ? artistOf(media) : last?.artist, live = !!media?.playing && visible, style = settings.visualizer ?? defaultLook;
  // Without a last title the PC starts the first app it has: not while that one is off this page.
  const again = !media && (last?.title ? !!last.app || !!all?.length : !!apps.length && apps[0] === all?.[0]), starting = t("{app} startet …", { app: last?.appName ?? apps[0]?.name ?? t("App") });
  /** The players and the apps in a layer of their own. */
  const some = listed || shelf || new Set(media?.sessions ?? []).size > 1, key = some && (plan.look === "tall" || !plan.apps);
  // Its word "Apps" only where the players keep their places beside it.
  const wide = plan.text - 120 * least, word = plan.look === "tall" && (!media || (({ row }) => row.width <= wide && !row.bare && !(row.short && row.signs < playersOf(media, 0, least).row.signs))(playersOf(media, wide, least)));
  const tones = (media ? accentVars(look) : {}) as CSSProperties, calm = !hand.free("media.control");
  const sizes = { "--grow": grow, "--pad": px(plan.pad), "--gap": px(plan.gap), "--plate": px(plan.plate), "--loud": px(plan.loud), "--out": px(plan.out), ...(plan.column ? { "--column": px(plan.column) } : {}), "--title": px(titleSize(plan, (lines) => titleWidth(title, lines))), "--lines": plan.lines, "--artist": px(artistSize(plan.title)),
    "--high": px(plan.high), "--air": px(plan.air), "--key": px(plan.key), "--play": px(plan.play), "--corner": px(plan.corner) } as CSSProperties;

  // A player without play and pause: a tap on the cover says why nothing happens.
  const reason = !media || media.controls?.play ? undefined : t("Der Player bietet gerade kein Abspielen oder Pausieren.");
  const toggle = () => { if (!reason) control("toggle"); else if (hand.may("media.control")) toast(reason); };
  const heart = player.plays && <span className="mp-heart mp-tr" data-calm={!hand.free("spotify.act") || undefined} onClickCapture={(event) => { if (!hand.may("spotify.act")) { event.preventDefault(); event.stopPropagation(); } }}><SpotifyHeart title={media?.title} className="mp-round" /></span>;
  const plate = screen ? <div className="mp-screen">
    <button type="button" className="mp-picture" aria-label={media.playing ? t("Pause") : t("Abspielen")} data-calm={calm || undefined} onClick={toggle}>
      {cover && <img src={cover} alt="" draggable={false} />}{media.playing ? <Visualizer live={live} style={style} count={24} className="mp-bars" /> : <span className="disc-state" aria-hidden="true"><Play fill="currentColor" /></span>}</button>
    <div className="mp-under">{!plan.row && <SleepKey hand={hand} onOpen={open} />}{!!shown?.duration && <MediaTimeline media={shown} onSeek={player.seek} />}</div>
    {plan.row && <div className="mp-extras"><SleepKey hand={hand} named onOpen={open} /><Mode which="shuffle" player={player} /><Mode which="repeat" player={player} /></div>}
  </div> : <div className="mp-record">
    <Disc media={shown} cover={cover} playing={!!media?.playing} live={live} look={style} calm={calm} reason={reason} begin={() => hand.may("media.control")}
      tap={!media ? t("Weiterhören") : media.playing ? t("Pause") : t("Abspielen")} onTap={media ? toggle : again ? () => void player.resume() : undefined} onSeek={player.skips ? player.seek : undefined} />
    <SleepKey hand={hand} className="mp-tl" onOpen={open} />{heart}<Mode which="shuffle" player={player} className="mp-bl" /><Mode which="repeat" player={player} className="mp-br" />
  </div>;

  return <div ref={root} className="mp" data-look={plan.look} data-beside={plan.beside || undefined} data-tight={plan.tight || undefined} data-live={!!media || undefined} data-screen={screen || undefined} data-cover={look.state} style={{ ...tones, ...sizes }}>
    <div className="mp-plate">{plate}</div>
    <header className="mp-head">{media ? <Players media={media} apps={all} hand={hand} room={plan.text - (key ? (word ? 120 : 66) * least : 0)} least={least} onMore={open("apps")} /> : <p className="mp-said">{t("Nichts läuft gerade")}</p>}
      {key && <AppsKey named={word} onOpen={open} />}</header>
    <section className="mp-words" aria-label={t("Wiedergabe")}>
      <h2 title={title}>{title}</h2>
      {error && !media ? <p className="mp-error">{t(error)}</p> : artist ? <p>{media ? artist : t("Zuletzt gehört, {artist}", { artist })}</p> : !media && last && <p>{t("Zuletzt gehört")}</p>}
      {plan.album && media?.album && media.album !== media.title && <p className="mp-album">{media.album}</p>}
      {plan.clock && shown && <Clock media={shown} />}
    </section>
    {media ? <Keys player={player} /> : again && <button type="button" className="mp-again" disabled={player.busy} aria-busy={player.busy || undefined} data-calm={!hand.free("media.resume") || undefined} onClick={() => void player.resume()}>
      {player.busy ? <LoaderCircle className="spin" aria-hidden="true" /> : <Play fill="currentColor" aria-hidden="true" />}<span>{player.busy ? starting : last?.title ? t("Weiterhören") : t("{app} abspielen", { app: apps[0]?.name ?? "" })}</span></button>}
    <Loudness output={settings.pages?.mediaOutput ?? true} named={plan.out >= OUT_NAMED} onOpen={open} />
    {(plan.next || plan.apps) && <div className="mp-low">
      {plan.next && (alone ? <LibraryRow hand={hand} onOpen={open} /> : <NextUp player={player} by={plan.nextBy} count={plan.queue} onOpen={open} />)}
      {plan.apps && <Apps apps={apps} any={any} named={plan.apps === "named"} hand={hand} library={shelf} room={plan.column ?? plan.text} least={least} onOpen={open} onChoose={() => choose(true)} />}
    </div>}
    {layer === "sleep" && <SleepLayer tones={tones} back={back} onClose={close} />}
    {layer === "apps" && <AppsLayer media={media} apps={apps} all={all} any={any} hand={hand} tones={tones} library={shelf} back={back} onClose={close} onOpen={open} onChoose={() => choose(true)} />}
    {layer === "output" && <OutputLayer tones={tones} back={back} onClose={close} onMixer={panel ? onMixer : undefined} />}
    {layer === "library" && <SpotifyLibrary onClose={close} />}
    {choosing && <PageApps tones={tones} onClose={() => choose(false)} />}
  </div>;
}
