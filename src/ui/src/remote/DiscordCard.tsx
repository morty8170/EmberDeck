// Discord on a phone or tablet, one card for every size, made of the parts of the Discord page (discord/): the call's channel,
// the people in it as round faces, and the keys, which never move:
// the large one is the PC's microphone with the own picture and says whether one is heard, then its sound, and at the end leaving the call or,
// outside one, joining a voice channel. Where everything goes and how large it is comes from the measured card (discordPlan.ts);
// what has no room steps back whole: people ("+N" opens the menu with everyone), then the channel. Outside a call the PC's
// favourites stand there with who sits in them. The head line is the way into the Discord menu (DiscordSheet.tsx: the people,
// the favourites, the servers and their voice channels), on every card and in a call too: its button lies under the people, the
// channels and the keys, so a tap anywhere else on the card opens it, and the „›“ behind the name shows it. The host allows
// exactly these actions (a fixed list, RemoteCommands.Launch.cs) and only with the right "Discord bedienen"; without it, or
// without Discord on the PC, the card says how things are and has no keys ("+N" still lists everybody in the call). The preview on the PC shows everything but never
// sends. Loaded only on a device (RemoteWidgets.tsx); the PC keeps widgets/DiscordPanel.tsx.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Phone, RotateCcw, Users, type LucideIcon } from "lucide-react";
import { AnimatedPicture } from "../AnimatedPicture";
import { useSnapshot } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { CallLogo, CallTime } from "../discord/CallHead";
import { callName, useLeave } from "../discord/calls";
import { Near } from "../discord/Channels";
import { Key, Keys, LeaveKey, MuteKey, SoundKey } from "../discord/Keys";
import { mayControlDiscord, useOwnVoice, type OwnVoice } from "../discord/ownVoice";
import { memberName, sortPeople } from "../discord/people";
import { useSitting } from "../discord/sitting";
import { Stage } from "../discord/Stage";
import { useDemand } from "../featureHooks";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { textEm, useCardRoom, type CardRoom } from "../widgets/direct/cardRoom";
import { dismissHint, HintChip, useOnceHint } from "../widgets/direct/OnceHint";
import { InfoCover, InfoCue } from "../widgets/InfoCover";
import { Nothing } from "../widgets/Nothing";
import { SoloInfo } from "../widgets/SoloTile";
import { useDevicePlaces, useFavorites, useServers, type FavoriteList, type ServerList } from "./deviceDiscord";
import { CUE, discordPlan, headText, keyWidths, type DiscordPlan } from "./discordPlan";
import { DiscordSheet } from "./DiscordSheet";
import { useLinkState } from "./useLink";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discordCard.css";

/** The one-time hint that a tap mutes a person. */
export const DISCORD_PERSON_HINT = "discord-person";
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** How wide the card's texts are: names in their weight, or (`light`) the lines below them. */
const ruler = ({ font }: CardRoom) => (text: string, light = false) => textEm(text, light ? 500 : 620, font);
/** What the head line opens: its button, the end of its name, and how (`from`: the button that was tapped, for the way back). */
interface Door { ref: RefObject<HTMLButtonElement | null>; leads: string; open: (from: HTMLElement | null) => void }

export function DiscordCard() {
  useDemand("discord");
  const root = useRef<HTMLDivElement>(null), room = useCardRoom(root), allowed = mayControlDiscord(useLinkState()), discord = useSnapshot((s) => s.discord);
  const call = discord?.ready && discord.voice?.id ? discord.voice : null, menu = allowed && !!discord?.ready, voice = useOwnVoice(discord), [open, setOpen] = useState<"menu" | "people" | null>(null);
  const favorites = useFavorites(menu && (!call || !!open)), servers = useServers(menu && (!call || !!open));
  // The focus goes back to what opened the sheet, or to the head line where that is gone (the call began or ended).
  const head = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  const back = useRef<RefObject<HTMLElement | null>>({ get current() { return opener.current?.isConnected ? opener.current : head.current; } });
  // Without the right it shows the people alone, and only where they have no room on the card.
  const door: Door = { ref: head, leads: allowed ? t("Alle Server") : t("Alle zeigen"), open: (from) => { opener.current = from; if (allowed) { favorites.read(); servers.again(); } setOpen(allowed ? "menu" : "people"); } };
  // (Nothing to show any more, the right came or went: it does not open again by itself.)
  const shown = open === "menu" ? menu : open === "people" && !allowed && !!call;
  useEffect(() => { if (open && !shown) setOpen(null); }, [open, shown]);
  return <div ref={root} className={`remote-discord${call ? " remote-call" : ""}`}>
    {!discord?.ready ? <Nothing icon={DiscordLogo as unknown as LucideIcon} title={t("Discord nicht verbunden")} detail={[discord?.message && t(discord.message), t("Am PC einrichten.")].filter(Boolean).join(" ")} />
      : call ? <Call discord={discord} call={call} voice={voice} allowed={allowed} room={room} door={door} />
      : allowed ? <NoCall discord={discord} voice={voice} favorites={favorites} servers={servers} room={room} door={door} /> : <OnlyLook discord={discord} room={room} />}
    {shown && discord && <DiscordSheet discord={discord} favorites={favorites} servers={servers} look={!allowed} returnFocus={back.current} onClose={() => setOpen(null)} />}
  </div>;
}

const userName = (discord: DiscordState) => discord.user?.global_name || discord.user?.username || "Discord";
const inChannel = (n: number) => t("{n} im Kanal", { n });

/** Outside a call on a device that may only look: the PC's microphone and sound. */
function OnlyLook({ discord, room }: { discord: DiscordState; room: CardRoom }) {
  const { audio } = discord, mic = audio?.mute ? t("Mikro: stumm") : t("Mikro: an"), sound = audio?.deaf ? t("Ton: aus") : t("Ton: an");
  // In one line, or it says less: never "Ton: an" alone below the rest.
  const line = (...parts: string[]) => parts.join(" · ").replace(/ /g, "\u00a0");
  return <SoloInfo icon={DiscordLogo} names={[t("Kein Gespräch")]} room={room}
    states={audio ? [line(mic, sound), line(mic)] : [userName(discord)]}
    notes={[t("Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.")]} />;
}

/* ---------------- the frame: head line, room below, the keys ---------------- */

/** The longest word on a key (em), of both sets: no key changes when a call begins or ends. */
const longestKey = (em: (text: string) => number) => Math.max(...[t("Mikro an"), t("Ton aus"), t("Verlassen"), t("Beitreten")].map((word) => em(word)));

/** The parts on the places the plan gives them. */
function Frame({ plan, room, word, head, main, keys }: { plan: DiscordPlan; room: CardRoom; word: number; head: ReactNode; main: ReactNode; keys: ReactNode }) {
  const size = (name: string, box: { width: number; height: number } | null) => box ? { [`--${name}-w`]: px(box.width), [`--${name}-h`]: px(box.height) } : {};
  // One below the other they are as wide as the card, beside the head line as wide as the plan has it.
  const all = plan.button && (plan.form === "stack" ? room.width - 2 * plan.side : 3 * plan.button.width + 2 * plan.gap), wide = all && keyWidths(all, plan.gap, word);
  return <div className="discord-card" data-form={plan.form} data-main={!!plan.main || undefined} data-low={(plan.form === "stack" && !plan.main && plan.head.lines < 2) || undefined}
    style={{ "--pad": `${px(plan.pad)} ${px(plan.side)}`, "--gap": px(plan.gap), "--space": px(plan.space), "--lap": px(plan.lap), ...size("head", plan.head), ...size("main", plan.main), ...size("key", plan.button) } as CSSProperties}>
    {head}
    {plan.main && <div className="discord-main">{main}</div>}
    {wide && <div className="discord-keys" style={{ width: px(all), "--mic": px(wide.mic), "--other": px(wide.other) } as CSSProperties}>{keys}</div>}
  </div>;
}

/** The head line: a picture where there is room for it, the name, and below or beside it a note or how many are there.
 * With a `door` its button covers the card, below everything else that can be tapped, and „›“ stands behind the name. `hint`: a
 * one-time hint in the note's place, its wordings the longest first; where none fits whole the note stays. */
function Head({ box, room, names, notes, count, whole, alone, picture, logo, since, talking = false, hint, door }: {
  box: DiscordPlan["head"]; room: CardRoom; names: string[]; notes: string[]; count?: number; whole?: string; alone: boolean; picture: ReactNode; /** It is a server's. */ logo?: boolean; /** Since when the call goes on: at the end of a head of two lines with the room for it. */ since?: string;
  talking?: boolean; hint?: { tips: string[]; text: string; dismiss: () => void } | false; door: Door | null }) {
  const em = ruler(room), timed = !!since && box.lines === 2 && box.width >= 250 * room.scale, write = (below: string[]) => headText(timed ? { ...box, width: box.width - 74 * room.scale } : box, { names, notes: below, alone, count: count === undefined ? 0 : em(String(count), true) + 1.5, cue: door ? CUE : 0, dress: logo }, em);
  const hinted = hint ? write(hint.tips) : null, text = hinted?.note ? hinted : write(notes), hinting = !!hint && !!hinted?.note;
  const style = { "--head-font": px(text.font), "--head-small": px(text.small), "--logo": px(text.logo) } as CSSProperties;
  // (Where the line says who speaks, a screen reader hears how many are there as well.)
  const told = hinting ? whole : talking && text.note ? `${text.note}, ${whole}` : text.note ?? whole;
  return <>
    {door && <InfoCover ref={door.ref} name={`${[names[0], told].filter(Boolean).join(", ")} · ${door.leads}`} onOpen={() => { if (hinting) hint.dismiss(); door.open(door.ref.current); }} />}
    <div className="remote-call-head" data-lines={box.lines} data-door={!!door || undefined} style={style}>
      {text.logo > 0 && <span className="discord-logo" aria-hidden="true">{picture}</span>}
      <strong className="remote-call-name" data-rows={text.rows} title={names[0]} aria-hidden={!!door || undefined}>{text.name}</strong>
      {door && <InfoCue />}
      {hinting ? <HintChip short={hinted.note!} text={hint.text} onDismiss={hint.dismiss} /> : (text.note || text.count) && <small className="remote-call-count" data-talking={talking || undefined}
        {...(door ? { "aria-hidden": true } : whole ? { role: "img", "aria-label": told, title: told } : {})}>{text.note ?? <><Users aria-hidden="true" />{count}</>}</small>}
      {timed && <CallTime since={since} />}
    </div>
  </>;
}

/* ---------------- in a call ---------------- */

function Call({ discord, call, voice, allowed, room, door }: { discord: DiscordState; call: NonNullable<DiscordState["voice"]>; voice: OwnVoice; allowed: boolean; room: CardRoom; door: Door }) {
  const leave = useLeave(call), em = ruler(room), name = callName(call), members = call.voice_states ?? [], word = longestKey(em), plan = discordPlan(room, allowed, em(name), word);
  const alone = !plan.main, count = inChannel(members.length), server = call.guild?.name;
  // The hint stands below the channel's name in the place of how many are there, never over the people.
  const due = useOnceHint(DISCORD_PERSON_HINT, allowed && members.some((m) => m.user.id !== discord.user?.id) && !!plan.main);
  return <Frame plan={plan} room={room} word={word}
    head={<Talking names={alone ? sortPeople(members, discord.user?.id).map((m) => [m.user.id, memberName(m)]) : []}>{(talking) => <Head box={plan.head} room={room} names={[name]} count={members.length} whole={count} alone={alone} talking={talking.length > 0}
      notes={talking.length ? [t("Spricht: {names}", { names: talking.join(", ") }), t("Spricht: {names}", { names: talking[0] })] : server ? [`${server}, ${count}`, server, count] : [count]} since={call.since}
      picture={call.guild ? <CallLogo guild={call.guild} /> : <DiscordLogo />} logo={!!call.guild} door={allowed || (alone && members.length > 0) ? door : null}
      hint={due.visible && { tips: [t("Tippen: für dich stumm")], text: t("Tippe auf eine andere Person, um sie für dich stummzuschalten."), dismiss: due.dismiss }} />}</Talking>}
    main={plan.main && members.length > 0 && <Stage discord={discord} call={call} voice={voice} others onUse={() => dismissHint(DISCORD_PERSON_HINT)} onMore={door.open} />}
    keys={plan.button && <Keys><MuteKey voice={voice} own /><SoundKey voice={voice} ready={!!discord.audio} /><LeaveKey onLeave={() => void leave()} /></Keys>} />;
}
/** Who speaks, for a card without room for the people: only the head line is drawn again while they talk. */
function Talking({ names, children }: { names: [id: string, name: string][]; children: (talking: string[]) => ReactNode }) {
  const speaking = useSnapshot((s) => names.filter(([id]) => s.discordSpeaking?.includes(id)).map(([, name]) => name).join("\n"));
  return children(speaking ? speaking.split("\n") : []);
}

/* ---------------- outside a call: the PC's favourites ---------------- */

function NoCall({ discord, voice, favorites, servers, room, door }: { discord: DiscordState; voice: OwnVoice; favorites: FavoriteList; servers: ServerList; room: CardRoom; door: Door }) {
  const em = ruler(room), word = longestKey(em), plan = discordPlan(room, true, 0, word), { places, join, joining } = useDevicePlaces(favorites, servers.guilds);
  const list = Array.isArray(places) ? places : [], rooms = useSitting(plan.main && hostRole() === "remote" ? list.map(({ id }) => id) : []);
  return <Frame plan={plan} room={room} word={word}
    head={<Head box={plan.head} room={room} names={[t("Kein Gespräch aktiv"), t("Kein Gespräch")]} notes={[userName(discord)]} alone
      picture={discord.user?.avatarData ? <AnimatedPicture src={discord.user.avatarData} /> : <DiscordLogo />} door={door} />}
    main={places && <Near places={list} rooms={rooms} go={{ inCall: false, joining, join: (place) => void join(place), refusal: null }} onAll={door.open}
      lead={places === "failed" ? <button type="button" className="dc-row-button" aria-label={t("Favoriten nicht geladen – erneut versuchen")} onClick={favorites.again}><span className="dc-server" aria-hidden="true"><RotateCcw /></span>
        <span className="dc-words"><strong>{t("Favoriten nicht geladen")}</strong><small>{t("Erneut versuchen")}</small></span></button> : undefined} />}
    keys={plan.button && <Keys><MuteKey voice={voice} /><SoundKey voice={voice} ready={!!discord.audio} />
      <Key kind="join" icon={Phone} word={t("Beitreten")} label={t("Einem Sprachkanal beitreten")} opens onTap={(event: MouseEvent<HTMLButtonElement>) => door.open(event.currentTarget)} /></Keys>} />;
}
