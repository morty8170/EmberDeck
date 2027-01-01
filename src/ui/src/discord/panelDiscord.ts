// What the PC's own Discord knows for the page, the window and the card: its servers with their logos, the favourites of the
// profile with the channels used last, and joining one of them. (A phone or tablet gets handles from the host instead:
// remote/deviceDiscord.ts.)
import { useEffect, useMemo, useState } from "react";
import { useDeckActions, useProfile } from "../DeckContext";
import { t } from "../i18n";
import { useJoin, useWayBack } from "./calls";
import type { Place } from "./Channels";
import type { Profile } from "../types";
import "../locales/en-host";

/** A voice channel used here before, kept on this PC for convenience only. */
export interface RecentChannel { id: string; name: string; guildId: string; guildName: string }
const recentKey = "emberdeck-discord-recent";
function readRecent(): RecentChannel[] {
  try { const value = JSON.parse(localStorage.getItem(recentKey) ?? "[]"); return Array.isArray(value) ? value.slice(0, 4) : []; }
  catch { return []; }
}
function rememberRecent(channel: RecentChannel) {
  try { localStorage.setItem(recentKey, JSON.stringify([channel, ...readRecent().filter(c => c.id !== channel.id)].slice(0, 4))); }
  catch { /* storage unavailable */ }
}
/** The page asks the Discord window for the servers, or for one of them (`id`); spent when it opens. */
let wished: { id?: string } | undefined;
export const wishServer = (id?: string) => { wished = { id }; };
export const takeWishedServer = () => { const wish = wished; wished = undefined; return wish; };

export interface GuildInfo { id: string; name: string; icon?: string | null }
/** The last list, so nothing starts empty when another place shows it. */
let known: GuildInfo[] | null = null;
/** Tests only: no servers of one test reach the next. */
export function forgetGuildsForTests() { known = null; }
/** Logos are fetched by the host in the background: read again this often (ms), at most so many times. */
const LOGOS_MS = 3000, LOGOS_TRIES = 12;
/** null while they are read. `failed`: Discord did not name them, which is not the same as having none; `again` asks once more. */
export interface Guilds { guilds: GuildInfo[] | null; failed: boolean; again: () => void }
export function useGuilds(ready: boolean): Guilds {
  const { run } = useDeckActions(), [guilds, setGuilds] = useState(known), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let live = true, attempts = 0, timer = 0;
    // (Quietly: the place that shows them says it itself.)
    const load = () => void run("discord.action", { action: "servers" }, { quiet: true }).then((data) => {
      if (!live) return;
      if (data?.guilds) setGuilds(known = data.guilds);
      setFailed(!data?.guilds && !known);
      if (data?.iconsPending && attempts++ < LOGOS_TRIES) timer = window.setTimeout(load, LOGOS_MS);
    });
    load();
    return () => { live = false; window.clearTimeout(timer); };
  }, [ready, run, attempt]);
  return { guilds, failed, again: () => { setFailed(false); setAttempt((n) => n + 1); } };
}

interface Channel { id: string; name: string; type: number }
/** The voice channels of a server; null while they are read, "failed" where Discord did not name them (`again` asks once more). */
export function useServerChannels(id: string | undefined): { channels: Channel[] | "failed" | null; again: () => void } {
  const { run } = useDeckActions(), [answer, setAnswer] = useState<{ id: string; channels: Channel[] | "failed" } | null>(null), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void run("discord.action", { action: "channels", id }, { quiet: true }).then((data) => { if (live) setAnswer({ id, channels: data?.channels?.filter((one) => one.type === 2 || one.type === 13) ?? "failed" }); });
    return () => { live = false; };
  }, [id, run, attempt]);
  return { channels: answer && answer.id === id ? answer.channels : null, again: () => { setAnswer(null); setAttempt((n) => n + 1); } };
}

/** So many favourites the profile holds (profile.ts, RemoteCommands.Launch.cs). */
const FAVORITES = 12;
/** The favourites first, then what was used last; the call just left before all of them while it can be joined again. */
export function usePlaces(guilds: GuildInfo[] | null): { places: (Place & { guildId: string })[]; favorite: (id: string) => boolean; star: (channel: RecentChannel) => void; join: (place: Place) => Promise<boolean>; joining: string | null } {
  const favorites = useProfile().settings.discordFavorites, back = useWayBack(), enter = useJoin(), { update, worked, toast } = useDeckActions();
  const [recent, setRecent] = useState<RecentChannel[]>(readRecent), [joining, setJoining] = useState<string | null>(null);
  const places = useMemo(() => {
    const all: RecentChannel[] = [...(favorites ?? []), ...recent.filter((one) => !favorites?.some((f) => f.id === one.id))], left = back && (all.find((one) => one.id === back.id) ?? { ...back, guildId: "", guildName: "" });
    return [...(left ? [left] : []), ...all.filter((one) => one.id !== left?.id)].slice(0, left ? FAVORITES + 1 : FAVORITES).map(({ id, name, guildId, guildName }): Place & { guildId: string } =>
      ({ id, name, guildId, guildName, icon: guilds?.find((one) => one.id === guildId)?.icon, ...(id === left?.id ? { back: true } : {}) }));
  }, [favorites, recent, back, guilds]);
  const favorite = (id: string) => !!favorites?.some((one) => one.id === id);
  return { places, joining, favorite,
    // (Only the channel itself: a place on the screen has more to it.)
    star: ({ id, name, guildId, guildName }) => {
      const on = !favorite(id), others = (p: Profile) => (p.settings.discordFavorites ?? []).filter((one) => one.id !== id);
      if (on && (favorites?.length ?? 0) >= FAVORITES) { toast(t("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.")); return; }
      update((p) => { p.settings.discordFavorites = on ? [...others(p), { id, name, guildId, guildName }] : others(p); });
      if (on) { worked(t("{name} als Favorit gemerkt.", { name })); return; }
      // Its row is gone with it, so the way back stands here.
      const at = favorites!.findIndex((one) => one.id === id), before = favorites![at];
      toast(t("{name} aus den Favoriten entfernt.", { name }), { label: t("Rückgängig"), run: () => update((p) => { const now = others(p); p.settings.discordFavorites = [...now.slice(0, at), before, ...now.slice(at)].slice(0, FAVORITES); }) });
    },
    join: async (place) => {
      if (joining) return false;
      setJoining(place.id);
      try {
        const joined = await enter(place.id), guildId = (place as Place & { guildId?: string }).guildId;
        if (joined && guildId) { rememberRecent({ id: place.id, name: place.name, guildId, guildName: place.guildName }); setRecent(readRecent()); }
        return joined;
      } finally { setJoining(null); }
    } };
}
