// Discord on a phone or tablet, one card for every size: the call's channel, the people in it, and three buttons of one
// size that never move – the PC's microphone, its sound, and leaving the call or, outside one, joining a favourite the PC
// saved. Where everything goes and how large it is comes from the measured card (discordPlan.ts); what has no room steps
// back whole: first the people's names, then people ("+N" opens the sheet with everyone, DiscordCallDirect.tsx), then the
// channel. The people are buttons too, in every size. The host allows exactly these actions (a fixed list,
// RemoteCommands.Launch.cs) and only with the right "Discord bedienen"; without it, or without Discord on the PC, the card
// says how things are and has no buttons. The preview on the PC shows everything but never sends. Loaded only on a
// device (RemoteWidgets.tsx); the PC keeps widgets/Discord.tsx.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type Ref } from "react";
import { HeadphoneOff, Headphones, Mic, MicOff, Phone, PhoneOff, RotateCcw, Star, Users } from "lucide-react";
import { AnimatedPicture } from "../AnimatedPicture";
import type { DiscordFavorite } from "../commands";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { useDemand } from "../featureHooks";
import { t, tIn } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordState } from "../types";
import { DeckTile } from "../widgets/Controls";
import { linesOf, textEm, useCardRoom, type CardRoom } from "../widgets/direct/cardRoom";
import { useControlStyle } from "../widgets/direct/controlStyle";
import { longestWord } from "../widgets/direct/evenGrid";
import { EvenTiles, SHEET_WORD, type EvenTile } from "../widgets/direct/EvenTiles";
import { HintChip, useOnceHint } from "../widgets/direct/OnceHint";
import { callName, DISCORD_PERSON_HINT, memberName, People, PeopleSheet, sortPeople, useJoin, useLeave, useSoundSwitch, useWayBack, type CallPeople } from "../widgets/DiscordCallDirect";
import { mayControlDiscord, useDiscordSelfMute } from "../widgets/discordSelfMute";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { SoloInfo } from "../widgets/SoloTile";
import { discordPlan, FINGER, headText, keyWord, peoplePlan, type DiscordPlan } from "./discordPlan";
import { useLinkState } from "./useLink";
import "../locales/en-direct-l9d";
import "./discordCard.css";

/** One card for every size, so a larger one lets nobody be tapped less: its people just show only where the device's setting
 * asks for the controls of the PC („Knöpfe wie am PC“, widgets/direct/controlStyle.ts). */
const normalSize = { width: 0, height: 0, asked: true } as const;
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** How wide the card's texts are: names in their weight, or (`light`) the lines below them. */
const ruler = ({ font }: CardRoom) => (text: string, light = false) => textEm(text, light ? 500 : 620, font);

export function DiscordCard() {
  useDemand("discord");
  const root = useRef<HTMLDivElement>(null), room = useCardRoom(root);
  const direct = useControlStyle("discord", root, normalSize) === "direct";
  const allowed = mayControlDiscord(useLinkState());
  const { discord, discordSpeaking } = useSnapshotOf("discord", "discordSpeaking");
  const call = discord?.ready && discord.voice?.id ? discord.voice : null;
  return <div ref={root} className={`remote-discord${call ? " remote-call" : ""}`} data-direct={direct || undefined}>
    {!discord?.ready ? <SoloInfo off icon={DiscordLogo} names={["Discord"]} states={[t("Nicht verbunden")]} room={room}
        notes={[...(discord?.message ? [t(discord.message)] : []), t("Die Verbindung richtest du am PC ein.")]} />
      : call ? <Call discord={discord} voice={call} speaking={discordSpeaking ?? []} direct={direct} allowed={allowed} room={room} />
      : allowed ? <NoCall discord={discord} room={room} /> : <OnlyLook discord={discord} room={room} />}
  </div>;
}

const userName = (discord: DiscordState) => discord.user?.global_name || discord.user?.username || "Discord";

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
interface LastKey { kind: "leave" | "join" | "none"; icon: ComponentType; word: string; label: string; tap: () => void; ref?: Ref<HTMLButtonElement> }
function Keys({ discord, sound, last, box, room }: { discord: DiscordState; sound: ReturnType<typeof useSoundSwitch>; last: LastKey; box: NonNullable<DiscordPlan["button"]>; room: CardRoom }) {
  const mic = useDiscordSelfMute(!!discord.audio?.mute);
  const keys: (Omit<LastKey, "kind"> & { kind: string; pressed?: boolean; off?: boolean })[] = [
    { kind: "mic", icon: mic.muted ? MicOff : Mic, word: t("Mikro"), label: t("Mikro stumm"), pressed: mic.muted, off: !discord.audio, tap: () => void mic.toggle() },
    { kind: "sound", icon: sound.deaf ? HeadphoneOff : Headphones, word: t("Ton"), label: tIn("discord", "Ton aus"), pressed: sound.deaf, off: !discord.audio, tap: () => void sound.toggle() },
    last];
  const font = keyWord(box, room.scale, longestKey(ruler(room)));
  // (The place is the key: focus stays on the third button when a call ends.)
  return <div className="discord-keys" role="group" aria-label={t("Discord am PC bedienen")}
    style={{ "--key-icon": px(Math.min(box.height * (font ? .42 : .5), box.width * .5, 34)), fontSize: px(font ?? 12) } as CSSProperties}>
    {keys.map(({ kind, icon: Icon, word, label, pressed, off, tap, ref }, place) => <button key={place} ref={ref} type="button" className="discord-key" data-kind={kind}
      aria-pressed={pressed} aria-label={label} title={label} disabled={off} onClick={tap}><Icon aria-hidden="true" />{font && <span>{word}</span>}</button>)}
  </div>;
}

/** The parts on the places the plan gives them. */
function Frame({ plan, head, main, keys }: { plan: DiscordPlan; head: ReactNode; main: ReactNode; keys: ReactNode }) {
  const size = (name: string, box: { width: number; height: number } | null) => box ? { [`--${name}-w`]: px(box.width), [`--${name}-h`]: px(box.height) } : {};
  return <div className="discord-card" data-form={plan.form} data-main={!!plan.main || undefined}
    style={{ "--pad": `${px(plan.pad)} ${px(plan.side)}`, "--gap": px(plan.gap), "--space": px(plan.space), ...size("head", plan.head), ...size("main", plan.main), ...size("key", plan.button) } as CSSProperties}>
    {plan.head && head}
    {plan.main && <div className="discord-main">{main}</div>}
    {keys}
  </div>;
}

/** The head line: a picture where there is room for it, the name, and below or beside it a note or how many are there.
 * With `open` it is a button (on a card without room for the people it opens the sheet with them). `hint`: a one-time hint
 * in the note's place, its wordings the longest first; where none fits whole the note stays. */
function Head({ box, room, names, notes, count, whole, alone, picture, talking = false, hint, open, opener }: {
  box: NonNullable<DiscordPlan["head"]>; room: CardRoom; names: string[]; notes: string[]; count?: number; whole?: string; alone: boolean; picture: ReactNode;
  talking?: boolean; hint?: { tips: string[]; text: string; dismiss: () => void } | false; open?: () => void; opener?: Ref<HTMLButtonElement> }) {
  const em = ruler(room), write = (below: string[]) => headText(box, { names, notes: below, alone, count: count === undefined ? 0 : em(String(count), true) + 1.5 }, em);
  const hinted = hint ? write(hint.tips) : null, text = hinted?.note ? hinted : write(notes);
  const style = { "--head-font": px(text.font), "--head-small": px(text.small), "--logo": px(text.logo) } as CSSProperties;
  // (Where the line says who speaks, a screen reader hears how many are there as well.)
  const told = talking && text.note ? `${text.note}, ${whole}` : text.note ?? whole;
  const says = <>
    {text.logo > 0 && <span className="discord-logo" aria-hidden="true">{picture}</span>}
    <strong className="remote-call-name" data-rows={text.rows} title={names[0]}>{text.name}</strong>
    {hint && hinted?.note ? <HintChip short={hinted.note} text={hint.text} onDismiss={hint.dismiss} /> : (text.note || text.count) && <small className="remote-call-count" data-talking={talking || undefined} {...(whole ? { role: "img", "aria-label": told, title: told } : {})}>
      {text.note ?? <><Users aria-hidden="true" />{count}</>}</small>}
  </>;
  if (!open || box.height < FINGER) return <div className="remote-call-head" data-lines={box.lines} style={style}>{says}</div>;
  const label = `${names[0]}, ${told} · ${t("Alle zeigen")}`;
  return <button ref={opener} type="button" className="remote-call-head" data-lines={box.lines} style={style} aria-haspopup="dialog" aria-label={label} title={label} onClick={open}>{says}</button>;
}

/* ---------------- in a call ---------------- */

/** The smallest place for a person who only shows; a finger's where a tap mutes. */
const LOOK = 38;

function Call({ discord, voice, speaking, direct, allowed, room }: { discord: DiscordState; voice: NonNullable<DiscordState["voice"]>; speaking: readonly string[];
  direct: boolean; allowed: boolean; room: CardRoom }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const sound = useSoundSwitch(!!discord.audio?.deaf), leave = useLeave(voice);
  const self = discord.user?.id, members = sortPeople(voice.voice_states ?? [], self);
  const call: CallPeople = { members, speaking, self, audio: discord.audio && { ...discord.audio, deaf: sound.deaf } };
  const em = ruler(room), least = direct ? FINGER : LOOK, name = callName(voice), plan = discordPlan(room, allowed, em(name), longestKey(em));
  const talking = members.filter((m) => speaking.includes(m.user.id)).map(memberName), alone = !plan.main;
  const count = t("{length} im Sprachkanal", { length: members.length });
  // The hint stands below the channel's name in the place of how many are there, never over the people.
  const due = useOnceHint(DISCORD_PERSON_HINT, direct && allowed && members.some((m) => m.user.id !== self) && !!plan.main);
  return <>
    <Frame plan={plan}
      head={plan.head && <Head box={plan.head} room={room} names={[name]} count={members.length} whole={count} alone={alone} talking={alone && talking.length > 0}
        notes={alone && talking.length ? [t("Spricht: {names}", { names: talking.join(", ") }), t("Spricht: {names}", { names: talking[0] })] : [count, t("{n} im Gespräch", { n: members.length })]}
        picture={<DiscordLogo />} open={alone ? () => setOpen(true) : undefined} opener={opener}
        hint={due.visible && { tips: [t("Person antippen: für dich stumm"), t("Tippen: für dich stumm")], text: t("Tippe auf eine andere Person, um sie für dich stummzuschalten."), dismiss: due.dismiss }} />}
      main={plan.main && members.length > 0 && <People call={call} tap={direct} more={opener} onMore={() => setOpen(true)}
        plan={peoplePlan(plan.main, room.scale, members.map(memberName), least, (name) => textEm(name, 560, room.font))} />}
      keys={plan.button && <Keys discord={discord} sound={sound} box={plan.button} room={room}
        last={{ kind: "leave", icon: PhoneOff, word: t("Verlassen"), label: t("Gespräch verlassen"), tap: () => void leave() }} />} />
    {open && <PeopleSheet call={call} channel={voice} count={count} returnFocus={opener} onClose={() => setOpen(false)} />}
  </>;
}

/* ---------------- outside a call: the PC's favourites ---------------- */

/** The PC's answer; `session`: the one with the PC its handles are from (remoteLink.ts sessionAt), the next one refuses them. */
interface Favorites { session: number | null | undefined; channels: DiscordFavorite[] | "failed" }
/** The last list, so a card that comes back does not start empty. */
let known: Favorites | null = null;
/** Tests only: no favourites of one test reach the next. */
export function forgetFavoritesForTests() { known = null; }
/** The voice channels the PC saved as favourites, null while they are read: in every new session with the PC (back from the
 * lock screen, another network) and with every `read` (it may have saved others). "failed": the PC did not answer – said
 * as such, never as "no favourites"; `again` tries once more. `stale`: the link is coming back, or these are still the
 * handles of the session before. The preview has the PC's own profile. */
function useFavorites() {
  const { run } = useDeckActions(), saved = useProfile().settings.discordFavorites, link = useLinkState(), session = link?.sessionAt;
  const [answer, setAnswer] = useState(known), [attempt, setAttempt] = useState(0), preview = hostRole() === "preview";
  useEffect(() => {
    if (hostRole() !== "remote") return;
    let live = true;
    void run("discord.action", { action: "favorites" }, { quiet: true }).then((reply) => {
      if (!live) return;
      if (Array.isArray(reply?.channels)) known = { session, channels: reply.channels };
      // (This session's list stays good when reading it once more fails.)
      setAnswer(known && known.session === session ? known : { session, channels: "failed" });
    });
    return () => { live = false; };
  }, [run, attempt, session]);
  const read = () => setAttempt((n) => n + 1);
  return { favorites: preview ? saved ?? [] : answer?.channels ?? null, stale: !preview && (link?.state !== "open" || (!!answer && answer.session !== session)),
    read, again: () => { setAnswer(null); read(); } };
}

function NoCall({ discord, room }: { discord: DiscordState; room: CardRoom }) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const sound = useSoundSwitch(!!discord.audio?.deaf), join = useJoin(), back = useWayBack();
  const { favorites, stale, read, again } = useFavorites(), { toast } = useDeckActions();
  const em = ruler(room), plan = discordPlan(room, true, 0, longestKey(em));
  /** `close`: the tile is in the sheet, which a tap closes. */
  const tiles = (close?: () => void): EvenTile[] => {
    // While the link comes back a tap says so instead of sending a handle the PC would refuse.
    const enter = (id: string) => () => { if (stale) { toast(t("Verbinde …")); return; } join(id); close?.(); };
    return [
      // The call just left comes first while the PC still lets this device join it again (the notice is shorter).
      ...(back ? [{ names: [back.name], detail: t("Wieder beitreten"), node: <DeckTile key="back" icon={RotateCcw} title={back.name} state={t("Wieder beitreten")}
        label={t("{name} wieder beitreten", { name: back.name })} onClick={enter(back.id)} /> }] : []),
      ...(favorites === "failed" ? [{ names: [t("Favoriten nicht geladen")], detail: t("Erneut versuchen"), node: <DeckTile key="again" icon={RotateCcw} title={t("Favoriten nicht geladen")}
        state={t("Erneut versuchen")} label={t("Favoriten nicht geladen – erneut versuchen")} onClick={again} /> }] : favorites ?? []).map((item) => "node" in item ? item
        : { names: [item.name], detail: item.guildName, node: <DeckTile key={item.id} icon={Star} title={item.name} state={item.guildName}
          label={t("{name} auf {guildName} beitreten", { name: item.name, guildName: item.guildName })} onClick={enter(item.id)} /> }),
    ];
  };
  const how = t("Favoriten zum Beitreten merkst du am PC im Discord-Widget (lange auf einen Sprachkanal drücken)."), title = t("Discord-Favoriten");
  const all = (close: () => void) => {
    const shown = tiles(close), names = shown.flatMap((tile) => tile.names);
    return shown.length ? <div className="even-tiles even-sheet" data-look="stack" data-lines={2} data-state
        style={{ "--tile-word": longestWord(names, em, SHEET_WORD).toFixed(2), "--tile-wide": longestWord(names, em).toFixed(2) } as CSSProperties}>{shown.map(({ node }) => node)}</div>
      : <p className="muted">{favorites ? how : t("Wird geladen …")}</p>;
  };
  const shown = tiles(), font = Math.max(12, Math.min(14 * room.scale, 17));
  // (The short wording steps back to 12 px before nothing is said.)
  const short = t("Favoriten merkst du am PC."), none = ([[how, font], [short, font], [short, Math.max(12, font * .85)], [short, 12]] as const)
    .find(([text, size]) => plan.main && linesOf(text, (plan.main.width - 16) / size, (words) => em(words, true)) * size * 1.35 <= plan.main.height);
  return <>
    <Frame plan={plan}
      head={plan.head && <Head box={plan.head} room={room} names={[t("Kein Gespräch aktiv"), t("Kein Gespräch")]} notes={[userName(discord)]} alone
        picture={discord.user?.avatarData ? <AnimatedPicture src={discord.user.avatarData} /> : <DiscordLogo />} />}
      main={shown.length ? <EvenTiles title={title} icon={<Star />} tiles={shown} sheet={all} />
        : favorites && none && <p className="discord-none" title={how} style={{ fontSize: px(none[1]) }}>{none[0]}</p>}
      keys={plan.button && <Keys discord={discord} sound={sound} box={plan.button} room={room}
        last={{ kind: shown.length || !favorites ? "join" : "none", icon: Phone, word: t("Beitreten"), label: t("Einem Favoriten beitreten"), tap: () => { read(); setOpen(true); }, ref: opener }} />} />
    {open && <WidgetSheet title={title} icon={<DiscordLogo size={18} />} returnFocus={opener} onClose={() => setOpen(false)}>{all(() => setOpen(false))}</WidgetSheet>}
  </>;
}
