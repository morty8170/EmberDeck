// Optional Spotify extension of the media view (own Spotify app, see Einstellungen → Integrationen): queue, playlists,
// liked songs, recently played, devices and search. The universal Windows media controls work without any of this.
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Heart, ListMusic, Music2 } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { call } from "./bridge";
import { startPolling } from "./polling";
import { t } from "./i18n";
import { inCard, lazyPart } from "./lazyPart";
import type { CommandArgs } from "./commands";
import { hostRole } from "./transport";
import { StillPreviewContext, useWidgetArgs } from "./widgetContext";

export type Track = { uri?: string; name?: string; artists?: string; album?: string; cover?: string | null; duration?: number };
export type Playlist = { uri?: string; name?: string; owner?: string; count?: number; cover?: string | null };
export type Device = { id?: string; name?: string; type?: string; active: boolean; volume?: number | null; restricted: boolean };
export type SpotifyStatus = { clientId?: string | null; connected: boolean; user?: string | null; premium?: boolean | null; redirectUri: string; signingIn: boolean; problem?: string | null; checking?: boolean };
/** A library list the host kept because Spotify did not answer: the reason and when the list was loaded. */
export type Stale = { stale?: string; at?: string };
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
export function noteDisconnect(result?: { connected?: boolean } | null) {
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
export const spotifyArgs = <A extends CommandArgs<"spotify.read">>(deviceArgs: ReturnType<typeof useWidgetArgs>, args: A): A =>
  deviceArgs(args, ["part", "query"] as (keyof A)[]);

/** Heart for the track Spotify is playing right now (add to / remove from liked songs). Shown only with a connected
 * Spotify account while Spotify is the playing app; it checks that Spotify's track is the one on screen. */
export function SpotifyHeart({ title, className = "", size = 22 }: { title?: string; className?: string; size?: number }) {
  const { run, worked } = useDeckActions();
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
          worked(liked ? t("Aus Lieblingssongs entfernt.") : t("Zu Lieblingssongs hinzugefügt."));
        }
      } finally { setBusy(false); }
    }}><Heart size={size} fill={liked ? "currentColor" : "none"} /></button>;
}
/** The next titles of Spotify's queue, for the media page and large media cards (`title`: the one that plays; another one asks
 * again). Quiet: when Spotify does not answer, there are none (no error toast every minute); the Spotify library shows the reason. */
export function useSpotifyQueue(ask: boolean, title: string | undefined, count: number): Track[] | null {
  const [items, setItems] = useState<Track[] | null>(null);
  const deviceArgs = useWidgetArgs();
  useEffect(() => {
    if (!ask) { setItems(null); return; }
    let live = true;
    const load = () => void call("spotify.read", spotifyArgs(deviceArgs, { part: "queue" }))
      .then((r) => { if (live) { noteDisconnect(r); setItems(r?.items?.slice(0, count) ?? null); } })
      .catch(() => { if (live) setItems(null); });
    const stop = startPolling(load, 60_000);
    return () => { live = false; stop(); };
  }, [ask, title, count, deviceArgs]);
  return items;
}
export function SpotifyNext({ title, count = 3 }: { title?: string; count?: number }) {
  const items = useSpotifyQueue(true, title, count);
  if (!items?.length) return null;
  return <div className="sp-next" role="group" aria-label={t("Als Nächstes")}>
    <small>{t("Als Nächstes")}</small>
    {items.map((track, i) => <div key={(track.uri ?? "") + i} className="sp-next-row">
      <Cover src={track.cover} /><span className="sp-text"><strong>{track.name}</strong><small>{track.artists}</small></span>
    </div>)}
  </div>;
}
/** Opens the Spotify library (queue, playlists, liked songs, devices) from a media card. The card holds it: turning the device or
 * another size can take the button away, and the library stays. */
export function SpotifyLibraryButton({ className = "", onOpen }: { className?: string; onOpen: () => void }) {
  return <button className={`icon-button ${className}`} aria-haspopup="dialog" aria-label={t("Spotify-Bibliothek öffnen")} title={t("Spotify-Bibliothek")} onClick={onOpen}><ListMusic size={20} /></button>;
}
export function Cover({ src }: { src?: string | null }) {
  return <span className="sp-cover">{src ? <img src={src} alt="" draggable={false} /> : <Music2 size={18} />}</span>;
}
/** The library (media/Library.tsx) in its window or sheet: loaded with the first tap. */
export const SpotifyLibrary = lazyPart(() => import("./media/Library").then((m) => m.SpotifyLibrary), inCard);
