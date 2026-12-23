// Optional Spotify extension of the media view (own Spotify app, see Einstellungen → Integrationen): queue, playlists,
// liked songs, recently played, devices and search. The universal Windows media controls work without any of this.
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Heart, Info, ListMusic, ListPlus, LoaderCircle, Monitor, Play, Search, Smartphone, Speaker, Laptop, Music2 } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { call } from "./bridge";
import { startPolling } from "./polling";
import { Dialog } from "./dialogs";
import { openSettings } from "./SteamFriends";
import { locale, t } from "./i18n";
import { filterTracks, playlistNote, playlistPlayArgs, type PlaylistItems } from "./spotifyPlaylist";
import type { CommandArgs, ResultOf } from "./commands";
import { hostRole } from "./transport";
import { StillPreviewContext, useWidgetArgs } from "./widgetContext";

export type Track = { uri?: string; name?: string; artists?: string; album?: string; cover?: string | null; duration?: number };
export type Playlist = { uri?: string; name?: string; owner?: string; count?: number; cover?: string | null };
export type Device = { id?: string; name?: string; type?: string; active: boolean; volume?: number | null; restricted: boolean };
export type SpotifyStatus = { clientId?: string | null; connected: boolean; user?: string | null; premium?: boolean | null; redirectUri: string; signingIn: boolean; problem?: string | null; checking?: boolean };
/** What Spotify plays right now ("spotify.read" part "player"); liked: null = Spotify did not say. */
export type SpotifyPlayer = { active: boolean; playing: boolean; device?: Device | null; track?: Track | null; liked: boolean | null; premium?: boolean | null; user?: string | null };

let known: SpotifyStatus | null = null;
const listeners = new Set<() => void>();
function subscribeStatus(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
/** What Spotify itself refuses: the saved sign-in is still there but no longer works. Every other cause belongs to the
 * attempt that failed (time ran out, cancelled, port in use): an account that was connected before stays connected. */
const refusals = new Set(["notAllowedUser", "ownerNoPremium", "clientUnknown"]);
type Connection = Pick<SpotifyStatus, "connected" | "problem" | "signingIn" | "checking">;
export const spotifyRefused = (status: Connection) => !status.signingIn && !status.checking && !!status.problem && refusals.has(status.problem);
/** Connected as far as EmberDeck knows: signed in and not refused. */
export const spotifyUsable = (status: Connection | null) => !!status?.connected && !spotifyRefused(status);
function connectedStatus() { return spotifyUsable(known); }
export function setSpotifyStatus(status: SpotifyStatus | null) { known = status; listeners.forEach((l) => l()); }
function noteDisconnect(result?: { connected?: boolean } | null) {
  if (result?.connected === false && known?.connected) setSpotifyStatus({ ...known, connected: false });
}
export function isSpotifySource(media: { source?: string | null; appName?: string | null }) {
  return /spotify/i.test(media.source ?? "") || /spotify/i.test(media.appName ?? "");
}

type DeviceArgs = ReturnType<typeof useWidgetArgs>;
/** The Spotify parts on a phone or the preview that wait for the account, each with its widget's arguments. */
const askers = new Map<symbol, DeviceArgs>();
let stopAsking: (() => void) | undefined;
let turn = 0;
/** One poll for the whole device (review H1 M-3b): one spotify.read per round, with the arguments of one waiting part
 * after the other (a part whose widget has no media area cannot answer; the next round uses the next part). */
function askForAccount(key: symbol, args: DeviceArgs) {
  askers.set(key, args);
  stopAsking ??= startPolling(() => {
    const all = [...askers.values()];
    if (known?.connected || !all.length) return;
    const args = all[turn++ % all.length];
    void call("spotify.read", args({ part: "player" }, ["part"]))
      .then((r) => { if (r) setSpotifyStatus({ connected: r.connected !== false, redirectUri: "", signingIn: false }); })
      // Not answered now: the next round asks again.
      .catch(() => undefined);
  }, 30_000);
  return () => {
    askers.delete(key);
    if (!askers.size) { stopAsking?.(); stopAsking = undefined; }
  };
}

/** True when a Spotify account is connected (read once from the host, updated by the integration settings). */
export function useSpotifyConnected() {
  const { run } = useDeckActions();
  const deviceArgs = useWidgetArgs();
  const still = useContext(StillPreviewContext);
  const connected = useSyncExternalStore(subscribeStatus, connectedStatus) && !still;
  useEffect(() => {
    if (still) return;
    // The integrations are the PC's settings: the panel reads them (and learns changes from the integration settings);
    // a phone or the preview asks Spotify's player itself (quietly; no answer just leaves the Spotify extras away).
    let stop: (() => void) | undefined;
    if (hostRole() === "panel") {
      if (!known) void run("integrations.status").then((r) => { if (!known && r?.spotify) setSpotifyStatus(r.spotify); });
    } else {
      // No answer (the link is not open yet, Spotify is offline, no media area for this device): the Spotify extras stay
      // away for now and the question is asked again until the account answers as connected (bug 0.31.1: a first
      // failed read left the sheet of a phone without heart, queue and library for good).
      stop = askForAccount(Symbol("spotify"), deviceArgs);
    }
    return stop;
  }, [run, deviceArgs, still]);
  return connected;
}
/** spotify.read's arguments: on a phone with the widget's id (widgetContext.ts), part and query kept. */
const spotifyArgs = <A extends CommandArgs<"spotify.read">>(deviceArgs: ReturnType<typeof useWidgetArgs>, args: A): A =>
  deviceArgs(args, ["part", "query"] as (keyof A)[]);

/** Heart for the track Spotify is playing right now (add to / remove from liked songs). Shown only with a connected
 * Spotify account while Spotify is the playing app; it checks that Spotify's track is the one on screen. */
export function SpotifyHeart({ title, className = "", size = 22 }: { title?: string; className?: string; size?: number }) {
  const { run, toast } = useDeckActions();
  const connected = useSpotifyConnected();
  const deviceArgs = useWidgetArgs();
  const [player, setPlayer] = useState<{ track?: Track | null; liked: boolean | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!connected || !title) { setPlayer(null); return; }
    let live = true;
    // Quiet like SpotifyNext: when Spotify does not answer (offline, a pause Spotify asked for), the heart simply goes
    // away instead of a toast every 30 s; errors are shown only for a tap on it. liked: null = Spotify did not say.
    const load = () => void call("spotify.read", spotifyArgs(deviceArgs, { part: "player" }))
      .then((r) => { if (live) { noteDisconnect(r); setPlayer(r ?? null); } })
      .catch(() => { if (live) setPlayer(null); });
    const stop = startPolling(load, 30_000);
    return () => { live = false; stop(); };
  }, [connected, title, deviceArgs]);
  const track = player?.track;
  if (!connected || !player || !track?.uri || (title && track.name && track.name.toLowerCase() !== title.toLowerCase())) return null;
  const liked = player.liked;
  // Unknown (Spotify paused the check): dimmed and not tappable, so a liked song is not liked again by mistake.
  if (liked === null) return <button className={`icon-button sp-heart unknown ${className}`} disabled aria-label={t("Ob der Song in den Lieblingssongs ist, meldet Spotify gerade nicht.")}
    title={t("Ob der Song in den Lieblingssongs ist, meldet Spotify gerade nicht.")}><Heart size={size} fill="none" /></button>;
  return <button className={`icon-button sp-heart ${liked ? "active" : ""} ${className}`} aria-pressed={liked} disabled={busy}
    aria-label={liked ? t("Aus Lieblingssongs entfernen") : t("Zu Lieblingssongs hinzufügen")}
    onClick={async () => {
      setBusy(true);
      try {
        if (await run("spotify.act", { action: liked ? "unlike" : "like", uri: track.uri }) !== undefined) {
          setPlayer({ ...player, liked: !liked });
          toast(liked ? t("Aus Lieblingssongs entfernt.") : t("Zu Lieblingssongs hinzugefügt."));
        }
      } finally { setBusy(false); }
    }}><Heart size={size} fill={liked ? "currentColor" : "none"} /></button>;
}
/** The next titles of Spotify's queue, for large media cards. Quiet: when Spotify does not answer, it simply stays
 * away (no error toast every minute); the Spotify library shows the reason. */
export function SpotifyNext({ title, count = 3 }: { title?: string; count?: number }) {
  const [items, setItems] = useState<Track[] | null>(null);
  const deviceArgs = useWidgetArgs();
  useEffect(() => {
    let live = true;
    const load = () => void call("spotify.read", spotifyArgs(deviceArgs, { part: "queue" }))
      .then((r) => { if (live) { noteDisconnect(r); setItems(r?.items?.slice(0, count) ?? null); } })
      .catch(() => { if (live) setItems(null); });
    const stop = startPolling(load, 60_000);
    return () => { live = false; stop(); };
  }, [title, count, deviceArgs]);
  if (!items?.length) return null;
  return <div className="sp-next" role="group" aria-label={t("Als Nächstes")}>
    <small>{t("Als Nächstes")}</small>
    {items.map((track, i) => <div key={(track.uri ?? "") + i} className="sp-next-row">
      <Cover src={track.cover} /><span className="sp-text"><strong>{track.name}</strong><small>{track.artists}</small></span>
    </div>)}
  </div>;
}
/** Opens the Spotify library (queue, playlists, liked songs, devices) from a media card. */
export function SpotifyLibraryButton({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className={`icon-button ${className}`} aria-label={t("Spotify-Bibliothek öffnen")} title={t("Spotify-Bibliothek")} onClick={() => setOpen(true)}><ListMusic size={20} /></button>
    {open && <SpotifyLibrary onClose={() => setOpen(false)} />}
  </>;
}
/** While Spotify plays without a connected account: a short way to the optional connection (liked songs, queue …). */
export function SpotifyConnectHint() {
  const connected = useSpotifyConnected();
  if (connected) return null;
  return <button className="text-button sp-connect-hint" onClick={() => openSettings("integrations")}>
    <Heart size={15} />{t("Spotify verbinden für Lieblingssongs, Warteschlange und Playlists")}</button>;
}

type Part = "queue" | "playlists" | "liked" | "recent" | "devices" | "search";
/** A library list the host kept because Spotify did not answer: the reason and when the list was loaded. */
export type Stale = { stale?: string; at?: string };
/** Shown above a kept list: why it is not fresh and from when it is. */
function StaleNote({ data }: { data: Stale | null }) {
  if (!data?.stale) return null;
  const at = data.at ? new Date(data.at) : null;
  return <p className="info-box">{t(data.stale)}{at && !Number.isNaN(at.getTime())
    ? " " + t("Gezeigt wird die Liste von {time} Uhr.", { time: at.toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }) : ""}</p>;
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

function Cover({ src }: { src?: string | null }) {
  return <span className="sp-cover">{src ? <img src={src} alt="" draggable={false} /> : <Music2 size={18} />}</span>;
}
function TrackRow({ track, onPlay, onQueue, onUnlike }: { track: Track; onPlay?: () => void; onQueue?: () => void; onUnlike?: () => void }) {
  return <div className="sp-row">
    <Cover src={track.cover} />
    <span className="sp-text"><strong>{track.name}</strong><small>{[track.artists, track.album].filter(Boolean).join(" · ")}</small></span>
    {onUnlike && <button className="icon-button small sp-heart active" aria-pressed="true" aria-label={t("{name} aus Lieblingssongs entfernen", { name: track.name ?? "" })} onClick={onUnlike}><Heart size={18} fill="currentColor" /></button>}
    {onQueue && <button className="icon-button small" aria-label={t("{name} zur Warteschlange", { name: track.name ?? "" })} onClick={onQueue}><ListPlus size={18} /></button>}
    {onPlay && <button className="icon-button small" aria-label={t("{name} abspielen", { name: track.name ?? "" })} onClick={onPlay}><Play size={17} /></button>}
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
      <button className="secondary-button" onClick={() => void act(playlistPlayArgs(uri), t("{name} wird abgespielt.", { name: playlist.name ?? "" }))}>
        <Play size={17} />{t("Alles abspielen")}</button>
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
  const { run, toast } = useDeckActions();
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
  const act = async (args: CommandArgs<"spotify.act">, done?: string) => {
    const result = await run("spotify.act", args);
    if (result !== undefined) { if (done) toast(done); window.setTimeout(() => setStamp((n) => n + 1), 600); }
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
  return <Dialog wide title="Spotify" subtitle={t("Bibliothek und Warteschlange")} icon={<ListMusic size={22} />} onClose={onClose}>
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
  </Dialog>;
}
