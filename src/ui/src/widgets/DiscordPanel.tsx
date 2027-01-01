// The Discord card on a page of the PC: its head line with the server's logo, the people of a call as round faces (a tap mutes somebody
// for you) or the channels to go to with who sits there, and the keys, the microphone's with the own picture, placed and sized for
// the card (discordDeck.ts) and made of the parts of the Discord page (discord/). Nothing scrolls. The Discord window with the servers
// is discord/DiscordWindow.tsx: outside a call "Alle Server" opens it, in a call the card's head line („›“ behind the name) and "+N";
// a card without room for the name has a key for it. Not connected, the card leads to the setup. The card of a phone or tablet is
// remote/DiscordCard.tsx.
import { useMemo, useRef, type CSSProperties } from "react";
import { BookOpen, LayoutGrid } from "lucide-react";
import { AnimatedPicture } from "../AnimatedPicture";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { callName, useLeave } from "../discord/calls";
import { Near, type Go } from "../discord/Channels";
import { CallTime } from "../discord/CallHead";
import { Key, Keys, LeaveKey, MuteKey, SoundKey } from "../discord/Keys";
import { useOwnVoice } from "../discord/ownVoice";
import { useGuilds, usePlaces } from "../discord/panelDiscord";
import { useSitting } from "../discord/sitting";
import { Stage } from "../discord/Stage";
import { useDemand } from "../featureHooks";
import { openGuidePage } from "../guidePages";
import { t } from "../i18n";
import { emWidth, linesOf } from "../textWidth";
import { deckMessage, discordDeck } from "./discordDeck";
import { GuildBadge } from "./Discord";
import { InfoCover, InfoCue } from "./InfoCover";
import { px, usePanelRoom } from "./panelRoom";
import "../locales/en-discord37";
import "./discordPanel.css";

/** `onOpen`: opens the Discord window (missing where there is none, in a preview). */
export function DiscordPanel({ onOpen }: { onOpen?: () => void }) {
  // While the card is shown the host checks Discord's voice state (besides its events) every 30 s.
  useDemand("discord");
  const { run } = useDeckActions(), discord = useSnapshot((s) => s.discord), ready = !!discord?.ready, call = ready && discord.voice?.id ? discord.voice : null;
  const root = useRef<HTMLDivElement>(null), room = usePanelRoom(root), em = useMemo(() => emWidth(600, 16), []);
  const { guilds } = useGuilds(ready), { places, join, joining } = usePlaces(guilds), guild = call?.guild, voice = useOwnVoice(discord), leave = useLeave(call);
  const rooms = useSitting(ready && !call ? places.map(({ id }) => id) : []), go: Go = { inCall: false, joining, join: (place) => void join(place), refusal: null };
  const words = ready ? [t("Mikro stumm"), t("Ton aus"), ...(call ? [t("Verlassen")] : [])] : [t("Anleitung und Einrichtung"), t("Discord öffnen")], leads = !!onOpen && !!call;
  // A low card without room for the call's name has a key more: the way to the servers.
  const own = discordDeck(room, ready ? (call ? "call" : "idle") : "setup", words, em), extra = leads && !own.name && room.width >= 4 * room.finger + 24;
  const plan = extra ? discordDeck(room, "call", [...words, t("Kanal wählen")], em) : own, { middle } = plan;
  const message = discord?.message ? t(discord.message) : t("Die lokale Verbindung wird geprüft."), thin = useMemo(() => emWidth(400, 15), []);
  const count = call && t("{n} im Kanal", { n: call.voice_states?.length ?? 0 }), note = call ? guild?.name || count! : ready ? t("Kein Gespräch aktiv") : t("Discord nicht verbunden");
  // A sentence that is not whole says nothing: then the short one, where the head line does not say it already, else none.
  const says = ready || !middle || middle.height < 20 ? null : (plan.name > 0 ? [message] : [message, note]).map((text) => ({ text, ...deckMessage(middle, text, thin, 13 / room.scale) })).find(({ text, font, lines }) => linesOf(text, middle.width / font, thin) <= lines);
  const name = call ? callName(call) : discord?.user?.global_name || discord?.user?.username || "Discord";
  // (Behind the name in one line with it: whole, or not at all. Below it the name "Discord" stands already.)
  const below = plan.inline ? [note, count ?? note].find((text) => (1.45 + em(name)) * plan.name + 34 + em(text) * plan.note <= room.width) : ready ? note : t("Nicht verbunden");
  // How long the call goes on gives way where the name would lose letters for it (a very long one is cut anyway).
  const head = room.width - 1.24 * plan.face, wide = em(name) * plan.name + 14, timed = !!call && plan.face > 0 && plan.look === "stack" && (wide + 74 <= head || wide > 1.25 * head);
  // (A call of no known server has no logo: Discord's own would look like one.)
  const opens = `${[name, guild?.name, count ?? note].filter(Boolean).join(", ")} – ${t("Discord-Fenster öffnen")}`, picture = call ? guild && <GuildBadge large name={guild.name} icon={guild.icon} />
    : discord?.user?.avatarData ? <AnimatedPicture src={discord.user.avatarData} /> : <DiscordLogo size={28} />;
  return <div ref={root} className={`discord-deck${call ? " in-call" : ""}`} data-look={plan.look}
    style={{ "--gap": px(plan.gap), "--head": px(plan.head), "--face-size": px(plan.face), "--title": px(plan.name), "--line": px(plan.note), "--wide": px(middle?.width ?? 0), "--high": px(middle?.height ?? 0), "--key": px(plan.keys.height), "--key-wide": px(plan.keys.width) } as CSSProperties}>
    {leads && plan.name > 0 && <InfoCover name={opens} title={opens} onOpen={onOpen} />}
    {plan.name > 0 && <div className="deck-head" data-inline={plan.inline || undefined}>
      {(plan.face > 0 || plan.inline) && picture && <span className="deck-picture" data-round={!call || undefined}>{picture}</span>}
      <span className="deck-words"><strong title={name}><bdi>{name}</bdi>{leads && <InfoCue />}</strong>{below && <small title={below}>{below}</small>}</span>
      {timed && <CallTime since={call.since} />}</div>}
    {!ready ? says && <p className="deck-message" title={message} style={{ "--say": px(says.font), "--lines": says.lines } as CSSProperties}><span>{says.text}</span></p>
      : middle && <div className="deck-middle">{call ? <Stage discord={discord} call={call} voice={voice} others onMore={onOpen ?? (() => undefined)} /> : <Near places={places} rooms={rooms} go={go} onAll={onOpen} />}</div>}
    {ready ? <Keys className="deck-keys"><MuteKey voice={voice} own={!!call} /><SoundKey voice={voice} ready={!!discord.audio} />
        {call && <LeaveKey onLeave={() => void leave()} />}{(extra || (!call && !middle && onOpen)) && <Key kind="plain" icon={LayoutGrid} word={t("Kanal wählen")} label={t("Kanal wählen")} opens onTap={() => onOpen?.()} />}</Keys>
      : <div className="deck-setup" style={{ "--ways": plan.keys.cols } as CSSProperties}><button className="primary-button setup-cta" onClick={() => openGuidePage("discord")}><BookOpen /><span>{t("Anleitung und Einrichtung")}</span></button>
        {(plan.keys.cols > 1 || middle) && <button className="secondary-button" onClick={() => void run("system.open", { name: "discord" })}><DiscordLogo size={18} /><span>{t("Discord öffnen")}</span></button>}</div>}
  </div>;
}
