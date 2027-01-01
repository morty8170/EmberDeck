// The Discord window of the PC, behind the Discord card and "Alle Server" of the page: the page's own parts in a window. At the
// left the call – its people, the keys, and how loud the person's microphone and Discord are – or outside one the channels to go
// to; at the right the favourites and the servers with their voice channels (a server opens in the same place, back leads to where the
// list stood), the text messages and the stream tools. On an upright panel the two stand one above the other, a window with little room
// has a tab for each and, where it is low, scrolls. "Stream aufs Panel" opens the stream tools alone. Loaded with the first look, never
// on a phone or tablet.
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { Dialog } from "../dialogs";
import { useDemand, useElementSize } from "../featureHooks";
import { t } from "../i18n";
import type { DiscordState } from "../types";
import { DiscordServerIcon, GuildBadge } from "../widgets/Discord";
import { Fader } from "../widgets/fader/Fader";
import { useLeave } from "./calls";
import { ChannelRow, Failed, JoinTile, ServerRow, StarKey, Waiting, type Go, type Place } from "./Channels";
import { CallHead, Connect } from "./CallHead";
import { Keys, LeaveKey, MuteKey, SoundKey } from "./Keys";
import { useOwnVoice, type OwnVoice } from "./ownVoice";
import { takeWishedServer, useGuilds, usePlaces, useServerChannels, type Guilds } from "./panelDiscord";
import { SetupWays } from "./PanelParts";
import { useSitting } from "./sitting";
import { Stage } from "./Stage";
import { StreamTools } from "./StreamTools";
import { Tabs } from "./Tabs";
import { DiscordTextCard } from "./textPart";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "../locales/en-discord37-pc";
import "./discord.css";
import "./discordWindow.css";

/** From more servers than this on a field finds one by its name. */
const MANY = 12;
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** How loud Discord hears the person and how loud Discord is, for every call. */
function OwnVolumes({ audio, voice }: { audio: NonNullable<DiscordState["audio"]>; voice: OwnVoice }) {
  const { run } = useDeckActions(), level = (action: "inputVolume" | "outputVolume", value: number) => void run("discord.action", { action, value });
  return <div className="dc-own-volumes">
    {audio.input && <Fader axis="x" name={t("Dein Mikro")} label={t("Mikrofon (Eingang)")} value={audio.input.volume} muted={voice.muted} onVolume={(value) => level("inputVolume", value)} refusal={null} />}
    {audio.output && <Fader axis="x" name={t("Ton von Discord")} label={t("Lautsprecher (Ausgang)")} value={audio.output.volume} max={200} muted={voice.off} onVolume={(value) => level("outputVolume", value)} refusal={null} />}
  </div>;
}

type Near = ReturnType<typeof usePlaces>;
/** The star beside a favourite or a channel used last: there one is taken away too whose channel or server is gone. */
const starOf = (near: Near, place: Near["places"][number]) => !place.back && <StarKey name={place.name} on={near.favorite(place.id)} onTap={() => near.star(place)} />;
/** Where one is among the servers: the one that is open, and what was typed to find one. The window keeps it, so it stays when a
 * turned panel arranges the window anew. */
interface Look { chosen?: string; query: string }
/** The favourites and the servers, one of them open. */
function Servers({ discord, all, near, look, onLook }: { discord: DiscordState; all: Guilds; near: Near; look: Look; onLook: (look: Look) => void }) {
  const { guilds } = all, { chosen, query } = look, server = guilds?.find(({ id }) => id === chosen), { channels, again } = useServerChannels(server?.id);
  const root = useRef<HTMLDivElement>(null), top = useRef(0), call = discord.voice, scroller = () => root.current?.closest<HTMLElement>(".dc-win-side");
  const favorites = near.places.filter((place) => !place.back && place.id !== call?.id);
  const rooms = useSitting(server ? (Array.isArray(channels) ? channels.map(({ id }) => id) : []) : favorites.map(({ id }) => id), call);
  const go: Go = { inCall: !!call?.id, joining: near.joining, join: (place) => void near.join(place), refusal: null };
  const show = (id?: string) => { if (id) top.current = scroller()?.scrollTop ?? 0; onLook({ chosen: id, query }); requestAnimationFrame(() => { const box = scroller(); if (box) box.scrollTop = id ? 0 : top.current; }); };
  if (server) return <div ref={root} className="dc-level">
    <div className="dc-level-head"><button type="button" className="dc-turn" aria-label={t("Zurück")} onClick={() => show()}><ArrowLeft aria-hidden="true" /></button>
      <span className="dc-server" aria-hidden="true"><GuildBadge name={server.name} icon={server.icon} /></span><h3>{server.name}</h3></div>
    {!channels ? <Waiting text={t("Kanäle werden geladen …")} />
      : channels === "failed" ? <Failed text={t("Discord hat die Kanäle gerade nicht geliefert.")} again={again} />
      : !channels.length ? <p className="dc-note-line">{t("Keine Sprachkanäle sichtbar.")}</p>
      : <ul className="dc-flat">{channels.map(({ id, name }) => { const place: Place & { guildId: string } = { id, name, guildName: server.name, guildId: server.id, icon: server.icon };
        return <ChannelRow key={id} within place={place} rooms={rooms} go={go} here={id === call?.id}><StarKey name={name} on={near.favorite(id)} onTap={() => near.star({ id, name, guildId: server.id, guildName: server.name })} /></ChannelRow>; })}</ul>}
  </div>;
  const asked = plain(query).split(/\s+/).filter(Boolean), found = guilds?.filter(({ name }) => asked.every((word) => plain(name).includes(word)));
  return <div ref={root} className="dc-level">
    {!!favorites.length && !!call?.id && !asked.length && <section><h3>{t("Favoriten")}</h3><ul className="dc-flat">{favorites.map((place) => <ChannelRow key={place.id} place={place} rooms={rooms} go={go}>{starOf(near, place)}</ChannelRow>)}</ul></section>}
    <section><h3>{t("Server")}</h3>
      {(guilds?.length ?? 0) > MANY && <label className="dc-find"><Search size={18} aria-hidden="true" /><input type="search" value={query} placeholder={t("Server suchen")} aria-label={t("Server suchen")} onChange={(event) => onLook({ query: event.target.value })} /></label>}
      {all.failed ? <Failed text={t("Discord hat die Server gerade nicht geliefert.")} again={all.again} /> : !found ? <Waiting text={t("Server werden geladen …")} />
        : found.length ? <ul className="dc-flat">{found.map((one) => <ServerRow key={one.id} name={one.name} icon={one.icon} note={one.id === call?.guild_id ? t("Aktuelles Gespräch") : undefined} onOpen={() => show(one.id)} />)}</ul>
        : <p className="dc-note-line">{asked.length ? t("Kein Server mit „{text}“.", { text: query.trim() }) : t("Discord meldet keine Server.")}</p>}
    </section>
  </div>;
}

/** stacked: an upright panel has the call above and the rest below; beside: the call at the left, the rest at the right; tabs:
 * one at a time. */
const windowForm = ({ width, height }: { width: number; height: number }) => height >= 880 && height > width ? "stacked" : !width || (width >= 740 && height >= 350) ? "beside" : "tabs";
/** From this height on a call alone in its tab fills it; lower it scrolls. */
const FILLS = 440;
type Tab = "call" | "servers" | "texts" | "stream";
function Content({ onClose }: { onClose: () => void }) {
  useDemand("discord");
  const { discordText, fontScale } = useProfile().settings, texts = !!discordText, discord = useSnapshot((s) => s.discord), ready = !!discord?.ready, call = ready && discord.voice?.id ? discord.voice : null;
  const all = useGuilds(ready), { guilds } = all, near = usePlaces(guilds), voice = useOwnVoice(discord), leave = useLeave(call), [wish] = useState(takeWishedServer);
  const root = useRef<HTMLDivElement>(null), size = useElementSize(root), form = windowForm(size), roomy = form !== "tabs";
  // With little room the call has a tab of its own; who came for a server sees the servers first, also after a turn of the panel.
  const [picked, pick] = useState<Tab>(wish ? "servers" : "call"), [look, setLook] = useState<Look>({ chosen: wish?.id, query: "" }), tabs: [Tab, string][] = [];
  const onLook = (next: Look) => { setLook(next); pick("servers"); };
  if (!roomy) tabs.push(["call", call ? t("Sprachkanal") : t("Discord")]);
  if (ready) tabs.push(["servers", t("Server")]);
  if (ready && texts) tabs.push(["texts", t("Chat")]);
  tabs.push(["stream", t("Stream")]);
  const tab = tabs.some(([id]) => id === picked) ? picked : tabs[0][0];
  const rooms = useSitting(ready && !call ? near.places.map(({ id }) => id) : []), go: Go = { inCall: false, joining: near.joining, join: (place) => void near.join(place), refusal: null };
  const keys = <Keys><MuteKey voice={voice} />{ready && <SoundKey voice={voice} ready={!!discord.audio} />}{call && <LeaveKey onLeave={() => void leave()} />}</Keys>;
  const side: Record<Exclude<Tab, "call">, () => ReactNode> = {
    servers: () => discord && <Servers discord={discord} all={all} near={near} look={look} onLook={onLook} />, texts: () => <DiscordTextCard />, stream: () => <StreamTools onLaid={onClose} />,
  };
  const fits = roomy || size.height >= FILLS;
  return <div ref={root} className="dc-win" data-form={form} data-fits={fits || undefined} data-large={fontScale > 1.1 || undefined}>
    {!roomy && tabs.length > 1 && <Tabs all={tabs} tab={tab} onTab={pick} />}
    {(roomy || tab === "call") && <section className="dc-win-call" aria-label={call ? t("Sprachkanal") : t("Discord")}>
      {!ready ? <Connect message={discord?.message ? t(discord.message) : undefined} ways={<SetupWays />} />
        : call ? <><CallHead call={call} /><Stage discord={discord} call={call} voice={voice} flows={!fits} /></>
        : <><header className="dc-win-free"><h3>{t("Kein Gespräch aktiv")}</h3></header>
          {near.places.length ? <ul className="dc-win-joins">{near.places.map((place) => <JoinTile key={place.id} place={place} rooms={rooms} go={go}>{starOf(near, place)}</JoinTile>)}</ul>
            : <p className="dc-note-line">{t("Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.")}</p>}</>}
      {ready && discord.audio && <OwnVolumes audio={discord.audio} voice={voice} />}
      {keys}
    </section>}
    {tab !== "call" && <section className="dc-win-side" aria-label={tabs.find(([id]) => id === tab)![1]}>
      {!roomy ? null : tabs.length > 1 ? <Tabs all={tabs} tab={tab} onTab={pick} /> : <h3>{t("Streamfenster auf einen Monitor legen")}</h3>}
      {side[tab]()}
    </section>}
  </div>;
}

export function DiscordDialog({ onClose, stream = false }: { onClose: () => void; stream?: boolean }) {
  return stream ? <Dialog className="dc-window" icon={<DiscordServerIcon />} title={t("Stream aufs Panel holen")} subtitle={t("Pop-out-Fenster von Discord auf einen Monitor legen")} onClose={onClose}><StreamTools onLaid={onClose} /></Dialog>
    : <Dialog wide className="dc-window dc-window-large" icon={<DiscordServerIcon />} title={t("Discord")} onClose={onClose}><Content onClose={onClose} /></Dialog>;
}
