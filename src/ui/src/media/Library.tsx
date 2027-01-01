// The Spotify library: queue, playlists, liked songs, recently played, devices and search, for a connected account (../Spotify.tsx). It opens
// from "Als Nächstes" and "Apps" of the player and from a card's button, in the player's own room and colours: a window on the PC, a
// sheet on a phone or tablet. It loads with the first tap.
import { useEffect, useState } from "react";
import { ArrowLeft, Heart, Info, Laptop, ListMusic, ListPlus, LoaderCircle, Monitor, Play, Search, Smartphone, Speaker } from "lucide-react";
import { call } from "../bridge";
import type { CommandArgs, ResultOf } from "../commands";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { startPolling } from "../polling";
import { Cover, noteDisconnect, spotifyArgs, type Playlist, type Stale, type Track } from "../Spotify";
import { filterTracks, playlistNote, playlistPlayArgs, type PlaylistItems } from "../spotifyPlaylist";
import { openSettings } from "../SteamFriends";
import { hostRole } from "../transport";
import { useWidgetArgs } from "../widgetContext";
import { accentVars, useCoverLook } from "./coverTones";
import { Layer } from "./parts";
import { useHand } from "./usePlayer";
import "./library.css";
import { timeOfDay } from "../calendarTime";

type Part = "queue" | "playlists" | "liked" | "recent" | "devices" | "search";
/** Shown above a kept list: why it is not fresh and from when it is. */
function StaleNote({ data }: { data: Stale | null }) {
  if (!data?.stale) return null;
  const at = data.at ? new Date(data.at) : null;
  return <p className="info-box">{t(data.stale)}{at && !Number.isNaN(at.getTime())
    ? " " + t("Gezeigt wird die Liste von {time}.", { time: timeOfDay(at.getTime()) }) : ""}</p>;
}
/** One list of the library, typed by the command map for this part. */
type PartAnswer<P extends Part> = ResultOf<"spotify.read", { part: P }> & Stale;
function usePart<P extends Part>(part: P, active: boolean, query = "", stamp = 0) {
  const [data, setData] = useState<PartAnswer<P> | null>(null);
  const [error, setError] = useState("");
  const deviceArgs = useWidgetArgs();
  useEffect(() => {
    if (!active) return;
    if (part === "search" && !query.trim()) { setData(null); return; }
    let live = true;
    setError("");
    // The real reason (for example Spotify asking for a pause until a certain time) instead of a general text.
    const timer = window.setTimeout(() => void call("spotify.read", spotifyArgs(deviceArgs, { part, query }))
      // `part` is one value here, the map's answer for it (TypeScript cannot narrow the generic answer by itself). No
      // connected account comes as a normal empty answer and is shown as the reason, as before.
      .then((r) => { if (!live) return; if (r?.connected === false) { noteDisconnect(r); setData(null); setError(t("Spotify ist nicht verbunden.")); } else setData((r as PartAnswer<P> | undefined) ?? null); })
      .catch((e: unknown) => { if (!live) return; setData(null); setError(e instanceof Error && e.message ? t(e.message) : t("Spotify ist gerade nicht erreichbar.")); }),
      part === "search" ? 400 : 0);
    return () => { live = false; window.clearTimeout(timer); };
  }, [part, active, query, stamp, deviceArgs]);
  return { data, error };
}

function TrackRow({ track, onPlay, onQueue, onUnlike }: { track: Track; onPlay?: () => void; onQueue?: () => void; onUnlike?: () => void }) {
  return <div className="sp-row">
    <Cover src={track.cover} />
    <span className="sp-text"><strong>{track.name}</strong><small>{[track.artists, track.album].filter(Boolean).join(" · ")}</small></span>
    {onUnlike && <button className="icon-button small sp-heart active" aria-pressed="true" aria-label={t("{name} aus Lieblingssongs entfernen", { name: track.name ?? "" })} onClick={onUnlike}><Heart size={18} fill="currentColor" /></button>}
    {onQueue && <button className="icon-button small" aria-label={t("{name} zur Warteschlange", { name: track.name ?? "" })} onClick={onQueue}><ListPlus size={18} /></button>}
    {onPlay && <button className="icon-button small" aria-label={t("{name} abspielen", { name: track.name ?? "" })} onClick={onPlay}><Play size={18} fill="currentColor" /></button>}
  </div>;
}
/** An opened playlist: its songs (owned or collaborative playlists; Spotify withholds the songs of other playlists from
 * own apps since 2026, then a hint instead), "Alles abspielen" and a tapped song played inside the playlist. Read once
 * when opened; the host keeps the list for a minute. */
function PlaylistView({ playlist, onBack, act, onQueue }: { playlist: Playlist; onBack: () => void; act: (args: CommandArgs<"spotify.act">, done?: string) => Promise<void>; onQueue: (track: Track) => void }) {
  const [data, setData] = useState<PlaylistItems<Track> | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const deviceArgs = useWidgetArgs();
  useEffect(() => {
    let live = true;
    setData(null); setError(""); setFilter("");
    void call("spotify.read", spotifyArgs(deviceArgs, { part: "playlist", query: playlist.uri }))
      .then((r) => { if (!live) return; if (r?.connected === false) { noteDisconnect(r); setError(t("Spotify ist nicht verbunden.")); } else setData(r ?? null); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error && e.message ? t(e.message) : t("Spotify ist gerade nicht erreichbar.")); });
    return () => { live = false; };
  }, [playlist.uri, deviceArgs]);
  const uri = playlist.uri ?? "";
  const note = playlistNote(data);
  const shown = filterTracks(data?.items ?? [], filter);
  return <div className="sp-playlist">
    <div className="sp-now sp-playlist-head">
      <button className="icon-button" aria-label={t("Zurück zu den Playlists")} onClick={onBack}><ArrowLeft size={20} /></button>
      <Cover src={playlist.cover} />
      <span className="sp-text"><strong>{playlist.name}</strong><small>{[playlist.owner, playlist.count != null ? t("{n} Titel", { n: playlist.count }) : null].filter(Boolean).join(" · ")}</small></span>
      <button className="primary-button" onClick={() => void act(playlistPlayArgs(uri), t("{name} wird abgespielt.", { name: playlist.name ?? "" }))}>
        <Play size={17} fill="currentColor" />{t("Alles abspielen")}</button>
    </div>
    {note && <p className="info-box">{t(note.text, note.vars)}</p>}
    <StaleNote data={data} />
    {!data ? (error ? <p className="info-box warn">{error}</p> : <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>)
      : data.items.length ? <>
        <input type="search" className="sp-filter" value={filter} placeholder={t("Filtern …")} aria-label={t("Filtern")} onChange={(e) => setFilter(e.target.value)} />
        <div className="sp-list">{shown.map((tr, i) => <TrackRow key={(tr.uri ?? "") + i} track={tr} onQueue={() => onQueue(tr)}
          onPlay={() => void act(playlistPlayArgs(uri, tr.uri), t("{name} wird abgespielt.", { name: tr.name ?? "" }))} />)}</div>
      </> : !data.denied && <p className="muted">{t("Diese Playlist ist leer.")}</p>}
  </div>;
}
const deviceIcon = (type?: string) => type === "Smartphone" ? Smartphone : type === "Computer" ? Laptop : type === "Speaker" ? Speaker : Monitor;

export function SpotifyLibrary({ onClose }: { onClose: () => void }) {
  const { run, worked } = useDeckActions(), hand = useHand(), look = useCoverLook(useSnapshot((s) => s.media?.available ? s.media.cover : null));
  const [part, setPart] = useState<Part>("queue");
  const [query, setQuery] = useState("");
  const [stamp, setStamp] = useState(0);
  const [player, setPlayer] = useState<{ track?: Track | null; liked: boolean | null; active: boolean } | null>(null);
  const deviceArgs = useWidgetArgs();
  useEffect(() => {
    let live = true;
    // Quiet: while Spotify does not answer, the tabs already say why; a message every 15 s would only repeat it.
    // Actions (play, heart) still report their errors.
    const load = () => void run("spotify.read", spotifyArgs(deviceArgs, { part: "player" }), { quiet: true }).then((r) => { if (live) { noteDisconnect(r); setPlayer(r ?? null); } });
    const stop = startPolling(load, 15_000);
    return () => { live = false; stop(); };
  }, [run, stamp, deviceArgs]);
  // Asked for every action: the preview shows the library and never sends, and a right can be withdrawn while it is open.
  const act = async (args: CommandArgs<"spotify.act">, done?: string) => {
    if (!hand.may("spotify.act")) return;
    const result = await run("spotify.act", args);
    if (result !== undefined) { if (done) worked(done); window.setTimeout(() => setStamp((n) => n + 1), 600); }
  };
  const queue = usePart("queue", part === "queue", "", stamp);
  const playlists = usePart("playlists", part === "playlists", "", stamp);
  const liked = usePart("liked", part === "liked", "", stamp);
  const recent = usePart("recent", part === "recent", "", stamp);
  const devices = usePart("devices", part === "devices", "", stamp);
  const search = usePart("search", part === "search", query, stamp);
  const [filter, setFilter] = useState("");
  // A playlist opened from Playlists or Search: its songs replace the tab content until "back" or another tab.
  const [opened, setOpened] = useState<Playlist | null>(null);
  const tabs: [Part, string][] = [["queue", t("Warteschlange")], ["playlists", t("Playlists")], ["liked", t("Lieblingssongs")], ["recent", t("Zuletzt gehört")], ["devices", t("Geräte")], ["search", t("Suche")]];
  const loading = <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Wird geladen …")}</p>;
  const match = (text?: string) => !filter.trim() || (text ?? "").toLowerCase().includes(filter.trim().toLowerCase());
  // With a list (liked songs): Spotify plays on with the songs after the tapped one, as in the Spotify app.
  const playTrack = (track: Track, list?: Track[]) => void act({ action: "play", uri: track.uri, ...(list ? { uris: list.map((x) => x.uri).filter((uri): uri is string => !!uri) } : {}) },
    t("{name} wird abgespielt.", { name: track.name ?? "" }));
  const likedShown = liked.data?.items.filter((tr) => match(`${tr.name} ${tr.artists}`)) ?? [];
  const queueTrack = (track: Track) => void act({ action: "queue", uri: track.uri }, t("{name} steht in der Warteschlange.", { name: track.name ?? "" }));
  return <Layer wide room title="Spotify" subtitle={t("Bibliothek und Warteschlange")} icon={<ListMusic size={22} />} tones={accentVars(look)} className="sp-library" onClose={onClose}>
    {player?.track && <div className="sp-now">
      <Cover src={player.track.cover} />
      <span className="sp-text"><small>{t("Läuft gerade")}</small><strong>{player.track.name}</strong><small>{player.track.artists}</small></span>
      <button className={`icon-button ${player.liked ? "active" : ""}`} aria-pressed={player.liked ?? undefined} disabled={player.liked === null} aria-label={player.liked ? t("Aus Lieblingssongs entfernen") : t("Zu Lieblingssongs hinzufügen")}
        onClick={() => void act({ action: player.liked ? "unlike" : "like", uri: player.track!.uri }, player.liked ? t("Aus Lieblingssongs entfernt.") : t("Zu Lieblingssongs hinzugefügt."))}>
        <Heart size={20} fill={player.liked ? "currentColor" : "none"} /></button>
    </div>}
    <div className="settings-strip" role="tablist" aria-label={t("Bereiche")}>
      {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={part === id} className={part === id ? "active" : ""} onClick={() => { setPart(id); setFilter(""); setOpened(null); }}>{label}</button>)}
    </div>
    <div className="sp-part">
    {opened ? <PlaylistView playlist={opened} onBack={() => setOpened(null)} act={act} onQueue={queueTrack} /> : <>
    {(part === "playlists" || part === "liked") && <input type="search" className="sp-filter" value={filter} placeholder={t("Filtern …")} aria-label={t("Filtern")} onChange={(e) => setFilter(e.target.value)} />}
    {(part === "playlists" || part === "liked" || part === "recent") && <StaleNote data={{ playlists, liked, recent }[part].data} />}
    {part === "queue" && (!queue.data ? (queue.error ? <p className="info-box warn">{queue.error}</p> : loading)
      : <div className="sp-list">
        {queue.data.current && <><h3>{t("Jetzt")}</h3><TrackRow track={queue.data.current} /></>}
        <h3>{t("Als Nächstes")}</h3>
        {queue.data.items.length ? queue.data.items.map((tr, i) => <TrackRow key={i} track={tr} onPlay={() => playTrack(tr)} />) : <p className="muted">{t("Die Warteschlange ist leer.")}</p>}
      </div>)}
    {part === "playlists" && (!playlists.data ? (playlists.error ? <p className="info-box warn">{playlists.error}</p> : loading)
      : <div className="sp-grid">{playlists.data.items.filter((p) => match(p.name)).map((p) => <button key={p.uri} className="sp-tile" aria-label={t("Playlist {name} öffnen", { name: p.name ?? "" })} onClick={() => setOpened(p)}>
        <Cover src={p.cover} /><strong>{p.name}</strong><small>{[p.owner, p.count != null ? t("{n} Titel", { n: p.count }) : null].filter(Boolean).join(" · ")}</small></button>)}</div>)}
    {part === "liked" && (!liked.data ? (liked.error ? <p className="info-box warn">{liked.error}</p> : loading)
      : liked.data.items.length ? <div className="sp-list">{likedShown.map((tr, i) => <TrackRow key={tr.uri ?? i} track={tr} onPlay={() => playTrack(tr, likedShown)} onQueue={() => queueTrack(tr)}
        onUnlike={() => void act({ action: "unlike", uri: tr.uri }, t("Aus Lieblingssongs entfernt."))} />)}</div>
        : <p className="muted">{t("Noch keine Lieblingssongs. Mit dem Herz beim laufenden Titel hinzufügen.")}</p>)}
    {part === "recent" && (!recent.data ? (recent.error ? <p className="info-box warn">{recent.error}</p> : loading)
      : <div className="sp-list">{recent.data.items.map((tr, i) => <TrackRow key={i} track={tr} onPlay={() => playTrack(tr)} onQueue={() => queueTrack(tr)} />)}</div>)}
    {part === "devices" && (!devices.data ? (devices.error ? <p className="info-box warn">{devices.error}</p> : loading)
      : devices.data.items.length ? <div className="sp-list">{devices.data.items.map((d) => { const Icon = deviceIcon(d.type); return <button key={d.id} className={`sp-row device ${d.active ? "active" : ""}`} disabled={d.restricted || d.active}
        onClick={() => void act({ action: "device", id: d.id, play: true }, t("Wiedergabe auf {name}.", { name: d.name ?? "" }))}>
        <span className="sp-cover"><Icon size={18} /></span><span className="sp-text"><strong>{d.name}</strong><small>{d.active ? t("Aktiv") : d.restricted ? t("Nicht steuerbar") : t("Hierhin wechseln")}</small></span></button>; })}</div>
        : <p className="muted">{t("Kein Gerät gefunden. Spotify auf einem Gerät öffnen.")}</p>)}
    {part === "search" && <>
      <label className="field sp-search"><span className="sr-only">{t("Spotify durchsuchen")}</span>
        <input type="search" autoFocus value={query} placeholder={t("Titel, Künstler oder Playlist")} onChange={(e) => setQuery(e.target.value)} /></label>
      {!query.trim() ? <p className="muted"><Search size={15} /> {t("Spotify zeigt für eigene Apps höchstens 10 Treffer je Art.")}</p>
        : !search.data ? (search.error ? <p className="info-box warn">{search.error}</p> : loading)
        : <div className="sp-list">
          {search.data.items.map((tr, i) => <TrackRow key={i} track={tr} onPlay={() => playTrack(tr)} onQueue={() => queueTrack(tr)} />)}
          {/* The host leaves `playlists` out for a search it does not send (empty or over 100 characters). */}
          {(search.data.playlists ?? []).map((p) => <button key={p.uri} className="sp-row" aria-label={t("Playlist {name} öffnen", { name: p.name ?? "" })} onClick={() => setOpened(p)}>
            <Cover src={p.cover} /><span className="sp-text"><strong>{p.name}</strong><small>{t("Playlist")} · {p.owner}</small></span></button>)}
        </div>}
    </>}
    </>}
    <p className="muted sp-note"><Info size={14} /> {t("Abspielen, Warteschlange und Gerätewechsel brauchen Spotify Premium.")}{" "}
      {/* The settings are the PC's: a phone, a tablet or the preview has none to open. */}
      {hostRole() === "panel" && <button className="text-button" onClick={() => { onClose(); openSettings("integrations"); }}>{t("Spotify-Einstellungen")}</button>}</p>
    </div>
  </Layer>;
}
