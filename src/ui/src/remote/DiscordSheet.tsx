// The Discord menu of a phone or tablet: the sheet behind the card's head line, its „Alle Server“, its "+N" and its green
// button (DiscordCard.tsx), and behind "Alle Server" of the page (DeviceDiscordPage.tsx). First level: the
// call with its people, each a round face to tap, or that there is none, the PC's favourites with who sits
// there, and the servers, with a search field where there are many. A server leads to its voice channels in the same sheet:
// join or switch to one, keep it as a favourite with the star; back (the button, the phone's back, Escape) leads to the servers
// as they stood. All of it is the PC's Discord through the host's fixed list of actions (RemoteCommands.Launch.cs) and needs the
// right "Discord bedienen"; without it the card opens no menu. Every id is a handle of one session with the PC
// (deviceDiscord.ts), so the server on show is found by its name in a new one. The preview on the PC says where the servers
// stand and asks for nothing.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { callName, useLeave } from "../discord/calls";
import { ChannelRow, Failed, ServerRow, StarKey, Waiting } from "../discord/Channels";
import { LeaveDot } from "../discord/Keys";
import { useOwnVoice } from "../discord/ownVoice";
import { useSitting } from "../discord/sitting";
import { Stage } from "../discord/Stage";
import type { Server } from "../DiscordText";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { GuildBadge } from "../widgets/Discord";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { useChannels, useDevicePlaces, type FavoriteList, type ServerList } from "./deviceDiscord";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discordSheet.css";

/* ---------------- the sheet ---------------- */

/** From more servers than this on a field finds one by its name. */
const MANY = 12;
/** To compare names: no accents, no capital letters. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section className="discord-part" aria-labelledby={id}><h3 id={id}>{title}</h3>{children}</section>;
}

/** The field only gets the focus (and the phone its keyboard) with a tap on it. */
function SearchBox({ value, onChange, onFocus }: { value: string; onChange: (value: string) => void; onFocus: () => void }) {
  const input = useRef<HTMLInputElement>(null), name = t("Server suchen");
  return <div className="discord-search">
    <Search size={18} aria-hidden="true" />
    <input ref={input} type="search" value={value} placeholder={name} aria-label={name} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search"
      onFocus={onFocus} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => {
        // (Enter puts the keyboard away: what it found stands below.)
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape" && value) { event.stopPropagation(); onChange(""); }
      }} />
    {value && <button type="button" aria-label={t("Suchtext löschen")} onClick={() => { onChange(""); input.current?.focus(); }}><X size={18} aria-hidden="true" /></button>}
  </div>;
}

/** `start`: the server it opens with. `look`: this device may only look, so it lists the people of the call and nothing else. */
export function DiscordSheet({ discord, favorites, servers, start, look, returnFocus, onClose }: { discord: DiscordState; favorites: FavoriteList; servers: ServerList; start?: Server; look?: boolean; returnFocus: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { run, toast } = useDeckActions(), preview = hostRole() === "preview", call = discord.voice?.id ? discord.voice : null, here = call?.id;
  const voice = useOwnVoice(discord), leave = useLeave(call);
  const { guilds, stale, away, again } = servers, list = Array.isArray(guilds) ? guilds : null, { places, join, joining } = useDevicePlaces(favorites, guilds);
  const [chosen, setChosen] = useState<Server | null>(start ?? null), [query, setQuery] = useState("");
  /** Stars on their way to the PC, by channel. */
  const [flips, setFlips] = useState<Readonly<Record<string, boolean>>>({});

  // The server on show, with its logo once the PC has it. In a new session its handle is another one: found by its name, or
  // the servers show again.
  const named = chosen && list ? list.filter(({ name }) => name === chosen.name) : [];
  const server = chosen && (list?.find(({ id }) => id === chosen.id) ?? (stale ? chosen : named.length === 1 ? named[0] : null)), deeper = !!server;
  useEffect(() => { if (chosen && !server) setChosen(null); }, [chosen, server]);
  const { channels, again: readChannels } = useChannels(server?.id, stale);

  // Where the first level was left: its row has the focus again, the list stands where it stood. The second one keeps the
  // sheet's height (discordSheet.css), so nothing of the card appears under a finger that taps once more.
  const root = useRef<HTMLDivElement>(null), left = useRef<{ row: HTMLElement; top: number } | null>(null), [been, setBeen] = useState(false);
  const body = () => root.current?.closest<HTMLElement>(".widget-sheet-body") ?? null;
  useLayoutEffect(() => {
    const scroller = body(), at = left.current;
    if (!at || !scroller) return;
    scroller.scrollTop = deeper ? 0 : at.top;
    if (deeper) return;
    left.current = null;
    scroller.parentElement?.style.removeProperty("--kept");
    if (at.row.isConnected) at.row.focus({ preventScroll: true });
  }, [deeper]);
  const show = (next: Server, row: HTMLElement) => {
    if (stale) { toast(t("Verbinde …")); return; }
    const scroller = body(), sheet = scroller?.parentElement;
    left.current = { row, top: scroller?.scrollTop ?? 0 };
    sheet?.style.setProperty("--kept", `${sheet.offsetHeight}px`);
    setBeen(true);
    setChosen(next);
  };

  // While one types a name the servers stand at the top, above the phone's keyboard too, and the field never moves.
  const many = !!list && list.length > MANY;
  const lift = () => {
    const scroller = body(), part = root.current?.querySelector(".discord-search")?.closest(".discord-part");
    if (scroller && part) scroller.scrollTop += part.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  };
  const typed = useRef(query);
  useLayoutEffect(() => { if (typed.current !== query) { typed.current = query; lift(); } }, [query]);
  useEffect(() => {
    const scroller = body();
    if (!many || !scroller) return;
    const observer = new ResizeObserver(() => { if (document.activeElement?.closest(".discord-search")) lift(); });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [many]);

  const near = Array.isArray(places) ? places.filter((place) => !(place.back && call)) : places;
  const rooms = useSitting(preview || look ? [] : server ? (Array.isArray(channels) ? channels.map(({ id }) => id) : []) : Array.isArray(near) ? near.map(({ id }) => id) : [], call);
  /** Joins, and the menu has done its work; refused, it stays and the deck says why. `old`: a handle of the session before. */
  const enter = async (id: string, old: boolean) => { if (await join({ id }, old)) onClose(); };
  const starred = (id: string) => flips[id] ?? (Array.isArray(favorites.channels) && favorites.channels.some((favorite) => favorite.id === id));
  /** `old`: a handle of the session before. */
  const star = async (id: string, old: boolean) => {
    if (old) { toast(t("Verbinde …")); return; }
    if (preview || id in flips) return;
    const on = !starred(id);
    setFlips((now) => ({ ...now, [id]: on }));
    const kept = (await run("discord.action", { action: "favorite", id, on }))?.channels;
    if (kept) favorites.keep(kept);
    setFlips(({ [id]: _, ...rest }) => rest);
    // (Refused, the deck shows the PC's reason. An answer without the channel means the same as the most usual one.)
    if (kept && on && !kept.some((favorite) => favorite.id === id)) toast(t("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen."));
  };

  const asked = many ? plain(query).split(/\s+/).filter(Boolean) : [], found = list?.filter(({ name }) => asked.every((word) => plain(name).includes(word))) ?? [];
  const count = call ? t("{n} im Kanal", { n: call.voice_states?.length ?? 0 }) : t("Kein Gespräch aktiv");
  return <WidgetSheet className="discord-sheet" returnFocus={returnFocus} onClose={onClose} onBack={server ? () => setChosen(null) : undefined}
    title={server ? server.name : call ? callName(call) : "Discord"} subtitle={server ? t("Sprachkanäle") : count}
    icon={server || call?.guild ? <GuildBadge name={(server ?? call!.guild!).name} icon={(server ?? call!.guild!).icon} /> : <DiscordLogo size={18} />}
    headerExtra={!server && call && !look ? <LeaveDot onLeave={() => void leave().then((left) => { if (left) onClose(); })} /> : undefined}>
    <div ref={root} className="discord-menu" hidden={deeper} data-returned={been || undefined}>
      {!asked.length && call && <Stage discord={discord} call={call} voice={voice} flows />}
      {!look && !asked.length && <Part title={t("Favoriten")}>
        {near === "failed" ? <Failed text={t("Favoriten nicht geladen")} again={favorites.again} />
          : !near ? <Waiting text={t("Wird geladen …")} />
          : near.length ? <ul className="dc-flat">{near.map((place) => <ChannelRow key={place.id} place={place} rooms={rooms} here={place.id === here} go={{ inCall: !!call, joining, join: ({ id }) => void enter(id, favorites.stale), refusal: null }}>
            {!place.back && <StarKey name={place.name} on={starred(place.id)} onTap={() => void star(place.id, favorites.stale)} />}</ChannelRow>)}</ul>
          : <p className="dc-note-line">{t("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.")}</p>}
      </Part>}
      {!look && <Part title={t("Server")}>
        {preview ? <p className="dc-note-line">{t("Auf dem Gerät stehen hier deine Discord-Server.")}</p>
          : guilds === "failed" ? <Failed text={t("Discord hat die Server gerade nicht geliefert.")} again={again} />
          : !list ? <Waiting text={away ? t("Verbinde …") : t("Server werden geladen …")} />
          : !list.length ? <p className="dc-note-line">{t("Discord meldet keine Server.")}</p>
          : <>
            {many && <SearchBox value={query} onChange={setQuery} onFocus={lift} />}
            {!found.length && <p className="dc-note-line" role="status">{t("Kein Server mit „{text}“.", { text: query.trim() })}</p>}
            <ul className="dc-flat">{found.map((guild) => <ServerRow key={guild.id} name={guild.name} icon={guild.icon} onOpen={(event) => show(guild, event.currentTarget)} />)}</ul>
          </>}
      </Part>}
    </div>
    {server && <div className="discord-menu" data-level="2">
      {channels === "failed" || guilds === "failed" ? <Failed text={t("Discord hat die Kanäle gerade nicht geliefert.")} again={guilds === "failed" ? again : readChannels} />
        : !channels ? <Waiting text={away ? t("Verbinde …") : t("Kanäle werden geladen …")} />
        : !channels.length ? <p className="dc-note-line">{t("Keine Sprachkanäle sichtbar.")}</p>
        : <ul className="dc-flat" aria-label={t("Sprachkanäle")}>{channels.map(({ id, name }) => <ChannelRow key={id} within place={{ id, name, guildName: server.name, icon: server.icon }} rooms={rooms} here={id === here}
            go={{ inCall: !!call, joining, join: () => void enter(id, stale), refusal: null }}><StarKey name={name} on={starred(id)} onTap={() => void star(id, stale)} /></ChannelRow>)}</ul>}
    </div>}
  </WidgetSheet>;
}
