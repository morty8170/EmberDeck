// The parts of the player that every media place shares (Stage.tsx puts them together): the players to choose from, the row of
// buttons, the next title, the music apps to open, the output device and the sleep timer. What they open is a window on the PC
// and a sheet on a phone or tablet.
import { useContext, useEffect, useEffectEvent, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Check, ChevronRight, Globe, Heart, LayoutGrid, ListMusic, Moon, MoonStar, Music2, Pause, Pencil, Play, Repeat, Shuffle, SkipBack, SkipForward, SlidersVertical, Sparkles, Speaker } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { Dialog } from "../dialogs/Dialog";
import { inCard, lazyPart } from "../lazyPart";
import "../locales/en-media";
import { t } from "../i18n";
import { playerName } from "../MediaSources";
import { isApp, useMusicApps } from "../musicApps";
import type { MusicApp } from "../NowPlaying";
import { notOnPhone } from "../notOnPhone";
import { clock, SleepTimerPanel, useSleepLeft } from "../SleepTimer";
import { sourceChoices } from "../sourceChoices";
import { useSpotifyQueue } from "../Spotify";
import { openSettings } from "../SteamFriends";
import { hostRole } from "../transport";
import { emWidth } from "../textWidth";
import type { Media } from "../types";
import { StillPreviewContext } from "../widgetContext";
import { AudioDevices } from "../widgets/Audio";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { SkipButton } from "../widgets/SkipButton";
import { OutputFader, useOutput } from "./Loudness";
import { CoverRoom } from "./MediaRoom";
import { playersRow, shelf } from "./shelf";
import { playsNow, useOpenPlayers } from "./useOpenPlayers";
import type { Hand, Player } from "./usePlayer";

/** Which music apps the page and its window offer (dialogs/MusicAppsChoice.tsx): chosen on the PC. */
export const PageApps = lazyPart(notOnPhone("dialogs/MusicAppsChoice.tsx", () => import("../dialogs/MusicAppsChoice").then((m) => m.PageAppsDialog)), inCard);

/** What a button opens: the usual window of the PC, on a phone or tablet the usual sheet. `tones`: the cover's accent for it.
 * `room`: over the same soft cover as the player. */
export function Layer({ title, subtitle, icon, back, tones, wide, room, className = "", onClose, children }: { title: string; subtitle?: string; icon: ReactNode; back?: RefObject<HTMLElement | null>; tones?: CSSProperties; wide?: boolean; room?: boolean; className?: string; onClose: () => void; children: ReactNode }) {
  const inside = <div className={`mp-layer ${className}`} data-room={room || undefined} style={tones}>{room && <CoverRoom />}{children}</div>, sign = <span className="mp-layer-sign" style={tones}>{icon}</span>;
  return hostRole() === "panel" ? <Dialog wide={wide} title={title} subtitle={subtitle} icon={sign} onClose={onClose}>{inside}</Dialog>
    : <WidgetSheet title={title} subtitle={subtitle} icon={sign} returnFocus={back} onClose={onClose}>{inside}</WidgetSheet>;
}

/** What the player's buttons open. The player itself holds it (Stage.tsx), not the button: turning the device, another title or another
 * player can take a button away, and what is open stays, with everything typed into it. */
export type LayerName = "sleep" | "library" | "apps" | "output";
/** Opens one of them; the focus goes back to the button. */
export type Opens = (layer: LayerName) => (event: { currentTarget: HTMLElement }) => void;

/* ---- Who plays ---- */
/** A player's own icon among the music apps; a globe for a browser, a note for everything else. */
function PlayerSign({ source, label, apps }: { source: string | undefined; label: string; apps: readonly MusicApp[] | null }) {
  const icon = apps?.find((app) => isApp(app, source) || app.name === label)?.icon;
  return <span className="mp-sign" aria-hidden="true">{icon ? <img src={icon} alt="" draggable={false} /> : label.startsWith(t("Browser")) ? <Globe /> : <Music2 />}</span>;
}
/** The players to choose from, and what their row takes of `room` px (at the normal text size; shelf.ts). */
export function playersOf(media: Media, room: number, least: number) {
  const em = emWidth(600, 15), choices = sourceChoices(media.sessions, (source) => playerName(source, media)), chosen = Math.max(0, choices.findIndex(({ source }) => source === media.source));
  const names = [...choices.map(({ label }) => label), ...(media.chosen ? [t("Automatisch")] : [])].map((name) => em(name) * 15), [own] = names.splice(chosen, 1);
  return { choices, chosen, row: playersRow([own ?? 0, ...names], room, least) };
}
/** The players there are; with one alone its name, with several one tap changes over. "Automatisch" gives the choice back
 * once a player was picked (host: PlayerChoice.cs). Without room for every name only the chosen one keeps it, and those without a place are behind "+N". */
export function Players({ media, apps, hand, room, least, onMore }: { media: Media; apps: readonly MusicApp[] | null; hand: Hand; /** px at the normal text size. */ room: number; /** shelf.ts */ least: number; onMore: (event: { currentTarget: HTMLElement }) => void }) {
  const { run } = useDeckActions(), { choices, chosen, row } = playersOf(media, room, least), open = useOpenPlayers(media);
  const pick = (source: string | null) => { if (hand.may("media.source")) void run("media.source", { source }); };
  if (!choices.length) { const name = playerName(media.source ?? "", media); return name ? <p className="mp-players mp-one"><PlayerSign source={media.source} label={name} apps={apps} /><span>{name}</span></p> : null; }
  // The chosen one always, the others in their order as long as there is a place.
  let places = row.signs;
  const shown = choices.filter((_, i) => i === chosen || places-- > 0), auto = !!media.chosen && places > 0, rest = choices.length + Number(!!media.chosen) - shown.length - Number(auto);
  return <div className="mp-players" role="group" aria-label={t("Wiedergabequelle")} data-calm={!hand.free("media.source") || undefined} data-short={row.short || undefined} data-bare={row.bare || undefined}>
    {shown.map(({ source, label }) => {
      const other = source === media.source ? undefined : open.find((player) => player.source === source), plays = playsNow(other);
      return <button type="button" key={source} className="mp-player" aria-label={label} title={plays ? `${label}: ${plays}` : label} aria-description={plays ?? undefined} aria-pressed={source === media.source} data-plays={other?.playing || undefined} onClick={() => { if (source !== media.source) pick(source); }}>
        <PlayerSign source={source} label={label} apps={apps} /><span>{label}</span></button>;
    })}
    {auto && <button type="button" className="mp-player mp-auto" aria-label={t("Automatisch")} title={t("Automatisch")} onClick={() => pick(null)}><Sparkles aria-hidden="true" /><span>{t("Automatisch")}</span></button>}
    {rest > 0 && <button type="button" className="mp-player mp-rest" aria-haspopup="dialog" aria-label={t("{n} weitere anzeigen", { n: rest })} title={t("{n} weitere anzeigen", { n: rest })} onClick={onMore}><b>+{rest}</b></button>}
  </div>;
}

/* ---- Buttons ---- */
/** Back, 5 seconds back, play or pause, 5 seconds on, next. */
export function Keys({ player: { media, control, skip, skips, hand } }: { player: Player }) {
  const can = media?.controls, calm = !hand.free("media.control") || undefined;
  return <div className="mp-keys" data-calm={calm}>
    <button type="button" className="mp-key" aria-label={t("Vorheriger Titel")} title={t("Vorheriger Titel")} disabled={!can?.previous} onClick={() => control("previous")}><SkipBack fill="currentColor" /></button>
    {skips && <SkipButton back onSkip={skip} />}
    <button type="button" className="mp-play" aria-label={media?.playing ? t("Pause") : t("Abspielen")} disabled={!can?.play} onClick={() => control("toggle")}>{media?.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button>
    {skips && <SkipButton onSkip={skip} />}
    <button type="button" className="mp-key" aria-label={t("Nächster Titel")} title={t("Nächster Titel")} disabled={!can?.next} onClick={() => control("next")}><SkipForward fill="currentColor" /></button>
  </div>;
}
/** Shuffle and repeat, where the player offers them. */
export function Mode({ which, player: { media, control, hand }, className = "" }: { which: "shuffle" | "repeat"; player: Player; className?: string }) {
  if (!media?.controls?.[which]) return null;
  const on = which === "shuffle" ? !!media.shuffle : !!media.repeat && media.repeat !== "None", name = which === "shuffle" ? t("Shuffle umschalten") : t("Wiederholung umschalten");
  return <button type="button" className={`mp-round ${className}`} aria-label={name} title={name} aria-pressed={on} data-calm={!hand.free("media.control") || undefined} onClick={() => control(which)}>{which === "shuffle" ? <Shuffle /> : <Repeat />}</button>;
}
/** The sleep timer: the moon, with the time that is left while it runs. */
export function SleepKey({ hand, className = "", named = false, onOpen }: { hand: Hand; className?: string; named?: boolean; onOpen: Opens }) {
  const left = useSleepLeft(), name = t("Sleep-Timer");
  return <button type="button" className={`mp-round mp-sleep ${className}`} data-named={named || undefined} data-on={left !== null || undefined} data-calm={!hand.free("sleep.start") || undefined} aria-haspopup="dialog" aria-label={left !== null ? t("Sleep-Timer: noch {time}", { time: clock(left) }) : name} title={name} onClick={(event) => { if (hand.may("sleep.start")) onOpen("sleep")(event); }}>
    {left !== null ? <MoonStar /> : <Moon />}{left !== null ? <span>{clock(left)}</span> : named && <span>{name}</span>}</button>;
}
type LayerProps = { tones?: CSSProperties; back: RefObject<HTMLElement | null>; onClose: () => void };
export function SleepLayer(props: LayerProps) {
  return <Layer title={t("Sleep-Timer")} subtitle={t("Pausiert die Musik nach einer Weile")} icon={<Moon size={20} />} {...props}><SleepTimerPanel /></Layer>;
}

/* ---- What comes next ---- */
/** The way into Spotify's library, where it has a row of its own. */
export function LibraryRow({ hand, className = "", onOpen }: { hand: Hand; className?: string; onOpen: Opens }) {
  return <button type="button" className={`mp-row ${className}`} aria-haspopup="dialog" aria-label={t("Spotify-Bibliothek öffnen")} data-calm={!hand.free("spotify.act") || undefined} onClick={(event) => { if (hand.look("spotify.act")) onOpen("library")(event); }}>
    <span className="mp-row-sign" aria-hidden="true"><ListMusic /></span><span className="mp-row-text"><strong>{t("Spotify-Bibliothek")}</strong><small>{t("Playlists und Lieblingssongs")}</small></span><ChevronRight aria-hidden="true" /></button>;
}
/** The next titles of Spotify's queue (`count` of them), a way to the library. Without a title that comes next it opens the library all
 * the same; with Spotify playing and no account connected it says on the PC what a connection brings. */
export function NextUp({ player: { plays, connected, media, hand }, by, count = 1, onOpen }: { player: Player; by: boolean; count?: number; onOpen: Opens }) {
  const items = useSpotifyQueue(plays && connected, media?.title, count), [next, ...later] = items ?? [];
  if (!plays) return null;
  if (!connected) return hostRole() !== "panel" ? null : <button type="button" className="mp-row" onClick={() => openSettings("integrations")}>
    <span className="mp-row-sign" aria-hidden="true"><Heart /></span><span className="mp-row-text"><strong>{t("Spotify verbinden")}</strong><small>{t("Für Lieblingssongs, Warteschlange und Playlists")}</small></span><ChevronRight aria-hidden="true" /></button>;
  if (!next) return <LibraryRow hand={hand} onOpen={onOpen} />;
  const library = t("Spotify-Bibliothek öffnen"), sign = (cover: string | null | undefined) => <span className="mp-row-sign" aria-hidden="true">{cover ? <img src={cover} alt="" draggable={false} /> : <ListMusic />}</span>;
  const row = <button type="button" className="mp-row" aria-haspopup="dialog" aria-label={next.name ? t("Als Nächstes: {title}. {library}", { title: next.name, library }) : library} data-calm={!hand.free("spotify.act") || undefined} onClick={(event) => { if (hand.look("spotify.act")) onOpen("library")(event); }}>
    {sign(next.cover)}
    <span className="mp-row-text"><small>{t("Als Nächstes")}</small><strong>{next.name}</strong>{by && next.artists && <small>{next.artists}</small>}</span>
    <ListMusic aria-hidden="true" /></button>;
  return later.length ? <div className="mp-queue">{row}<ul>{later.map((track, i) => <li key={(track.uri ?? "") + i} className="mp-row">{sign(track.cover)}<span className="mp-row-text"><strong>{track.name}</strong>{track.artists && <small>{track.artists}</small>}</span></li>)}</ul></div> : row;
}

/* ---- Music apps ---- */
/** px at the normal text size of one app with its name: as wide as the longest one, so they stand evenly. */
export function appTile(names: readonly string[]): number {
  const em = emWidth(580, 14);
  return Math.min(150, Math.max(86, ...names.map((name) => Math.ceil(em(name) * 14) + 20)));
}
/** px of an app without its name: a finger's size. */
const SIGN = 56;
/** px at the normal text size that the apps with their names take, and so many round buttons beside them. */
export const shelfWidth = (names: readonly string[], buttons: number): number => names.length * (appTile(names) + 8) - 8 + 56 * buttons;
/** The other apps to open; on the PC the pencil chooses which ones stand here. `named`: with their names under a heading, as long as all
 * of them have room; else their signs, and "+N" for those without a place. `room`: the row's width with the round buttons
 * beside them, px at the normal text size; 0: in a layer, where they take as many rows as they need. */
export function Apps({ apps, any, named, hand, library, room, least = 1, onOpen, onChoose, children }: { apps: readonly MusicApp[]; /** There are other apps than the players, shown here or taken off. */ any: boolean; named: boolean; hand: Hand; /** Spotify's library, while another player shows. */ library?: boolean; room: number; /** shelf.ts */ least?: number; onOpen: Opens; onChoose: () => void; children?: ReactNode }) {
  const { run, worked } = useDeckActions(), panel = hostRole() === "panel", title = panel ? t("Andere App öffnen") : t("Andere App am PC öffnen"), choice = t("Musik-Apps auswählen");
  const pencil = panel && any, listed = apps.length > 0 || pencil;
  if (!listed && !library) return null;
  const tile = appTile(apps.map((app) => t(app.name))), row = room && Math.max(1, room - 56 * least * (Number(!!library) + Number(pencil))), gap = 8 * least, words = named && shelf(apps.length, row, tile, gap) === apps.length, shown = apps.slice(0, shelf(apps.length, row, words ? tile : SIGN, gap)), rest = apps.length - shown.length;
  const start = (app: MusicApp) => { if (hand.may("media.launch")) void run("media.launch", { id: app.id }).then((opened) => { if (opened) worked(t("{title} wird gestartet …", { title: t(app.name) })); }); };
  return <section className="mp-apps" aria-label={title} data-named={words || undefined} data-all={!room || undefined}>
    {named && listed && <h3>{title}</h3>}
    {(listed || room > 0) && <div className="mp-shelf">
      {apps.length > 0 && <div className="mp-line" data-calm={!hand.free("media.launch") || undefined} style={{ "--tile": `${words ? tile : SIGN}px` } as CSSProperties}>{shown.map((app) => <button type="button" key={app.id} className="mp-app" aria-label={t("{name} öffnen", { name: t(app.name) })} title={t(app.name)} onClick={() => start(app)}>
        {app.icon ? <img src={app.icon} alt="" draggable={false} /> : <b aria-hidden="true">{t(app.name).slice(0, 1)}</b>}{words && <span>{t(app.name)}</span>}</button>)}
        {rest > 0 && <button type="button" className="mp-app mp-rest" aria-haspopup="dialog" aria-label={t("{n} weitere anzeigen", { n: rest })} title={t("{n} weitere anzeigen", { n: rest })} onClick={onOpen("apps")}><b>+{rest}</b></button>}</div>}
      {library && room > 0 && <button type="button" className="mp-edit" aria-haspopup="dialog" aria-label={t("Spotify-Bibliothek öffnen")} title={t("Spotify-Bibliothek öffnen")} data-calm={!hand.free("spotify.act") || undefined} onClick={(event) => { if (hand.look("spotify.act")) onOpen("library")(event); }}><ListMusic /></button>}
      {/* (Every app taken off this page: the way back in words.) */}
      {pencil && (apps.length ? <button type="button" className="mp-edit" aria-haspopup="dialog" aria-label={choice} title={choice} onClick={onChoose}><Pencil /></button>
        : <button type="button" className="secondary-button mp-choose" aria-haspopup="dialog" onClick={onChoose}><Pencil size={18} aria-hidden="true" />{choice}</button>)}
    </div>}
    {children}
  </section>;
}
/** "Apps" in the head of an upright or very low page. */
export function AppsKey({ named, onOpen }: { named: boolean; onOpen: Opens }) {
  const title = t("Player und Apps");
  return <button type="button" className="mp-appkey" aria-haspopup="dialog" aria-label={title} title={title} onClick={onOpen("apps")}><LayoutGrid aria-hidden="true" />{named && <span>{t("Apps")}</span>}</button>;
}
/** Every player and every app, in a layer of their own. */
export function AppsLayer({ media, apps, all, any, hand, tones, library, back, onClose, onOpen, onChoose }: LayerProps & { media: Media | undefined; apps: readonly MusicApp[]; all: readonly MusicApp[] | null; any: boolean; hand: Hand; library?: boolean; onOpen: Opens; onChoose: () => void }) {
  const { run } = useDeckActions(), choices = sourceChoices(media?.sessions, (source) => playerName(source, media)), playing = useOpenPlayers(media), panel = hostRole() === "panel";
  // What was picked is in sight on the page itself.
  const pick = (source: string | null) => { if (!hand.may("media.source")) return; onClose(); void run("media.source", { source }); };
  const row = (key: string, on: boolean, sign: ReactNode, label: string, note: string | null, act: () => void) => <button type="button" key={key} role="radio" aria-checked={on} className="mp-row" onClick={act}>
    {sign}<span className="mp-row-text"><strong>{label}</strong>{note && <small>{note}</small>}</span>{on && <Check aria-hidden="true" />}</button>;
  return <Layer title={t("Player und Apps")} icon={<LayoutGrid size={20} />} back={back} tones={tones} className="mp-both" onClose={onClose}>
    {choices.length > 0 && <section className="mp-pick"><h3 id="mp-pick">{t("Diesen Player zeigen")}</h3><div role="radiogroup" aria-labelledby="mp-pick" data-calm={!hand.free("media.source") || undefined}>
      {choices.map(({ source, label }) => row(source, source === media?.source && !!media.chosen, <PlayerSign source={source} label={label} apps={all} />, label, source === media?.source && !media.chosen ? t("Läuft gerade") : playsNow(playing.find((player) => player.source === source)), () => pick(source)))}
      {row("", !media?.chosen, <span className="mp-sign" aria-hidden="true"><Sparkles /></span>, t("Automatisch"), t("Laufende Musik zuerst"), () => pick(null))}</div></section>}
    <Apps apps={apps} any={any} named hand={hand} library={library} room={0} onOpen={onOpen} onChoose={onChoose}>
      {library && <LibraryRow hand={hand} className="mp-shelf-row" onOpen={onOpen} />}
      {!panel && any && <p className="mp-note">{t("Welche Apps hier stehen, wählst du am PC.")}</p>}</Apps>
  </Layer>;
}
/** The apps found on the PC; a still picture of a card asks for nothing. */
export const useApps = () => useMusicApps(!useContext(StillPreviewContext));

/* ---- The output device (the volume: Loudness.tsx) ---- */
/** Its own volume, and the devices there are. */
export function OutputLayer({ onMixer, ...props }: LayerProps & { onMixer?: () => void }) {
  const out = useOutput(), { onClose } = props, gone = useEffectEvent(() => { if (!out) onClose(); });
  // It is gone (headphones unplugged, no audio at all): the list closes with it.
  useEffect(() => { gone(); }, [out]);
  if (!out) return null;
  return <Layer title={t("Ausgabegerät")} subtitle={out.name} icon={<Speaker size={20} />} {...props}>
    <div className="mp-fader mp-output"><OutputFader out={out} /></div>
    <AudioDevices flow="Render" />
    {onMixer && <button type="button" className="secondary-button mp-mixer" onClick={() => { onClose(); onMixer(); }}><SlidersVertical size={18} aria-hidden="true" />{t("Mixer öffnen")}</button>}
  </Layer>;
}
