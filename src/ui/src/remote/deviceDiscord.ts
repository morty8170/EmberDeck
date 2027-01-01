// What the PC's Discord tells a phone or tablet for its page, its card and its menu: the PC's favourites, its servers and the
// voice channels of one of them. Every id is a handle of one session with the PC, so a new session (back from the lock screen,
// another network) reads again and nothing is asked with an old one. "failed": the PC did not answer – said as such, never as
// "none". The preview on the PC has the PC's own profile and asks for nothing.
import { useEffect, useMemo, useRef, useState } from "react";
import type { DiscordFavorite } from "../commands";
import { useDeckActions, useProfile } from "../DeckContext";
import { useJoin, useWayBack } from "../discord/calls";
import type { Place } from "../discord/Channels";
import type { Channel, Server } from "../DiscordText";
import { t } from "../i18n";
import { hostRole } from "../transport";
import { useLinkState } from "./useLink";

/** The one with the PC an answer is from (remoteLink.ts sessionAt); the next one refuses its handles. */
export type Session = number | null | undefined;

/** The PC's favourites: null while they are read. `stale`: the link is coming back, or these are still the handles of the session
 * before. `read` asks again (the PC may have others by now), `again` after a failure, `keep` takes the PC's new list after a star. */
export interface FavoriteList { channels: DiscordFavorite[] | "failed" | null; stale: boolean; read: () => void; again: () => void; keep: (channels: DiscordFavorite[]) => void }
interface Favorites { session: Session; channels: DiscordFavorite[] | "failed" }
/** The last list, so a card that comes back does not start empty. */
let known: Favorites | null = null;
/** Tests only: no favourites of one test reach the next. */
export function forgetFavoritesForTests() { known = null; }
/** `wanted`: something shows them. */
export function useFavorites(wanted: boolean): FavoriteList {
  const { run } = useDeckActions(), saved = useProfile().settings.discordFavorites, link = useLinkState(), session = link?.sessionAt;
  const [answer, setAnswer] = useState(known), [attempt, setAttempt] = useState(0), preview = hostRole() === "preview";
  const current = useRef(session);
  current.current = session;
  useEffect(() => {
    if (!wanted || hostRole() !== "remote") return;
    let live = true;
    void run("discord.action", { action: "favorites" }, { quiet: true }).then((reply) => {
      if (!live) return;
      if (Array.isArray(reply?.channels)) known = { session, channels: reply.channels };
      // (This session's list stays good when reading it once more fails.)
      setAnswer(known && known.session === session ? known : { session, channels: "failed" });
    });
    return () => { live = false; };
  }, [run, attempt, session, wanted]);
  const read = () => setAttempt((n) => n + 1);
  return { channels: preview ? saved ?? [] : answer?.channels ?? null, stale: !preview && (link?.state !== "open" || (!!answer && answer.session !== session)),
    read, again: () => { setAnswer(null); read(); }, keep: (channels) => { if (current.current === session) setAnswer(known = { session, channels }); } };
}

/** The last list, so the menu does not start empty every time. */
let knownServers: { session: Session; guilds: Server[] } | null = null;
/** Tests only: no servers of one test reach the next. */
export function forgetServersForTests() { knownServers = null; }
/** The PC fetches the servers' logos in the background: they are read again this often (ms), at most so many times, as on the
 * PC (discord/panelDiscord.ts). */
const LOGOS_MS = 3000, LOGOS_TRIES = 12;
export interface ServerList { guilds: Server[] | "failed" | null; stale: boolean; away: boolean; again: () => void }
/** The servers, read when something first shows them (`wanted`), in every new session and with `again`. */
export function useServers(wanted: boolean): ServerList {
  const { run } = useDeckActions(), link = useLinkState(), session = link?.sessionAt, open = link?.state === "open";
  const [answer, setAnswer] = useState(knownServers), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted || !open || hostRole() !== "remote") return;
    let live = true, timer = 0, tries = 0;
    const read = () => void run("discord.action", { action: "servers" }, { quiet: true }).then((reply) => {
      if (!live) return;
      const guilds = Array.isArray(reply?.guilds) ? reply.guilds : null;
      if (guilds) setAnswer(knownServers = { session, guilds });
      setFailed(!guilds);
      if (reply?.iconsPending && tries++ < LOGOS_TRIES) timer = window.setTimeout(read, LOGOS_MS);
    });
    read();
    return () => { live = false; window.clearTimeout(timer); };
  }, [run, session, open, attempt, wanted]);
  const stale = !open || !answer || answer.session !== session;
  // (This session's list stays good when reading it once more fails.)
  return { guilds: failed && open && stale ? "failed" : answer?.guilds ?? null, stale, away: !open, again: () => { setFailed(false); setAttempt((n) => n + 1); } };
}

/** The voice and stage channels of the chosen server; a list on show stays when reading it once more fails. `stale`: the
 * server's handle is not (or not yet) one of this session, so nothing is asked with it. */
export function useChannels(id: string | undefined, stale: boolean): { channels: Channel[] | "failed" | null; again: () => void } {
  const { run } = useDeckActions();
  const [answer, setAnswer] = useState<{ id: string; channels: Channel[] | "failed" } | null>(null), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id || stale || hostRole() !== "remote") return;
    let live = true;
    void run("discord.action", { action: "channels", id }, { quiet: true }).then((reply) => {
      if (!live) return;
      const channels = Array.isArray(reply?.channels) ? reply.channels.filter(({ type }) => type === 2 || type === 13) : null;
      setAnswer((old) => channels ? { id, channels } : old?.id === id && old.channels !== "failed" ? old : { id, channels: "failed" });
    });
    return () => { live = false; };
  }, [run, id, stale, attempt]);
  return { channels: answer && answer.id === id ? answer.channels : null, again: () => { setAnswer(null); setAttempt((n) => n + 1); } };
}

/** A device hears a server's name with a favourite, never its id: the logo is that of the one server with this name. */
export const guildNamed = (guilds: readonly Server[] | "failed" | null, name: string | undefined) => {
  const same = Array.isArray(guilds) && name ? guilds.filter((one) => one.name === name) : [];
  return same.length === 1 ? same[0] : undefined;
};
/** The favourites as places to go to, the call just left first while the PC still lets this device join it again. */
export function useDevicePlaces(favorites: FavoriteList, guilds: readonly Server[] | "failed" | null): { places: Place[] | "failed" | null; join: (place: Pick<Place, "id">, stale?: boolean) => Promise<boolean>; joining: string | null } {
  const back = useWayBack(), enter = useJoin(), { toast } = useDeckActions(), [joining, setJoining] = useState<string | null>(null), { channels, stale } = favorites;
  const places = useMemo((): Place[] | "failed" | null => {
    const saved = Array.isArray(channels) ? channels : [], known = back && saved.find((one) => one.id === back.id);
    if (!Array.isArray(channels) && !back) return channels;
    return [...(back ? [{ id: back.id, name: back.name, guildName: known?.guildName ?? "", back: true }] : []), ...saved.filter((one) => one.id !== back?.id).map(({ id, name, guildName }) => ({ id, name, guildName, icon: guildNamed(guilds, guildName)?.icon }))];
  }, [channels, back, guilds]);
  return { places, joining, join: async ({ id }, old = stale) => {
    // While the link comes back a tap says so instead of sending a handle the PC would refuse.
    if (old) { toast(t("Verbinde …")); return false; }
    if (joining) return false;
    setJoining(id);
    try { return await enter(id); } finally { setJoining(null); }
  } };
}
