// Discord text channels (opt-in): read the recent messages of a channel over the local Discord connection, see new ones
// arrive and mentions as notifications. Writing happens in Discord itself: "In Discord antworten" opens the channel there.
// The same as the chat of the Discord page and behind the tab "Chat" of the Discord window (discord/textPart.ts), where it begins with
// the channel read last, else the first of the quick ones.
// Discord offers no official way for EmberDeck to send messages, and EmberDeck does not use unofficial ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, ChevronDown, ExternalLink, Hash, LoaderCircle, MessageSquareText, Star } from "lucide-react";
import "./discordText.css";
import { subscribe } from "./bridge";
import { useDeckActions, useProfile, useSnapshotOf } from "./DeckContext";
import { GuildBadge } from "./widgets";
import { initials } from "./discord/people";
import "./discord/discord.css";
import { openSettingsTab } from "./IntegrationGuide";
import { t } from "./i18n";
import "./locales/en-direct-l9d";
import "./locales/en-discord37";
import "./locales/en-discord37-pc";
import "./locales/en-host";
import { timeOfDay } from "./calendarTime";

export type Server = { id: string; name: string; icon?: string | null };
export type Channel = { id: string; name: string; type: number };
export type DiscordMessage = { id: string; author: string; authorId?: string; avatarData?: string | null; content?: string | null; time?: number | null; mentioned: boolean; attachments: number; embeds: number; edited: boolean; channelId?: string };
export type Messages = { id: string; name?: string; guildId?: string; messages: DiscordMessage[] };
export type TextFavorite = { id: string; name: string; guildId: string; guildName: string };

/** The channel read last while the page lives. */
type Reading = { id: string; name: string; guildId: string };
let lastRead: Reading | null = null;
/** Tests only: no channel of one test is open in the next. */
export function forgetTextChannelForTests() { lastRead = null; }

export function DiscordTextCard() {
  const { run, update, toast } = useDeckActions();
  const profile = useProfile();
  const snapshot = useSnapshotOf("discord");
  const discord = snapshot.discord as (typeof snapshot.discord & { text?: { enabled: boolean; granted: boolean; refused: boolean } }) | undefined;
  const enabled = !!profile.settings.discordText;
  const [servers, setServers] = useState<Server[] | null>(null);
  const [server, setServer] = useState("");
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [channel, choose] = useState<Reading | null>(() => { const [first] = profile.settings.discordTextFavorites ?? []; return lastRead ?? (first ? { id: first.id, name: first.name, guildId: first.guildId } : null); });
  const setChannel = (next: Reading | null) => { if (next) lastRead = next; else if (channel) setServer(channel.guildId); choose(next); };
  const [messages, setMessages] = useState<DiscordMessage[] | null>(null);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  const favorites = profile.settings.discordTextFavorites ?? [];
  const ready = !!discord?.ready && enabled;
  const [channelsFailed, setChannelsFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [serversFailed, setServersFailed] = useState(false), [asks, setAsks] = useState(0);
  // Right after switching text channels on, Discord signs in again with the reading permission; a request in that
  // moment fails. A failed list is asked for again (until 0.23 it stayed empty for good: "wird nicht geladen").
  useEffect(() => {
    if (!ready || servers) return;
    let live = true, timer = 0, attempts = 0;
    const load = () => void run("discord.action", { action: "servers" }).then((r) => {
      if (!live) return;
      if (r?.guilds) setServers(r.guilds);
      else if (attempts++ < 6) timer = window.setTimeout(load, 2500);
      else setServersFailed(true);
    });
    load();
    return () => { live = false; window.clearTimeout(timer); };
  }, [ready, servers, run, asks]);
  useEffect(() => {
    if (!ready || !server) return;
    let live = true; setChannels(null); setChannelsFailed(false);
    void run("discord.action", { action: "textChannels", id: server }).then((r) => {
      if (!live) return;
      if (r?.channels) setChannels(r.channels); else { setChannels([]); setChannelsFailed(true); }
    });
    return () => { live = false; };
  }, [ready, server, run, retry]);
  useEffect(() => {
    if (!ready || !channel) return;
    let live = true; setMessages(null); setError(""); setFresh(new Set());
    void run("discord.action", { action: "messages", id: channel.id }).then((r) => {
      if (!live) return;
      if (!r) { setError(t("Discord liefert für diesen Kanal keine Nachrichten.")); setMessages([]); return; }
      setMessages(r.messages);
      void run("discord.action", { action: "watch", id: channel.id });
    });
    return () => { live = false; void run("discord.action", { action: "watch" }); };
  }, [ready, channel?.id, run]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => subscribe("discordText", ({ evt, message }) => {
    if (!channel || message.channelId !== channel.id) return;
    setMessages((old) => {
      const current = old ?? [];
      if (evt === "MESSAGE_DELETE") return current.filter((m) => m.id !== message.id);
      if (evt === "MESSAGE_UPDATE") return current.map((m) => m.id === message.id ? { ...m, ...message } : m);
      return [...current.filter((m) => m.id !== message.id), message].slice(-80);
    });
    if (evt === "MESSAGE_CREATE") setFresh((s) => new Set([...s, message.id]));
  }), [channel]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages?.length]);
  const guildName = (id: string) => servers?.find((s) => s.id === id)?.name ?? "";
  const isFavorite = (id: string) => favorites.some((f) => f.id === id);
  const toggleFavorite = (c: TextFavorite) => {
    if (!isFavorite(c.id) && favorites.length >= 12) { toast(t("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.")); return; }
    update((p) => {
      const now = p.settings.discordTextFavorites ?? [];
      const next = now.some((f) => f.id === c.id) ? now.filter((f) => f.id !== c.id) : [...now, c];
      if (next.length) p.settings.discordTextFavorites = next; else delete p.settings.discordTextFavorites;
    });
  };
  /** Also beside the quick ones themselves: one whose channel or server is gone is taken away there. */
  const starOf = (c: TextFavorite) => <button className={`icon-button small ${isFavorite(c.id) ? "active" : ""}`} aria-pressed={isFavorite(c.id)} aria-label={t("#{name} als Schnellzugriff", { name: c.name })}
    onClick={() => toggleFavorite(c)}><Star size={18} fill={isFavorite(c.id) ? "currentColor" : "none"} /></button>;
  const sorted = useMemo(() => messages ?? [], [messages]);
  if (!discord?.ready) return null;
  // Off (the default): one tap switches reading on, instead of a card that silently stays empty.
  if (!enabled) return <div className="discord-text off">
    <div className="discord-text-head">
      <span className="stat-label"><MessageSquareText size={18} />{t("Textkanäle")}</span>
      <span className="discord-text-actions">
        <button className="primary-button" onClick={() => update((p) => { p.settings.discordText = true; })}>{t("Textkanäle einschalten")}</button>
        <button className="text-button" onClick={() => openSettingsTab("integrations")}>{t("Mehr dazu")}</button>
      </span>
    </div>
    <p className="muted">{t("Hier mitlesen und Erwähnungen sehen. Schreiben nur in Discord.")}</p>
  </div>;
  if (discord.text?.refused) return <div className="discord-text refused">
    <span className="stat-label"><MessageSquareText size={18} />{t("Textkanäle")}</span>
    <p className="muted">{t("Discord erlaubt dieser Anwendung keine Textkanäle (Bereich messages.read). Das geht nur für Anwendungen, bei denen du als Tester eingetragen bist.")}</p>
    <button className="text-button" onClick={() => openSettingsTab("integrations")}>{t("Einstellungen")}</button>
  </div>;
  const known = channel && (guildName(channel.guildId) || favorites.find((f) => f.id === channel.id)?.guildName);
  return <div className="discord-text">
    {channel ? <button type="button" className="discord-text-open" aria-label={t("Anderen Textkanal wählen, offen: #{name}", { name: channel.name })} onClick={() => setChannel(null)}>
        <Hash aria-hidden="true" /><strong>{channel.name}</strong>{known && <small>{known}</small>}<ChevronDown aria-hidden="true" /></button>
      : <span className="stat-label"><MessageSquareText size={18} />{t("Textkanäle")}</span>}
    {!channel ? <>
      {favorites.length > 0 && <div className="discord-text-favorites">{favorites.map((f) => <span key={f.id} className="discord-text-favorite"><button onClick={() => setChannel({ id: f.id, name: f.name, guildId: f.guildId })}>
        <span>#{f.name}</span><small>{f.guildName}</small></button>{starOf(f)}</span>)}</div>}
      {serversFailed ? <p className="info-box warn">{t("Discord hat die Server gerade nicht geliefert.")} <button className="text-button" onClick={() => { setServersFailed(false); setAsks((n) => n + 1); }}>{t("Erneut versuchen")}</button></p>
        : servers === null ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Server werden geladen …")}</p>
        : <div className="discord-servers compact" role="listbox" aria-label={t("Discord-Server")}>
          {servers.map((s) => <button key={s.id} role="option" aria-selected={s.id === server} onClick={() => setServer(s.id)} title={s.name}><GuildBadge name={s.name} icon={s.icon} /></button>)}
        </div>}
      {server && (channels === null ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Kanäle werden geladen …")}</p>
        : channelsFailed ? <p className="info-box warn">{t("Discord hat die Kanäle gerade nicht geliefert.")} <button className="text-button" onClick={() => setRetry((n) => n + 1)}>{t("Erneut versuchen")}</button></p>
        : !channels.length ? <p className="muted">{t("Keine Textkanäle sichtbar.")}</p>
        : <div className="discord-text-channels">{channels.map((c) => <div key={c.id} className="discord-text-channel">
          <button onClick={() => setChannel({ id: c.id, name: c.name, guildId: server })}><Hash size={18} /><span>{c.name}</span></button>
          {starOf({ id: c.id, name: c.name, guildId: server, guildName: guildName(server) })}
        </div>)}</div>)}
    </> : <>
      <div className="discord-messages" ref={list} aria-live="polite">
        {messages === null ? <p className="muted"><LoaderCircle className="spin" size={15} /> {t("Nachrichten werden geladen …")}</p>
          : error ? <p className="info-box warn">{error}</p>
          : !sorted.length ? <p className="muted">{t("Noch keine Nachrichten.")}</p>
          : sorted.map((m) => <div key={m.id} className={`discord-message ${m.mentioned ? "mention" : ""} ${fresh.has(m.id) ? "fresh" : ""}`}>
            <span className="dc-face" aria-hidden="true">{m.avatarData ? <img src={m.avatarData} alt="" draggable={false} /> : <span className="dc-letters">{initials(m.author)}</span>}</span>
            <span className="discord-message-body">
              <span className="discord-message-head"><strong>{m.author}</strong><small>{m.time ? timeOfDay(m.time) : ""}{m.edited ? " · " + t("bearbeitet") : ""}</small>{m.mentioned && <AtSign size={13} />}</span>
              {m.content && <span className="discord-message-text">{m.content}</span>}
              {(m.attachments > 0 || m.embeds > 0) && <small className="muted">{[m.attachments ? t("{n} Anhänge", { n: m.attachments }) : null, m.embeds ? t("{n} Vorschauen", { n: m.embeds }) : null].filter(Boolean).join(" · ")}</small>}
            </span>
          </div>)}
      </div>
      <button type="button" className="secondary-button discord-text-reply" title={t("Nachrichten schreiben geht nur in Discord selbst; EmberDeck öffnet den Kanal dort.")}
        onClick={() => void run("discord.openChannel", { guildId: channel.guildId, channelId: channel.id })}><ExternalLink size={19} aria-hidden="true" />{t("In Discord antworten")}</button>
    </>}
  </div>;
}
