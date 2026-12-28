// Discord on a phone or tablet, one card for every size: the call's channel, the people in it, and three buttons of one
// size that never move – the PC's microphone, its sound, and leaving the call or, outside one, joining a voice channel.
// Where everything goes and how large it is comes from the measured card (discordPlan.ts); what has no room steps
// back whole: first the people's names, then people ("+N" opens the menu with everyone, DiscordCallDirect.tsx), then the
// channel. The people are buttons too, in every size. The head line is the way into the Discord menu (DiscordSheet.tsx: the
// people, the favourites, the servers and their voice channels), on every card and in a call too: its button lies under the
// people, the tiles and the three buttons, so a tap anywhere else on the card opens it, and the „›“ behind the name shows
// it. Outside a call „Alle Server“ beside the favourites and the green button lead there as well. The host allows exactly
// these actions (a fixed list, RemoteCommands.Launch.cs) and only with the right "Discord bedienen"; without it, or without
// Discord on the PC, the card says how things are and has no buttons (a card without room for the people lists them on a
// tap). The preview on the PC shows everything but never sends. Loaded only on a device (RemoteWidgets.tsx); the PC keeps
// widgets/Discord.tsx.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from "react";
import { HeadphoneOff, Headphones, LayoutGrid, Mic, MicOff, Phone, PhoneOff, Star, Users } from "lucide-react";
import { AnimatedPicture } from "../AnimatedPicture";
import type { DiscordFavorite } from "../commands";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { t, tIn } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { DeckTile } from "../widgets/Controls";
import { textEm, useCardRoom, type CardRoom } from "../widgets/direct/cardRoom";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { EvenTiles, type EvenTile } from "../widgets/direct/EvenTiles";
import { HintChip, useOnceHint } from "../widgets/direct/OnceHint";
import { callName, DISCORD_PERSON_HINT, memberName, People, PeopleSheet, sortPeople, useJoin, useLeave, useSoundSwitch, useWayBack, type CallPeople } from "../widgets/DiscordCallDirect";
import { mayControlDiscord, useDiscordSelfMute } from "../widgets/discordSelfMute";
import { InfoCover, InfoCue } from "../widgets/InfoCover";
import { SoloInfo } from "../widgets/SoloTile";
import { CUE, discordPlan, FINGER, headText, keyWord, peoplePlan, type DiscordPlan } from "./discordPlan";
import { DiscordSheet, joinTiles, type FavoriteList, type Session } from "./DiscordSheet";
import { useLinkState } from "./useLink";
import "../locales/en-direct-l9d";
import "./discordCard.css";

/** One card for every size, so a larger one lets nobody be tapped less: its people just show only where the device's setting
 * asks for the controls of the PC („Knöpfe wie am PC“, widgets/direct/controlStyle.ts). */
const normalSize = { width: 0, height: 0, asked: true } as const;
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** How wide the card's texts are: names in their weight, or (`light`) the lines below them. */
const ruler = ({ font }: CardRoom) => (text: string, light = false) => textEm(text, light ? 500 : 620, font);
type SoundSwitch = ReturnType<typeof useSoundSwitch>;
/** What the head line opens: its button, the end of its name, and how (`from`: the button that was tapped, for the way back). */
interface Door { ref: RefObject<HTMLButtonElement | null>; leads: string; open: (from: HTMLElement | null) => void }

export function DiscordCard() {
  useDemand("discord");
  const root = useRef<HTMLDivElement>(null), room = useCardRoom(root);
  const direct = useControlStyle("discord", root, normalSize) === "direct";
  const allowed = mayControlDiscord(useLinkState());
  const { discord, discordSpeaking } = useSnapshotOf("discord", "discordSpeaking");
  const call = discord?.ready && discord.voice?.id ? discord.voice : null, menu = allowed && !!discord?.ready;
  const sound = useSoundSwitch(!!discord?.audio?.deaf), [open, setOpen] = useState(false);
  const favorites = useFavorites(menu && (!call || open));
  const self = discord?.user?.id;
  const people: CallPeople | null = call && { members: sortPeople(call.voice_states ?? [], self), speaking: discordSpeaking ?? [], self, audio: discord?.audio && { ...discord.audio, deaf: sound.deaf } };
  // The focus goes back to what opened the sheet, or to the head line where that is gone (the call began or ended).
  const head = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  const back = useRef<RefObject<HTMLElement | null>>({ get current() { return opener.current?.isConnected ? opener.current : head.current; } });
  const door: Door = { ref: head, leads: menu ? t("Server & Kanäle") : t("Alle zeigen"), open: (from) => { opener.current = from; if (menu) favorites.read(); setOpen(true); } };
  // (Nothing to show any more, the right or the call is gone: it does not come back by itself with the next one.)
  const shown = open && (menu || !!people);
  useEffect(() => { if (open && !shown) setOpen(false); }, [open, shown]);
  const close = () => setOpen(false);
  return <div ref={root} className={`remote-discord${call ? " remote-call" : ""}`} data-direct={direct || undefined}>
    {!discord?.ready ? <SoloInfo off icon={DiscordLogo} names={["Discord"]} states={[t("Nicht verbunden")]} room={room}
        notes={[...(discord?.message ? [t(discord.message)] : []), t("Die Verbindung richtest du am PC ein.")]} />
      : call && people ? <Call discord={discord} voice={call} people={people} sound={sound} direct={direct} allowed={allowed} room={room} door={door} />
      : allowed ? <NoCall discord={discord} sound={sound} favorites={favorites} room={room} door={door} /> : <OnlyLook discord={discord} room={room} />}
    {shown && discord && (menu ? <DiscordSheet discord={discord} call={people} favorites={favorites} em={ruler(room)} returnFocus={back.current} onClose={close} />
      : call && people && <PeopleSheet call={people} channel={call} count={inChannel(people)} returnFocus={back.current} onClose={close} />)}
  </div>;
}

const userName = (discord: DiscordState) => discord.user?.global_name || discord.user?.username || "Discord";
const inChannel = ({ members }: CallPeople) => t("{length} im Sprachkanal", { length: members.length });

/** Outside a call on a device that may only look: the PC's microphone and sound. */
function OnlyLook({ discord, room }: { discord: DiscordState; room: CardRoom }) {
  const { audio } = discord, mic = audio?.mute ? t("Mikro: stumm") : t("Mikro: an"), sound = audio?.deaf ? t("Ton: aus") : t("Ton: an");
  // In one line, or it says less: never "Ton: an" alone below the rest.
  const line = (...parts: string[]) => parts.join(" · ").replace(/ /g, "\u00a0");
  return <SoloInfo icon={DiscordLogo} names={[t("Kein Gespräch")]} room={room}
    states={audio ? [line(mic, sound), line(mic)] : [userName(discord)]}
    notes={[t("Tritt am PC in Discord einem Sprachkanal bei – dann siehst du hier, wer im Gespräch ist.")]} />;
}

/* ---------------- the frame: head line, room below, three buttons ---------------- */

/** The longest word below a button's symbol (em), of both sets: no button changes when a call begins or ends. */
const longestKey = (em: (text: string) => number) => Math.max(...[t("Mikro"), t("Ton"), t("Verlassen"), t("Beitreten")].map((word) => em(word)));
/** The three buttons: the microphone, the sound and `last`, on the same places in and outside a call. */
interface LastKey { kind: "leave" | "join"; icon: ComponentType; word: string; label: string; tap: (event: MouseEvent<HTMLButtonElement>) => void }
function Keys({ discord, sound, last, box, lap, room }: { discord: DiscordState; sound: SoundSwitch; last: LastKey; box: NonNullable<DiscordPlan["button"]>; lap: number; room: CardRoom }) {
  const mic = useDiscordSelfMute(!!discord.audio?.mute);
  const keys: (Omit<LastKey, "kind"> & { kind: string; pressed?: boolean; off?: boolean })[] = [
    { kind: "mic", icon: mic.muted ? MicOff : Mic, word: t("Mikro"), label: t("Mikro stumm"), pressed: mic.muted, off: !discord.audio, tap: () => void mic.toggle() },
    { kind: "sound", icon: sound.deaf ? HeadphoneOff : Headphones, word: t("Ton"), label: tIn("discord", "Ton aus"), pressed: sound.deaf, off: !discord.audio, tap: () => void sound.toggle() },
    last];
  const font = keyWord(box, room.scale, longestKey(ruler(room)));
  // (The place is the key: focus stays on the third button when a call ends.)
  return <div className="discord-keys" role="group" aria-label={t("Discord am PC bedienen")}
    style={{ "--key-icon": px(Math.min((box.height - lap) * (font ? .42 : .5), box.width * .5, 34)), fontSize: px(font ?? 12) } as CSSProperties}>
    {keys.map(({ kind, icon: Icon, word, label, pressed, off, tap }, place) => <button key={place} type="button" className="discord-key" data-kind={kind} aria-haspopup={kind === "join" ? "dialog" : undefined}
      aria-pressed={pressed} aria-label={label} title={label} disabled={off} onClick={tap}><Icon aria-hidden="true" />{font && <span>{word}</span>}</button>)}
  </div>;
}

/** The parts on the places the plan gives them. */
function Frame({ plan, head, main, keys }: { plan: DiscordPlan; head: ReactNode; main: ReactNode; keys: ReactNode }) {
  const size = (name: string, box: { width: number; height: number } | null) => box ? { [`--${name}-w`]: px(box.width), [`--${name}-h`]: px(box.height) } : {};
  return <div className="discord-card" data-form={plan.form} data-main={!!plan.main || undefined} data-low={(plan.form === "stack" && !plan.main && plan.head.lines < 2) || undefined}
    style={{ "--pad": `${px(plan.pad)} ${px(plan.side)}`, "--gap": px(plan.gap), "--space": px(plan.space), "--lap": px(plan.lap), ...size("head", plan.head), ...size("main", plan.main), ...size("key", plan.button) } as CSSProperties}>
    {head}
    {plan.main && <div className="discord-main">{main}</div>}
    {keys}
  </div>;
}

/** The head line: a picture where there is room for it, the name, and below or beside it a note or how many are there.
 * With a `door` its button covers the card, below everything else that can be tapped, and „›“ stands behind the name. `hint`: a
 * one-time hint in the note's place, its wordings the longest first; where none fits whole the note stays. */
function Head({ box, room, names, notes, count, whole, alone, picture, talking = false, hint, door }: {
  box: DiscordPlan["head"]; room: CardRoom; names: string[]; notes: string[]; count?: number; whole?: string; alone: boolean; picture: ReactNode;
  talking?: boolean; hint?: { tips: string[]; text: string; dismiss: () => void } | false; door: Door | null }) {
  const em = ruler(room), write = (below: string[]) => headText(box, { names, notes: below, alone, count: count === undefined ? 0 : em(String(count), true) + 1.5, cue: door ? CUE : 0 }, em);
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
    </div>
  </>;
}

/* ---------------- in a call ---------------- */

/** The smallest place for a person who only shows; a finger's where a tap mutes. */
const LOOK = 38;

function Call({ discord, voice, people, sound, direct, allowed, room, door }: { discord: DiscordState; voice: NonNullable<DiscordState["voice"]>; people: CallPeople; sound: SoundSwitch;
  direct: boolean; allowed: boolean; room: CardRoom; door: Door }) {
  const more = useRef<HTMLButtonElement>(null), leave = useLeave(voice), { members, speaking, self } = people;
  const em = ruler(room), least = direct ? FINGER : LOOK, name = callName(voice), plan = discordPlan(room, allowed, em(name), longestKey(em));
  const talking = members.filter((m) => speaking.includes(m.user.id)).map(memberName), alone = !plan.main, count = inChannel(people);
  // The hint stands below the channel's name in the place of how many are there, never over the people.
  const due = useOnceHint(DISCORD_PERSON_HINT, direct && allowed && members.some((m) => m.user.id !== self) && !!plan.main);
  return <Frame plan={plan}
    head={<Head box={plan.head} room={room} names={[name]} count={members.length} whole={count} alone={alone} talking={alone && talking.length > 0}
      notes={alone && talking.length ? [t("Spricht: {names}", { names: talking.join(", ") }), t("Spricht: {names}", { names: talking[0] })] : [count, t("{n} im Gespräch", { n: members.length })]}
      picture={<DiscordLogo />} door={allowed || alone ? door : null}
      hint={due.visible && { tips: [t("Person antippen: für dich stumm"), t("Tippen: für dich stumm")], text: t("Tippe auf eine andere Person, um sie für dich stummzuschalten."), dismiss: due.dismiss }} />}
    main={plan.main && members.length > 0 && <People call={people} tap={direct} more={more} onMore={() => door.open(more.current)}
      plan={peoplePlan(plan.main, room.scale, members.map(memberName), least, (text) => textEm(text, 560, room.font))} />}
    keys={plan.button && <Keys discord={discord} sound={sound} box={plan.button} lap={plan.lap} room={room}
      last={{ kind: "leave", icon: PhoneOff, word: t("Verlassen"), label: t("Gespräch verlassen"), tap: () => void leave() }} />} />;
}

/* ---------------- outside a call: the PC's favourites ---------------- */

/** The PC's answer; `session`: the one with the PC its handles are from (remoteLink.ts sessionAt), the next one refuses them. */
interface Favorites { session: Session; channels: DiscordFavorite[] | "failed" }
/** The last list, so a card that comes back does not start empty. */
let known: Favorites | null = null;
/** Tests only: no favourites of one test reach the next. */
export function forgetFavoritesForTests() { known = null; }
/** The voice channels the PC keeps as favourites, null while they are read: in every new session with the PC (back from the
 * lock screen, another network) and with every `read` (it may have others by now). "failed": the PC did not answer – said
 * as such, never as "no favourites"; `again` tries once more. `stale`: the link is coming back, or these are still the
 * handles of the session before. `keep`: the new list after a star in the menu. `wanted`: something shows them. The preview
 * has the PC's own profile. */
function useFavorites(wanted: boolean): FavoriteList & { read: () => void } {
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

function NoCall({ discord, sound, favorites, room, door }: { discord: DiscordState; sound: SoundSwitch; favorites: FavoriteList; room: CardRoom; door: Door }) {
  const join = useJoin(), back = useWayBack(), { toast } = useDeckActions();
  const em = ruler(room), plan = discordPlan(room, true, 0, longestKey(em));
  // While the link comes back a tap says so instead of sending a handle the PC would refuse.
  const enter = (id: string) => { if (favorites.stale) toast(t("Verbinde …")); else void join(id); };
  const tiles = joinTiles(favorites.channels, back, { enter, again: favorites.again });
  const all: EvenTile = { names: [t("Alle Server")], detail: t("Kanal wählen"), node: <DeckTile key="all" className="discord-all" icon={LayoutGrid} title={t("Alle Server")} state={t("Kanal wählen")}
    label={`${t("Alle Server")} – ${t("Kanal wählen")}`} onClick={() => door.open(door.ref.current?.parentElement?.querySelector<HTMLElement>(".discord-all") ?? null)} /> };
  return <Frame plan={plan}
    head={<Head box={plan.head} room={room} names={[t("Kein Gespräch aktiv"), t("Kein Gespräch")]} notes={[userName(discord)]} alone
      picture={discord.user?.avatarData ? <AnimatedPicture src={discord.user.avatarData} /> : <DiscordLogo />} door={door} />}
    main={(tiles.length > 0 || favorites.channels) && <EvenTiles title={t("Favoriten")} icon={<Star />} tiles={tiles} last={all} onMore={door.open} />}
    keys={plan.button && <Keys discord={discord} sound={sound} box={plan.button} lap={plan.lap} room={room}
      last={{ kind: "join", icon: Phone, word: t("Beitreten"), label: t("Einem Sprachkanal beitreten"), tap: (event) => door.open(event.currentTarget) }} />} />;
}
