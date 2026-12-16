// Discord's direct controls on a phone or tablet (lane L9d, "Das Ding selbst ist der Knopf", the user's concept): when the
// device's Discord card uses the direct controls (widgets/direct/controlStyle.ts), the people of the call are the
// buttons. The own avatar mutes the PC's microphone (DiscordDirect.tsx, the reference); a tap on another person mutes that
// person for you – Discord's local mute on the PC (host "userMute", RPC SET_USER_VOICE_SETTINGS; nobody else hears a
// difference) – and a second tap makes them heard again. Who does not fit is "+N": a tap opens the sheet with everyone,
// the only place that scrolls, with the same taps. The head line carries the sound switch (🎧) and the small red leave
// button top right; leaving shows its way back in the toast („Wieder beitreten“, the host lets this session join the call
// it left within a minute). Outside a call the PC's favourites are chips (a tap joins, "+N" shows all) beside the round
// microphone and sound switches. Everything needs the right "Discord bedienen" (and "Bedienen"): without it a tap on a
// person names the way to it (RefusalTextContext), the head's switches and the chips are not there. The preview shows
// everything but never sends. Loaded only where it is used (remote/RemoteWidgets.tsx, lazily): never on the PC's panel.
import { useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { HeadphoneOff, Headphones, Mic, MicOff, PhoneOff, RotateCcw, Star, VolumeX } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import { fitDeviceVoice } from "../remote/RemoteWidgets";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import type { DiscordFavorite } from "../commands";
import type { DiscordState, DiscordVoiceMember } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint, HintChip, hintSeen, useOnceHint } from "./direct/OnceHint";
import { PlusChip, useFitCount } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { DISCORD_SELF_HINT, DiscordSelfHint, mayControlDiscord, SelfMuteButton, useDiscordSelfMute } from "./DiscordDirect";
import { shownSelfMute, useSelfMuteFlip } from "./discordSelfMute";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "../locales/en-direct-l9d";
import "./discordCallDirect.css";

/** The one-time hint for the other people (after the own one). */
export const DISCORD_PERSON_HINT = "discord-person";
/** The smallest avatar of the direct controls: a finger's target (44 px) without overlapping its neighbours. */
const DIRECT_AVATAR = 44;
/** A favourite chip's width (its name ends with "…"; the whole name is the button's name). */
const CHIP = { width: 124, height: 44 } as const;

const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
/** Stable order (you first, then by name): nobody jumps while people talk. */
const sortPeople = (members: DiscordVoiceMember[], self?: string) =>
  [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
/** A person's state as Discord pushes it: deafened, muted (by themselves or the server), muted locally for you. */
const stateOf = (m: DiscordVoiceMember) => {
  const deaf = !!(m.voice_state?.deaf || m.voice_state?.self_deaf);
  return { deaf, muted: deaf || !!(m.voice_state?.mute || m.voice_state?.self_mute || m.voice_state?.suppress), local: !!m.mute };
};

/* ---------------- a person muted for you: flipped at once, the pushed state confirms ---------------- */

interface Flip { value: boolean; basis: boolean }
let flips: ReadonlyMap<string, Flip> = new Map();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const readFlips = () => flips;
function setFlip(id: string, next: Flip | null) {
  const copy = new Map(flips);
  if (next) copy.set(id, next); else if (!copy.delete(id)) return;
  flips = copy;
  for (const listener of listeners) listener();
}
/* ---------------- the way back after leaving ("Wieder beitreten") ---------------- */

/** How long the device offers the way back after the PC answered "left" (ms): a little under the minute the PC allows
 * (RemoteCommands.Launch.cs RejoinValid, counted from the PC's own leave), so it never offers what the PC refuses. */
export const REJOIN_OFFER_MS = 55_000;
interface WayBack { id: string; name: string; until: number }
let wayBack: WayBack | null = null;
const wayBackListeners = new Set<() => void>();
const subscribeWayBack = (listener: () => void) => { wayBackListeners.add(listener); return () => { wayBackListeners.delete(listener); }; };
const readWayBack = () => wayBack;
function setWayBack(next: WayBack | null) { wayBack = next; for (const listener of wayBackListeners) listener(); }
/** Tests only: no way back of one test reaches the next. */
export function forgetWayBackForTests() { setWayBack(null); }
/** The call just left while the device may still join it again (null otherwise); re-renders when the offer ends. */
function useWayBack(): WayBack | null {
  const current = useSyncExternalStore(subscribeWayBack, readWayBack, readWayBack);
  const [, setTick] = useState(0);
  const left = current ? current.until - Date.now() : 0;
  useEffect(() => {
    if (!current || left <= 0) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), left + 50);
    return () => window.clearTimeout(timer);
  }, [current, left]);
  return current && left > 0 ? current : null;
}
/** Joins the call just left again (the toast's action and the idle card's chip); the offer is used up. */
function rejoin(run: ReturnType<typeof useDeckActions>["run"], channel: { id: string }) {
  if (hostRole() !== "remote") return;
  if (wayBack?.id === channel.id) setWayBack(null);
  void run("discord.action", { action: "join", id: channel.id });
}

/** Tests only: no flip of one test reaches the next. */
export function forgetPersonFlipsForTests() { flips = new Map(); for (const listener of listeners) listener(); }

/** Whether the person shows as muted for you and the switch: the card's avatar and the sheet's row read one flip, so
 * both follow the tap at once. A flip is spent as soon as the pushed state moves on. */
function usePersonMute(m: DiscordVoiceMember) {
  const allowed = mayControlDiscord(useLinkState());
  const { run, toast } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const flip = useSyncExternalStore(subscribe, readFlips, readFlips).get(m.user.id) ?? null;
  const pushed = !!m.mute;
  useEffect(() => { if (flip && flip.basis !== pushed) setFlip(m.user.id, null); }, [flip, pushed, m.user.id]);
  const muted = flip && flip.basis === pushed ? flip.value : pushed;
  const toggle = async () => {
    if (!allowed) { toast(refusal?.("discord.action") ?? t("Für dieses Gerät nicht freigegeben.")); return; }
    dismissHint(DISCORD_PERSON_HINT);
    if (hostRole() !== "remote") return;
    setFlip(m.user.id, { value: !muted, basis: pushed });
    if ((await run("discord.action", { action: "userMute", id: m.user.id, mute: !muted })) === undefined) setFlip(m.user.id, null);
  };
  return { muted, toggle };
}

/** The person's accessible name with its state (the card's list item, the sheet's row). */
const personLabel = (name: string, talking: boolean, local: boolean, deaf: boolean, muted: boolean, self = false) =>
  `${name}${self ? t(" (du)") : ""}${talking ? t(", spricht") : ""}${local ? t(", für dich stumm") : deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`;

/** The avatar with its one badge: muted for you, deafened or muted. */
function Avatar({ m, local, deaf, muted, children }: { m: DiscordVoiceMember; local: boolean; deaf: boolean; muted: boolean; children?: ReactNode }) {
  const name = memberName(m);
  return <span className="voice-avatar">
    {m.user.avatarData ? <img src={m.user.avatarData} alt="" draggable={false} /> : <span>{initials(name)}</span>}
    {(local || muted) && <span className="voice-badge" aria-hidden="true">{local ? <VolumeX size={12} /> : deaf ? <HeadphoneOff size={12} /> : <MicOff size={12} />}</span>}
    {children}
  </span>;
}

/** Another person on the card: the avatar is the switch "muted for you". */
function OtherPerson({ m, talking }: { m: DiscordVoiceMember; talking: boolean }) {
  const name = memberName(m), s = stateOf(m);
  const p = usePersonMute(m);
  const label = t("{name} für dich stummschalten", { name });
  const g = useDirectGesture({ onTap: () => void p.toggle(), label });
  return <li className={`voice-member${talking ? " speaking" : ""}${p.muted || s.muted ? " muted" : ""}`} aria-label={personLabel(name, talking, p.muted, s.deaf, s.muted)}>
    <Avatar m={m} local={p.muted} deaf={s.deaf} muted={s.muted}>
      <button className="direct-self direct-person" aria-pressed={p.muted} data-muted={p.muted || undefined} title={label} {...g.surface} {...g.button} />
    </Avatar>
    <span className="voice-name" aria-hidden="true">{name}</span>
  </li>;
}

/** You on the card: the avatar is the PC's microphone (DiscordDirect.tsx). */
function OwnPerson({ m, talking }: { m: DiscordVoiceMember; talking: boolean }) {
  const name = memberName(m), s = stateOf(m);
  const flip = useSelfMuteFlip();
  const muted = s.deaf || shownSelfMute(flip, s.muted);
  return <li className={`voice-member${talking ? " speaking" : ""}${muted ? " muted" : ""}`} aria-label={personLabel(name, talking, false, s.deaf, muted, true)}>
    <Avatar m={m} local={false} deaf={s.deaf} muted={muted}><SelfMuteButton name={name} muted={s.muted} /></Avatar>
    <span className="voice-name" aria-hidden="true">{name}</span>
  </li>;
}

/** A row of the sheet: the whole row is the switch (44 px and more), with the avatar and the name. */
function OtherRow({ m, talking }: { m: DiscordVoiceMember; talking: boolean }) {
  const name = memberName(m), s = stateOf(m);
  const p = usePersonMute(m);
  const label = t("{name} für dich stummschalten", { name });
  const g = useDirectGesture({ onTap: () => void p.toggle(), label });
  return <li className="direct-person-row" data-muted={p.muted || undefined}>
    <button aria-pressed={p.muted} title={personLabel(name, talking, p.muted, s.deaf, s.muted)} {...g.surface} {...g.button}>
      <Avatar m={m} local={p.muted} deaf={s.deaf} muted={s.muted} /><span className="direct-person-name">{name}</span>
    </button>
  </li>;
}
function OwnRow({ m, talking }: { m: DiscordVoiceMember; talking: boolean }) {
  const name = memberName(m), s = stateOf(m);
  const self = useDiscordSelfMute(s.muted);
  const label = t("Mikro stumm – {name} (du)", { name });
  const g = useDirectGesture({ onTap: () => void self.toggle(), label });
  const muted = s.deaf || self.muted;
  return <li className="direct-person-row" data-muted={muted || undefined}>
    <button aria-pressed={self.muted} title={personLabel(name, talking, false, s.deaf, muted, true)} {...g.surface} {...g.button}>
      <Avatar m={m} local={false} deaf={s.deaf} muted={muted} /><span className="direct-person-name">{name}{t(" (du)")}</span>
    </button>
  </li>;
}

/** The small red leave button (top right of the card's head and of the sheet's head); leaving shows the way back. */
function LeaveButton({ channel }: { channel: { id: string; name: string } }) {
  const { run, toast } = useDeckActions();
  const leave = async () => {
    if (hostRole() !== "remote") return;
    if ((await run("discord.action", { action: "leave" })) === undefined) return;
    // The way back: in the notice now, and as a chip on the idle card for the rest of the PC's minute.
    setWayBack({ id: channel.id, name: channel.name, until: Date.now() + REJOIN_OFFER_MS });
    toast(t("Gespräch „{name}“ verlassen.", { name: channel.name }), { label: t("Wieder beitreten"), run: () => rejoin(run, channel) });
  };
  return <button type="button" className="direct-leave" aria-label={t("Gespräch verlassen")} title={t("Gespräch verlassen")} onClick={() => void leave()}>
    <span className="direct-leave-dot" aria-hidden="true"><PhoneOff size={16} /></span>
  </button>;
}

/** The sound switch (🎧): the PC's Discord sound off and on, flipped at once. */
function useSoundSwitch(pushed: boolean) {
  const { run } = useDeckActions();
  const [flip, setFlipState] = useState<Flip | null>(null);
  useEffect(() => { if (flip && flip.basis !== pushed) setFlipState(null); }, [flip, pushed]);
  const deaf = flip && flip.basis === pushed ? flip.value : pushed;
  const toggle = async () => {
    if (hostRole() !== "remote") return;
    setFlipState({ value: !deaf, basis: pushed });
    if ((await run("discord.action", { action: "deafen" })) === undefined) setFlipState(null);
  };
  return { deaf, toggle };
}
function SoundSwitch({ pushed }: { pushed: boolean }) {
  const sound = useSoundSwitch(pushed);
  return <button type="button" className="direct-sound" aria-pressed={sound.deaf} aria-label={t("Ton aus")} title={t("Ton aus")} onClick={() => void sound.toggle()}>
    {sound.deaf ? <HeadphoneOff size={20} aria-hidden="true" /> : <Headphones size={20} aria-hidden="true" />}
  </button>;
}

/** The right end of the card's head in a call: 🎧 and the small red leave button (only with the right). */
export function DirectCallActions({ discord }: { discord: DiscordState }) {
  const allowed = mayControlDiscord(useLinkState());
  if (!allowed || !discord.voice) return null;
  return <span className="direct-call-actions">
    <SoundSwitch pushed={!!discord.audio?.deaf} />
    <LeaveButton channel={{ id: discord.voice.id, name: discord.voice.name }} />
  </span>;
}

/** The head line's count slot: the own hint first, then the hint for the other people, then the count (`children`). */
export function DiscordCallHint({ direct, others, children }: { direct: boolean; others: number; children: ReactNode }) {
  return <DiscordSelfHint direct={direct}><PersonHint direct={direct && others > 0}>{children}</PersonHint></DiscordSelfHint>;
}
function PersonHint({ direct, children }: { direct: boolean; children: ReactNode }) {
  const allowed = mayControlDiscord(useLinkState());
  const hint = useOnceHint(DISCORD_PERSON_HINT, direct && allowed && hintSeen(DISCORD_SELF_HINT));
  return hint.visible ? <HintChip text={t("Tippe auf eine andere Person, um sie für dich stummzuschalten.")} onDismiss={hint.dismiss} /> : <>{children}</>;
}

/** The people of the call with the direct controls: whole avatars of at least 44 px, "+N" opens the sheet. */
export function DirectVoiceRoom({ discord, speaking, count }: { discord: DiscordState; speaking: string[]; count: string }) {
  const room = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0, scale: 1 });
  const allowed = mayControlDiscord(useLinkState());
  useLayoutEffect(() => {
    const el = room.current;
    if (!el) return;
    const measure = () => {
      const cs = getComputedStyle(el);
      const sum = (a: string, b: string) => (parseFloat(a) || 0) + (parseFloat(b) || 0);
      const next = { width: el.clientWidth - sum(cs.paddingLeft, cs.paddingRight), height: el.clientHeight - sum(cs.paddingTop, cs.paddingBottom),
        scale: parseFloat(cs.getPropertyValue("--font-scale")) || 1 };
      setBox((b) => (b.width === next.width && b.height === next.height && b.scale === next.scale ? b : next));
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const voice = discord.voice!;
  const self = discord.user?.id;
  const sorted = sortPeople(voice.voice_states ?? [], self);
  const fit = fitDeviceVoice(box.width, box.height, sorted.length, box.scale, DIRECT_AVATAR);
  const tile = fit.names ? Math.max(fit.avatar + 24, 64) : fit.avatar;
  const style = { "--avatar": `${fit.avatar}px`, gridTemplateColumns: `repeat(${Math.max(1, fit.cols)}, ${tile}px)` } as CSSProperties;
  const person = (m: DiscordVoiceMember, row = false) => {
    const talking = speaking.includes(m.user.id);
    if (m.user.id === self) return row ? <OwnRow key={m.user.id} m={m} talking={talking} /> : <OwnPerson key={m.user.id} m={m} talking={talking} />;
    return row ? <OtherRow key={m.user.id} m={m} talking={talking} /> : <OtherPerson key={m.user.id} m={m} talking={talking} />;
  };
  return <>
    <div ref={room} className="device-voice-room">
      <ul className="device-voice direct-voice" data-names={fit.names || undefined} style={style} aria-label={t("Im Sprachkanal")}>
        {sorted.slice(0, fit.shown).map((m) => person(m))}
        {fit.more > 0 && <li className="direct-more"><PlusChip ref={more} count={fit.more} onOpen={() => setOpen(true)} /></li>}
      </ul>
    </div>
    {open && <WidgetSheet title={voice.name} subtitle={count} icon={<DiscordLogo size={18} />} returnFocus={more} onClose={() => setOpen(false)}
      headerExtra={allowed ? <LeaveButton channel={{ id: voice.id, name: voice.name }} /> : undefined}>
      <ul className="direct-people" aria-label={t("Im Sprachkanal")}>{sorted.map((m) => person(m, true))}</ul>
    </WidgetSheet>}
  </>;
}

/** Outside a call (only with the right): the round microphone and sound switches and the PC's favourites as chips; a
 * tap joins, "+N" shows all in the sheet. */
export function DirectIdleControls({ discord }: { discord: DiscordState }) {
  const { run } = useDeckActions();
  // "failed": the PC did not answer – said as such, never as "no favourites" (a tap reads them again).
  const [favorites, setFavorites] = useState<DiscordFavorite[] | null | "failed">(null);
  const [attempt, setAttempt] = useState(0);
  const chipsRef = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const mic = useDiscordSelfMute(!!discord.audio?.mute);
  const sound = useSoundSwitch(!!discord.audio?.deaf);
  useEffect(() => {
    if (hostRole() !== "remote") return;
    let live = true;
    void run("discord.action", { action: "favorites" }, { quiet: true })
      .then((answer) => { if (live) setFavorites(Array.isArray(answer?.channels) ? answer.channels : "failed"); });
    return () => { live = false; };
  }, [run, attempt]);
  const list = Array.isArray(favorites) ? favorites : [];
  // The call just left comes first while the PC still lets this device join it again (the notice is shorter).
  const back = useWayBack();
  const { shown, hidden } = useFitCount(chipsRef, CHIP, 8, list.length + (back ? 1 : 0));
  const favoritesShown = Math.max(0, shown - (back ? 1 : 0));
  const backChip = (inSheet = false) => {
    if (!back) return null;
    const name = t("{name} wieder beitreten", { name: back.name });
    return <button key="way-back" type="button" className="direct-chip direct-back" aria-label={name} title={name}
      onClick={() => { rejoin(run, back); if (inSheet) setOpen(false); }}><RotateCcw size={14} aria-hidden="true" /><span>{back.name}</span></button>;
  };
  const join = (channel: DiscordFavorite) => { if (hostRole() === "remote") void run("discord.action", { action: "join", id: channel.id }); };
  const chip = (channel: DiscordFavorite, inSheet = false) => {
    const name = t("{name} auf {guildName} beitreten", { name: channel.name, guildName: channel.guildName });
    return <button key={channel.id} type="button" className="direct-chip" aria-label={name} title={name} onClick={() => { join(channel); if (inSheet) setOpen(false); }}>
      <Star size={14} fill="currentColor" aria-hidden="true" /><span>{channel.name}</span></button>;
  };
  return <div className="direct-idle">
    <div className="direct-idle-switches">
      <button type="button" className="direct-round" aria-pressed={mic.muted} aria-label={t("Mikro stumm")} title={t("Mikro stumm")} onClick={() => void mic.toggle()}>
        {mic.muted ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}</button>
      <button type="button" className="direct-round" aria-pressed={sound.deaf} aria-label={t("Ton aus")} title={t("Ton aus")} onClick={() => void sound.toggle()}>
        {sound.deaf ? <HeadphoneOff size={20} aria-hidden="true" /> : <Headphones size={20} aria-hidden="true" />}</button>
    </div>
    <div ref={chipsRef} className="direct-chips">
      {favorites === "failed" && <button type="button" className="direct-retry" onClick={() => { setFavorites(null); setAttempt((n) => n + 1); }}>
        {t("Favoriten nicht geladen – erneut versuchen")}</button>}
      {Array.isArray(favorites) && !list.length && <small title={t("Favoriten zum Beitreten merkst du am PC im Discord-Widget (lange auf einen Sprachkanal drücken).")}>{t("Favoriten merkst du am PC.")}</small>}
      {shown > 0 && backChip()}
      {list.slice(0, favoritesShown).map((channel) => chip(channel))}
      {hidden > 0 && <PlusChip ref={more} count={hidden} onOpen={() => setOpen(true)} />}
    </div>
    {open && <WidgetSheet title={t("Discord-Favoriten")} icon={<DiscordLogo size={18} />} returnFocus={more} onClose={() => setOpen(false)}>
      <ul className="direct-chip-list">
        {back && <li key="way-back" className="direct-chip-row">{backChip(true)}</li>}
        {list.map((channel) => <li key={channel.id} className="direct-chip-row">{chip(channel, true)}</li>)}
      </ul>
    </WidgetSheet>}
  </div>;
}
