// Discord: the voice card (call, mute, deafen, channels, favourites), the voice grid and the server badges.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { BookOpen, HeadphoneOff, Headphones, LayoutGrid, LoaderCircle, Mic, MicOff, PhoneOff, Radio, Star, Volume2 } from "lucide-react";
import { Dialog } from "../dialogs";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { openGuidePage as openGuide } from "../GuidePage";
import { useDemand } from "../featureHooks";
import { fitVoiceGrid, type VoiceLayout } from "../voice";
import { DiscordVolumes } from "../DiscordVolume";
import type { DiscordVoiceMember } from "../types";
import type { DiscordVoiceAction } from "../commands";
import { t } from "../i18n";
import { lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import { useControlStyle } from "./direct/controlStyle";
import { shownSelfMute, useSelfMuteFlip } from "./discordSelfMute";

export type RecentChannel = { id: string; name: string; guildId: string; guildName: string };
const recentKey = "emberdeck-discord-recent";
// Per-device convenience only; the deck works without it.
export function readRecent(): RecentChannel[] {
  try { const value = JSON.parse(localStorage.getItem(recentKey) ?? "[]"); return Array.isArray(value) ? value.slice(0, 4) : []; }
  catch { return []; }
}
export function rememberRecent(channel: RecentChannel) {
  try { localStorage.setItem(recentKey, JSON.stringify([channel, ...readRecent().filter(c => c.id !== channel.id)].slice(0, 4))); }
  catch { /* storage unavailable */ }
}
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "?";
export function GuildBadge({ name, icon, large = false }: { name: string; icon?: string | null; large?: boolean }) {
  // Server logo; servers without one show the Discord logo (as Discord does), not letters.
  return <span className={`server-initials ${large ? "" : "small"}${icon ? "" : " stock"}`} title={name}>{icon ? <img src={icon} alt="" draggable={false}/> : <DiscordLogo size={large ? 26 : 16}/>}</span>;
}
/** Long press (about half a second) as a second action; the tap that ends it does not count as a click. */
function useLongPress(onLong: () => void, ms = 550) {
  const timer = useRef(0);
  const fired = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: () => { fired.current = false; cancel(); timer.current = window.setTimeout(() => { fired.current = true; onLong(); }, ms); },
    onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
    onClickCapture: (event: ReactMouseEvent) => { if (fired.current) { event.preventDefault(); event.stopPropagation(); fired.current = false; } },
    onContextMenu: (event: ReactMouseEvent) => event.preventDefault(),
  };
}
/** A voice channel: tap joins, long press (or the star) adds/removes it as a favourite. */
function ChannelRow({ name, subtitle, icon, active, favorite, busy, onJoin, onFavorite }: {
  name: string; subtitle: string; icon: ReactNode; active: boolean; favorite: boolean; busy: boolean; onJoin: () => void; onFavorite: () => void;
}) {
  const press = useLongPress(onFavorite);
  return <div className={`channel-row ${active ? "active" : ""}`}>
    <button className="channel-join" disabled={busy || active} aria-current={active || undefined} {...press} onClick={onJoin}>
      {icon}<span><strong>{name}</strong><small>{subtitle}</small></span></button>
    <button className="channel-fav" aria-pressed={favorite} aria-label={favorite ? t("{name} aus Favoriten entfernen", { name: name }) : t("{name} als Favorit merken", { name })} onClick={onFavorite}>
      <Star size={20} fill={favorite ? "currentColor" : "none"}/></button>
  </div>;
}
const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
/** What the device's normal Discord controls need in a card (CSS px at --font-scale 1): the head line, the row of
 * buttons (remote/DiscordControls.tsx) and one row of people. A first value; lane L9's Discord part measures it with
 * the phone fit bench. */
export const discordNormalSize = { width: 187, height: 150 } as const;
/** The own avatar as the microphone switch with the direct controls (DiscordDirect.tsx): loaded only on a device that
 * uses them, never on the panel (its start stays as it was). Until it is there the avatar shows as before. */
const SelfMuteButton = lazyPart(() => import("./DiscordDirect").then((m) => m.SelfMuteButton), { frame: () => null });
/** Everyone in the voice channel as avatars; a green ring marks who is speaking right now (Discord events). On a phone
 * or tablet with the direct controls the own avatar is the microphone switch (lane L9a reference); the panel is
 * unchanged. */
export function VoiceGrid({ members, speaking, self, fit = false }: { members: DiscordVoiceMember[]; speaking: string[]; self?: string; fit?: boolean }) {
  // Stable order (you first, then by name) so tiles do not jump while people talk.
  const sorted = [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
  // In a card the avatars are sized so everybody fits into the room box (it has a fixed height there).
  const list = useRef<HTMLUListElement>(null);
  const direct = useControlStyle("discord", list, discordNormalSize) === "direct";
  // The own microphone just switched with the direct controls (never set on the panel).
  const flip = useSelfMuteFlip();
  const [layout, setLayout] = useState<VoiceLayout | null>(null);
  useEffect(() => {
    const room = list.current?.parentElement;
    if (!fit || !room) { setLayout(null); return; }
    const measure = () => {
      const cs = getComputedStyle(room);
      const width = room.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const height = room.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const next = fitVoiceGrid(width, height, members.length, parseFloat(cs.getPropertyValue("--font-scale")) || 1);
      setLayout(previous => previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    return () => observer.disconnect();
  }, [fit, members.length]);
  const style = layout ? { "--avatar": `${layout.avatar}px`, gridTemplateColumns: `repeat(${layout.cols}, ${layout.tile}px)` } as CSSProperties : undefined;
  return <ul ref={list} className={`voice-grid${layout ? " fitted" : ""}${layout && !layout.names ? " no-names" : ""}${layout?.fits ? " fits" : ""}`} style={style} aria-label={t("Im Sprachkanal")}>
    {sorted.map(m => {
      const name = memberName(m), talking = speaking.includes(m.user.id);
      const deaf = !!(m.voice_state?.deaf || m.voice_state?.self_deaf);
      const pushed = deaf || !!(m.mute || m.voice_state?.mute || m.voice_state?.self_mute || m.voice_state?.suppress);
      const muted = direct && m.user.id === self ? deaf || shownSelfMute(flip, pushed) : pushed;
      return <li key={m.user.id} className={`voice-member${talking ? " speaking" : ""}${muted ? " muted" : ""}`}
        aria-label={`${name}${m.user.id === self ? t(" (du)") : ""}${talking ? t(", spricht") : ""}${deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`}>
        <span className="voice-avatar">
          {m.user.avatarData ? <img src={m.user.avatarData} alt="" draggable={false}/> : <span>{initials(name)}</span>}
          {muted && <span className="voice-badge" aria-hidden="true">{deaf ? <HeadphoneOff size={13}/> : <MicOff size={13}/>}</span>}
          {direct && m.user.id === self && <SelfMuteButton name={name} muted={pushed} />}
        </span>
        <span className="voice-name" aria-hidden="true">{name}</span>
      </li>;
    })}
  </ul>;
}
/** Logo of the server whose voice channel you are in; the Discord logo outside a call or for a server without one. */
export function DiscordServerIcon({ size = 24 }: { size?: number }) {
  const { run } = useDeckActions();
  const snapshot = useSnapshotOf("discord");
  const guild = snapshot.discord?.ready ? snapshot.discord.voice?.guild_id ?? "" : "";
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    setIcon(null);
    // Server logos come from the PC's Discord connection; a phone or the preview shows the Discord logo.
    if (!guild || hostRole() !== "panel") return;
    let live = true;
    void run("discord.action", { action: "servers" })
      .then((data) => { if (live) setIcon(data?.guilds?.find((g) => g.id === guild)?.icon ?? null); });
    return () => { live = false; };
  }, [guild, run]);
  return icon ? <img className="server-logo" src={icon} alt="" width={size} height={size} draggable={false} /> : <DiscordLogo size={size} />;
}
export function DiscordWidget({ expanded = false, onOpen }: { expanded?: boolean; onOpen?: () => void } = {}) {
  const { run, update, toast } = useDeckActions();
  const profile = useProfile();
  // While the card is shown the host checks Discord's voice state (besides its events) every 30 s.
  useDemand("discord");
  const snapshot = useSnapshotOf("discord", "discordSpeaking");
  const discord = snapshot.discord;
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [servers, setServers] = useState<{id:string;name:string;icon?:string|null}[] | null>(null);
  const favorites = profile.settings.discordFavorites ?? [];
  const isFavorite = (id: string) => favorites.some(f => f.id === id);
  const toggleFavorite = (channel: RecentChannel) => {
    toast(isFavorite(channel.id) ? t("{name} aus den Favoriten entfernt.", { name: channel.name }) : t("{name} als Favorit gemerkt.", { name: channel.name }));
    update(p => {
      const list = p.settings.discordFavorites ?? [];
      p.settings.discordFavorites = list.some(f => f.id === channel.id) ? list.filter(f => f.id !== channel.id) : [...list, channel].slice(0, 12);
    });
  };
  const serverIcon = (guildId: string) => servers?.find(s => s.id === guildId)?.icon;
  const [server, setServer] = useState("");
  const [channels, setChannels] = useState<{id:string;name:string;type:number}[] | null>(null);
  const [recent, setRecent] = useState<RecentChannel[]>(readRecent);
  const currentGuild = discord?.voice?.guild_id ?? "";
  useEffect(() => {
    // The widget needs the server list too: for the logo of the current server and of recent channels.
    if (!discord?.ready) return;
    let live = true, attempts = 0, timer = 0;
    // Logos are fetched by the host in the background; refresh quietly until they are complete.
    const load = () => void run("discord.action",{action:"servers"}).then(data => {
      if (!live) return;
      const guilds = data?.guilds ?? [];
      setServers(guilds);
      setServer(previous => previous || (guilds.some(g => g.id === currentGuild) ? currentGuild : recent.find(r => guilds.some(g => g.id === r.guildId))?.guildId ?? ""));
      if (data?.iconsPending && attempts++ < 12) timer = window.setTimeout(load, 3000);
    });
    load();
    return () => {live = false; window.clearTimeout(timer);};
    // Load the server list once per opened panel; the current guild only preselects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[discord?.ready,run]);
  useEffect(() => {
    if (!server) return;
    let live = true; setChannels(null);
    void run("discord.action",{action:"channels",id:server}).then(data => {
      if (live) setChannels((data?.channels ?? []).filter(c => c.type === 2 || c.type === 13));
    });
    return () => {live = false;};
  },[server,run]);
  // Optimistic mute/deafen: flip immediately, the pushed Discord state confirms or corrects it.
  const [optimistic, setOptimistic] = useState<{ mute?: boolean; deaf?: boolean } | null>(null);
  useEffect(() => { setOptimistic(null); }, [discord?.audio?.mute, discord?.audio?.deaf]);
  const audio = discord?.audio && { ...discord.audio, ...optimistic };
  async function action(name: DiscordVoiceAction, id?: string) {
    if (busy) return false;
    if (name === "mute" && audio) setOptimistic((o) => ({ ...o, mute: !audio.mute }));
    if (name === "deafen" && audio) setOptimistic((o) => ({ ...o, deaf: !audio.deaf }));
    setBusy(name !== "mute" && name !== "deafen");
    try {
      const ok = (await run("discord.action",{action:name,id})) !== undefined;
      if (!ok) setOptimistic(null);
      return ok;
    }
    finally {setBusy(false);}
  }
  async function join(channel: RecentChannel) {
    if (await action("join", channel.id)) { rememberRecent(channel); setRecent(readRecent()); }
  }
  const guildName = servers?.find(s => s.id === server)?.name ?? "";
  // Voice channels of the selected server: under the buttons and in the server pop-up.
  const channelList = channels === null ? <p className="muted"><LoaderCircle className="spin" size={15}/> {" "}{t("Kanäle werden geladen …")}</p>
    : !channels.length ? <p className="muted">{t("Keine Sprachkanäle sichtbar.")}</p>
    : <div className="discord-channel-list">{channels.map(channel => {
      const active = channel.id === discord?.voice?.id;
      const entry = { id: channel.id, name: channel.name, guildId: server, guildName };
      return <ChannelRow key={channel.id} name={channel.name} subtitle={active ? t("Verbunden") : discord?.voice?.id ? t("Wechseln") : t("Beitreten")}
        icon={channel.type === 13 ? <Radio size={20}/> : <Volume2 size={20}/>} active={active} favorite={isFavorite(channel.id)} busy={busy}
        onJoin={() => { void join(entry); setSheet(false); }} onFavorite={() => toggleFavorite(entry)} />;
    })}</div>;
  const quick = recent.filter(r => r.id !== discord?.voice?.id && !isFavorite(r.id)).slice(0, expanded ? 4 : 2);
  // Widget: favourites first, then recent channels to fill up.
  const shortcuts = [...favorites, ...recent.filter(r => !isFavorite(r.id))].filter(c => c.id !== discord?.voice?.id).slice(0, 3);
  const members = discord?.voice?.voice_states ?? [];
  const inCall = !!discord?.ready && !!discord.voice?.id;
  const speaking = snapshot.discordSpeaking ?? [];
  const talking = members.filter(m => speaking.includes(m.user.id)).map(memberName);
  return <div className={`${expanded ? "discord-panel expanded" : "discord-panel compact"}${inCall ? " in-call" : ""}`}>
    {inCall ? <div className="discord-profile discord-call-head"><div className="discord-avatar has-picture"><GuildBadge large name={discord.voice!.guild_id ? servers?.find(s => s.id === discord.voice!.guild_id)?.name ?? "" : ""} icon={serverIcon(currentGuild)}/></div>
        <div><strong>{discord.voice!.name}</strong>
          <span className={talking.length ? "talking" : ""}>{talking.length ? t("Spricht: {names}", { names: talking.join(", ") }) : t("{length} im Sprachkanal", { length: members.length })}</span></div></div>
      : <div className="discord-profile"><div className={`discord-avatar ${discord?.user?.avatarData ? "has-picture" : ""}`}>
          {/* Own profile picture (animated GIFs move); the Discord logo until it is loaded or when there is none. */}
          {discord?.user?.avatarData ? <img src={discord.user.avatarData} alt="" draggable={false} /> : <DiscordLogo size={28}/>}</div>
        <div><strong>{discord?.user?.global_name || discord?.user?.username || "Discord"}</strong>
          <span>{discord?.ready ? t("Desktop verbunden") : t("Desktop-Verbindung")}</span></div></div>}
    {!discord?.ready ? <div className="discord-connect">
      {/* Voice state needs an own Discord application: setting it up is the main action, with its own guide. */}
      <button className="primary-button setup-cta" onClick={() => openGuide("discord")}><BookOpen size={19}/>{t("Anleitung und Einrichtung")}</button>
      <p>{discord?.message ? t(discord.message) : t("Die lokale Verbindung wird geprüft.")}</p>
      <button className="secondary-button" onClick={() => void run("system.open",{name:"discord"})}><DiscordLogo size={18}/>{t("Discord öffnen")}</button></div>
      : <>
        {inCall ? <div className="discord-room"><VoiceGrid members={members} speaking={speaking} self={discord.user?.id} fit={!expanded}/></div>
        : <div className="discord-room"><small>{t("Sprachkanal")}</small><strong>{t("Kein Gespräch aktiv")}</strong>
          {!expanded ? <div className="discord-quick">
              {shortcuts.map(channel => <button key={channel.id} disabled={busy} className={isFavorite(channel.id) ? "favorite" : ""} onClick={() => void join(channel)} aria-label={t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName })}>
                {isFavorite(channel.id) ? <Star size={15} fill="currentColor"/> : <GuildBadge name={channel.guildName} icon={serverIcon(channel.guildId)}/>}<span>{channel.name}</span></button>)}
              <button className="discord-pick" onClick={onOpen}><LayoutGrid size={16}/><span>{t("Kanal wählen")}</span></button>
            </div> : null}
        </div>}
        <div className="discord-switches">
          <button disabled={busy || !audio} aria-pressed={audio?.mute ?? false} onClick={() => void action("mute")}>
            {audio?.mute ? <MicOff/> : <Mic/>}<span>{t("Mikro stumm")}</span></button>
          <button disabled={busy || !audio} aria-pressed={audio?.deaf ?? false} onClick={() => void action("deafen")}>
            {audio?.deaf ? <HeadphoneOff/> : <Headphones/>}<span>{t("Ton aus")}</span></button>
          {discord.voice?.id && <button disabled={busy} onClick={() => void action("leave")}><PhoneOff/><span>{t("Gespräch verlassen")}</span></button>}
        </div>
        {expanded && <div className="discord-browser">
          {audio && <DiscordVolumes audio={audio} members={inCall ? members : []} self={discord.user?.id} />}
          {server &&<section><h4>{t("Sprachkanäle")}{guildName && " · " + guildName}</h4>{channelList}</section>}
          {favorites.length > 0 && <section><h4>{t("Favoriten")}</h4><div className="discord-channel-list">
            {favorites.map(channel => <ChannelRow key={channel.id} name={channel.name} subtitle={channel.id === discord.voice?.id ? t("Verbunden") : channel.guildName}
              icon={<GuildBadge name={channel.guildName} icon={serverIcon(channel.guildId)}/>} active={channel.id === discord.voice?.id} favorite busy={busy}
              onJoin={() => void join(channel)} onFavorite={() => toggleFavorite(channel)} />)}
          </div></section>}
          {quick.length > 0 && <section><h4>{t("Zuletzt genutzt")}</h4><div className="discord-channel-list">
            {quick.map(channel => <ChannelRow key={channel.id} name={channel.name} subtitle={channel.guildName} icon={<Headphones size={20}/>}
              active={false} favorite={false} busy={busy} onJoin={() => void join(channel)} onFavorite={() => toggleFavorite(channel)} />)}
          </div></section>}
          <section><h4>{t("Server")}</h4>
            {servers === null ? <p className="muted"><LoaderCircle className="spin" size={15}/> {" "}{t("Server werden geladen …")}</p>
              : !servers.length ? <p className="muted">{t("Discord meldet keine Server.")}</p>
              : <div className="discord-servers" role="listbox" aria-label={t("Discord-Server")}>
                {servers.map(s => <button key={s.id} role="option" aria-selected={s.id === server} onClick={() => { setServer(s.id); setSheet(true); }} title={s.name}>
                  <GuildBadge name={s.name} icon={s.icon} large/><span className="server-name">{s.name}</span>
                  {s.id === currentGuild && <span className="status-dot" aria-label={t("Aktuelles Gespräch")}/>}</button>)}
              </div>}
            <p className="muted discord-hint">{t("Lange auf einen Sprachkanal drücken merkt ihn als Favorit.")}</p>
          </section>
        </div>}
        {expanded && sheet && server && <Dialog title={guildName || t("Sprachkanäle")} subtitle={t("Sprachkanal wählen · lange drücken für Favorit")} onClose={() => setSheet(false)}>
          {channelList}
        </Dialog>}
      </>}
  </div>;
}
