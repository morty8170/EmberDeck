// The Discord menu of a phone or tablet: the sheet behind the card's head line, its „Alle Server“, its "+N" and its green
// button (DiscordCard.tsx), whatever the card's size. First level: the call with its people or that there is none, the PC's
// favourites, and the servers, with a search field where there are many. A server leads to its voice channels in the same
// sheet: join or switch to one, keep it as a favourite with the star; back (the button, the phone's back, Escape) leads to
// the servers as they stood. All of it is the PC's Discord through the host's fixed list of actions
// (RemoteCommands.Launch.cs) and needs the right "Discord bedienen"; without it the card opens no menu. Every id is a handle
// of one session with the PC, so a new session (back from the lock screen) reads again and the server on show is found by its
// name. The preview on the PC says where the servers stand and asks for nothing.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ChevronRight, LoaderCircle, Radio, RotateCcw, Search, Star, Volume2, X } from "lucide-react";
import type { DiscordFavorite } from "../commands";
import { useDeckActions } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import type { Channel, Server } from "../DiscordText";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { DeckTile } from "../widgets/Controls";
import { GuildBadge } from "../widgets/Discord";
import { longestWord } from "../widgets/direct/evenGrid";
import { SHEET_WORD, type EvenTile } from "../widgets/direct/EvenTiles";
import { callName, LeaveButton, PeopleRows, useJoin, useWayBack, type CallPeople } from "../widgets/DiscordCallDirect";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { useLinkState } from "./useLink";
import "../locales/en-direct-l9d";
import "./discordSheet.css";

/** The one with the PC an answer is from (remoteLink.ts sessionAt); the next one refuses its handles. */
export type Session = number | null | undefined;
/** The PC's favourites as the card holds them (DiscordCard.tsx): null while they are read. `stale`: the link is coming back, or
 * these are still the handles of the session before. `again` reads them after a failure, `keep` takes the PC's new list. */
export interface FavoriteList { channels: DiscordFavorite[] | "failed" | null; stale: boolean; again: () => void; keep: (channels: DiscordFavorite[]) => void }

/* ---------------- the way back and the favourites as tiles ---------------- */

const Busy = () => <LoaderCircle className="spin" />, Kept = () => <Star fill="currentColor" strokeWidth={1.8} />;
/** The call just left first, while the PC still lets this device join it again (the notice is shorter), then the favourites, or
 * that the PC did not name them. `here`: the channel of the call. `joining`: the one the PC is on the way to. */
export function joinTiles(list: FavoriteList["channels"], back: { id: string; name: string } | null,
  { enter, again, here, joining }: { enter: (id: string) => void; again: () => void; here?: string; joining?: string | null }): EvenTile[] {
  return [
    ...(back ? [{ names: [back.name], detail: t("Wieder beitreten"), node: <DeckTile key="back" icon={joining === back.id ? Busy : RotateCcw} title={back.name} state={t("Wieder beitreten")}
      label={t("{name} wieder beitreten", { name: back.name })} onClick={() => enter(back.id)} /> }] : []),
    ...(list === "failed" ? [{ names: [t("Favoriten nicht geladen")], detail: t("Erneut versuchen"), node: <DeckTile key="again" icon={RotateCcw} title={t("Favoriten nicht geladen")}
      state={t("Erneut versuchen")} label={t("Favoriten nicht geladen – erneut versuchen")} onClick={again} /> }] : (list ?? []).map(({ id, name, guildName }) => {
      const connected = id === here, state = connected ? t("Verbunden") : guildName;
      return { names: [name], detail: state, node: <DeckTile key={id} className={connected ? "discord-here" : ""} icon={joining === id ? Busy : Kept} title={name} state={state} disabled={connected}
        label={connected ? `${name}, ${state}` : t("{name} auf {guildName} beitreten", { name, guildName })} onClick={() => enter(id)} /> };
    })),
  ];
}

/* ---------------- what the PC's Discord says ---------------- */

/** The last list, so the menu does not start empty every time. */
let knownServers: { session: Session; guilds: Server[] } | null = null;
/** Tests only: no servers of one test reach the next. */
export function forgetServersForTests() { knownServers = null; }
/** The PC fetches the servers' logos in the background: they are read again this often (ms), at most so many times, as on the
 * PC (widgets/Discord.tsx). */
const LOGOS_MS = 3000, LOGOS_TRIES = 12;

/** The servers, read when the menu opens, in every new session and with `again`. "failed": the PC did not name them. */
function useServers(): { guilds: Server[] | "failed" | null; stale: boolean; away: boolean; again: () => void } {
  const { run } = useDeckActions(), link = useLinkState(), session = link?.sessionAt, open = link?.state === "open";
  const [answer, setAnswer] = useState(knownServers), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || hostRole() !== "remote") return;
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
  }, [run, session, open, attempt]);
  const stale = !open || !answer || answer.session !== session;
  // (This session's list stays good when reading it once more fails.)
  return { guilds: failed && open && stale ? "failed" : answer?.guilds ?? null, stale, away: !open, again: () => { setFailed(false); setAttempt((n) => n + 1); } };
}

/** The voice and stage channels of the chosen server; a list on show stays when reading it once more fails. `stale`: the
 * server's handle is not (or not yet) one of this session, so nothing is asked with it. */
function useChannels(id: string | undefined, stale: boolean): { channels: Channel[] | "failed" | null; again: () => void } {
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

/* ---------------- the sheet ---------------- */

/** From more servers than this on a field finds one by its name. */
const MANY = 12;
/** To compare names: no accents, no capital letters. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return <section className="discord-part" aria-labelledby={id}><h3 id={id}>{title}</h3>{children}</section>;
}
const Waiting = ({ text }: { text: string }) => <p className="discord-note" data-waiting role="status"><LoaderCircle className="spin" size={16} aria-hidden="true" />{text}</p>;
const Failed = ({ text, again }: { text: string; again: () => void }) => <div className="discord-note" role="alert"><p>{text}</p>
  <button type="button" className="discord-again" onClick={again}><RotateCcw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button></div>;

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

/** `call`: its people as the card shows them, null: none. `em`: how wide a text is in the page's font. */
export function DiscordSheet({ discord, call, favorites, em, returnFocus, onClose }: { discord: DiscordState; call: CallPeople | null; favorites: FavoriteList;
  em: (text: string) => number; returnFocus: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { run, toast } = useDeckActions(), join = useJoin(), back = useWayBack(), preview = hostRole() === "preview", here = discord.voice?.id || undefined;
  const { guilds, stale, away, again } = useServers(), list = Array.isArray(guilds) ? guilds : null;
  const [chosen, setChosen] = useState<Server | null>(null), [query, setQuery] = useState(""), [joining, setJoining] = useState<string | null>(null);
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

  /** Joins, and the menu has done its work; refused, it stays and the deck says why. `old`: a handle of the session before. */
  const enter = async (id: string, old: boolean) => {
    if (old) { toast(t("Verbinde …")); return; }
    if (joining) return;
    setJoining(id);
    const joined = await join(id);
    setJoining(null);
    if (joined) onClose();
  };
  const starred = (id: string) => flips[id] ?? (Array.isArray(favorites.channels) && favorites.channels.some((favorite) => favorite.id === id));
  const star = async (id: string) => {
    if (stale) { toast(t("Verbinde …")); return; }
    if (id in flips) return;
    const on = !starred(id);
    setFlips((now) => ({ ...now, [id]: on }));
    const kept = (await run("discord.action", { action: "favorite", id, on }))?.channels;
    if (kept) favorites.keep(kept);
    setFlips(({ [id]: _, ...rest }) => rest);
    // (Refused, the deck shows the PC's reason. An answer without the channel means the same as the most usual one.)
    if (kept && on && !kept.some((favorite) => favorite.id === id)) toast(t("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen."));
  };

  const asked = many ? plain(query).split(/\s+/).filter(Boolean) : [], found = list?.filter(({ name }) => asked.every((word) => plain(name).includes(word))) ?? [];
  const tiles = joinTiles(favorites.channels, call ? null : back, { enter: (id) => void enter(id, favorites.stale), again: favorites.again, here, joining });
  const names = tiles.flatMap((tile) => tile.names);
  const count = call ? t("{length} im Sprachkanal", { length: call.members.length }) : t("Kein Gespräch aktiv");
  return <WidgetSheet className="discord-sheet" returnFocus={returnFocus} onClose={onClose} onBack={server ? () => setChosen(null) : undefined}
    title={server ? server.name : call && discord.voice ? callName(discord.voice) : "Discord"} subtitle={server ? t("Sprachkanäle") : count}
    icon={server ? <GuildBadge name={server.name} icon={server.icon} /> : <DiscordLogo size={18} />}
    headerExtra={!server && call && discord.voice ? <LeaveButton channel={discord.voice} onLeft={onClose} /> : undefined}>
    <div ref={root} className="discord-menu" hidden={deeper} data-returned={been || undefined}>
      {!asked.length && call && <PeopleRows call={call} />}
      {!asked.length && <Part title={t("Favoriten")}>
        {tiles.length ? <div className="even-tiles even-sheet" data-look="stack" data-lines={2} data-state
            style={{ "--tile-word": longestWord(names, em, SHEET_WORD).toFixed(2), "--tile-wide": longestWord(names, em).toFixed(2) } as CSSProperties}>{tiles.map(({ node }) => node)}</div>
          : favorites.channels ? <p className="discord-note">{t("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.")}</p> : <Waiting text={t("Wird geladen …")} />}
      </Part>}
      <Part title={t("Server")}>
        {preview ? <p className="discord-note">{t("Auf dem Gerät stehen hier deine Discord-Server.")}</p>
          : guilds === "failed" ? <Failed text={t("Discord hat die Server gerade nicht geliefert.")} again={again} />
          : !list ? <Waiting text={away ? t("Verbinde …") : t("Server werden geladen …")} />
          : !list.length ? <p className="discord-note">{t("Discord meldet keine Server.")}</p>
          : <>
            {many && <SearchBox value={query} onChange={setQuery} onFocus={lift} />}
            {!found.length && <p className="discord-note" role="status">{t("Kein Server mit „{text}“.", { text: query.trim() })}</p>}
            <ul className="discord-servers-list">{found.map((guild) => <li key={guild.id}><button type="button" className="discord-server" onClick={(event) => show(guild, event.currentTarget)}>
              <span aria-hidden="true"><GuildBadge name={guild.name} icon={guild.icon} /></span><span className="discord-row-name">{guild.name}</span><ChevronRight size={18} aria-hidden="true" />
            </button></li>)}</ul>
          </>}
      </Part>
    </div>
    {server && <div className="discord-menu" data-level="2">
      {channels === "failed" || guilds === "failed" ? <Failed text={t("Discord hat die Kanäle gerade nicht geliefert.")} again={guilds === "failed" ? again : readChannels} />
        : !channels ? <Waiting text={away ? t("Verbinde …") : t("Kanäle werden geladen …")} />
        : !channels.length ? <p className="discord-note">{t("Keine Sprachkanäle sichtbar.")}</p>
        : <ul className="discord-channels" aria-label={t("Sprachkanäle")}>{channels.map(({ id, name, type }) => {
          const connected = id === here, busy = joining === id, Icon = busy ? LoaderCircle : type === 13 ? Radio : Volume2;
          return <li key={id} data-connected={connected || undefined}>
            <button type="button" className="discord-join" disabled={connected} aria-current={connected || undefined} aria-busy={busy || undefined} onClick={() => void enter(id, stale)}>
              <Icon className={busy ? "spin" : undefined} size={20} aria-hidden="true" />
              <span><span className="discord-row-name">{name}</span> <span className="discord-word">{connected ? t("Verbunden") : busy ? t("Verbinde …") : here ? t("Wechseln") : t("Beitreten")}</span></span>
            </button>
            <button type="button" className="discord-star" aria-pressed={starred(id)} aria-label={t("{name} als Favorit merken", { name })} onClick={() => void star(id)}>
              <Star size={20} fill={starred(id) ? "currentColor" : "none"} aria-hidden="true" /></button>
          </li>;
        })}</ul>}
    </div>}
  </WidgetSheet>;
}
