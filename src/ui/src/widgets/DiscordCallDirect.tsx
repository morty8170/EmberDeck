// The people of a Discord call on a phone or tablet, and leaving it (the card around them is remote/DiscordCard.tsx). Every
// person is a button ("Das Ding selbst ist der Knopf"): the own one is the PC's microphone (discordSelfMute.ts), a tap on
// another mutes that person for you – Discord's local mute on the PC (host "userMute", RPC SET_USER_VOICE_SETTINGS; nobody
// else hears a difference) – and a second tap makes them heard again. Who does not fit is "+N": a tap opens the Discord menu
// (remote/DiscordSheet.tsx) with everyone, the only place that scrolls, where a tap does the same, also where the device's
// setting „Knöpfe wie am PC“ lets the people on the card just show. Leaving shows its way back („Wieder beitreten“, the host
// lets this session join the call it left within a minute). All of it needs the right "Discord bedienen" (and "Bedienen"):
// without it a tap on a person names the way to it (RefusalTextContext). The preview shows everything but never sends.
// Loaded only on a device, with its card.
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type Ref, type RefObject } from "react";
import { HeadphoneOff, MicOff, PhoneOff, VolumeX } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { DiscordLogo } from "../DeckIcons";
import { t } from "../i18n";
import { APART, type PeoplePlan } from "../remote/discordPlan";
import { useLinkState } from "../remote/useLink";
import { hostRole } from "../transport";
import type { DiscordState, DiscordVoiceMember } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { dismissHint } from "./direct/OnceHint";
import { PlusChip } from "./direct/PlusChip";
import { useDirectGesture } from "./direct/useDirectGesture";
import { mayControlDiscord, useDiscordSelfMute } from "./discordSelfMute";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "../locales/en-direct-l9d";
import "./discordCallDirect.css";

/** The one-time hint that a tap mutes another person for you. */
export const DISCORD_PERSON_HINT = "discord-person";

type Channel = Pick<NonNullable<DiscordState["voice"]>, "id" | "name">;
/** What a call is called where a name is needed: Discord gives some none (private ones). */
export const callName = ({ name }: Pick<Channel, "name">) => name || t("Gespräch");
export const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
/** Stable order (you first, then by name): nobody jumps while people talk. */
export const sortPeople = (members: readonly DiscordVoiceMember[], self?: string) =>
  [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
/** A person's state as Discord pushes it: deafened, silenced by the server, muted by themselves. */
const stateOf = ({ voice_state: s }: DiscordVoiceMember) => ({ deaf: !!(s?.deaf || s?.self_deaf), silenced: !!(s?.mute || s?.suppress), muted: !!s?.self_mute });

/** A switch flipped at once; the pushed state it was made from (`basis`) moves on when the PC has done it. */
interface Flip { value: boolean; basis: boolean }

/* ---------------- a person muted for you ---------------- */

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
/** Tests only: no flip of one test reaches the next. */
export function forgetPersonFlipsForTests() { flips = new Map(); for (const listener of listeners) listener(); }

/** Whether the person shows as muted for you and the switch: the card and the sheet's row read one flip, so both follow
 * the tap at once. A flip is spent as soon as the pushed state moves on. */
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

/* ---------------- leaving, and the way back ("Wieder beitreten") ---------------- */

/** How long the device offers the way back after the PC answered "left" (ms): a little under the minute the PC allows
 * (RemoteCommands.Launch.cs RejoinValid, counted from the PC's own leave), so it never offers what the PC refuses. */
const REJOIN_OFFER_MS = 55_000;
/** `session`: the one with the PC that left (remoteLink.ts sessionAt); in the next the PC knows neither the handle nor the way back. */
interface WayBack { id: string; name: string; until: number; session: number | null | undefined }
let wayBack: WayBack | null = null;
const wayBackListeners = new Set<() => void>();
const subscribeWayBack = (listener: () => void) => { wayBackListeners.add(listener); return () => { wayBackListeners.delete(listener); }; };
const readWayBack = () => wayBack;
function setWayBack(next: WayBack | null) { wayBack = next; for (const listener of wayBackListeners) listener(); }
/** Tests only: no way back of one test reaches the next. */
export function forgetWayBackForTests() { setWayBack(null); }
/** The call just left while the device may still join it again (null otherwise); re-renders when the offer ends. */
export function useWayBack(): { id: string; name: string } | null {
  const current = useSyncExternalStore(subscribeWayBack, readWayBack, readWayBack), session = useLinkState()?.sessionAt;
  const [, setTick] = useState(0);
  const left = current ? current.until - Date.now() : 0;
  useEffect(() => {
    if (!current || left <= 0) return;
    const timer = window.setTimeout(() => setTick((n) => n + 1), left + 50);
    return () => window.clearTimeout(timer);
  }, [current, left]);
  return current && left > 0 && current.session === session ? current : null;
}

/** Joins a voice channel – a favourite, one of a server (remote/DiscordSheet.tsx) or the call just left (that offer is used up
 * then) – and says whether the PC did. In the preview nothing goes out, and the card goes on as if it had. */
export function useJoin() {
  const { run } = useDeckActions();
  return async (id: string): Promise<boolean> => {
    if (hostRole() !== "remote") return true;
    if (wayBack?.id === id) setWayBack(null);
    return (await run("discord.action", { action: "join", id })) !== undefined;
  };
}
/** Leaves the call, once however quickly the finger comes down again, and says whether the PC did. The way back is in the
 * notice now and among the favourites for the rest of the PC's minute. */
export function useLeave(channel: Channel) {
  const { run, toast } = useDeckActions(), session = useLinkState()?.sessionAt;
  const join = useJoin(), busy = useRef(false);
  return async (): Promise<boolean> => {
    if (busy.current || hostRole() !== "remote") return false;
    busy.current = true;
    try {
      if ((await run("discord.action", { action: "leave" })) === undefined) return false;
      setWayBack({ id: channel.id, name: callName(channel), until: Date.now() + REJOIN_OFFER_MS, session });
      toast(channel.name ? t("Gespräch „{name}“ verlassen.", { name: channel.name }) : t("Gespräch verlassen."), { label: t("Wieder beitreten"), run: () => void join(channel.id) });
      return true;
    } finally { busy.current = false; }
  };
}

/** The PC's Discord sound off and on, flipped at once. */
export function useSoundSwitch(pushed: boolean) {
  const { run } = useDeckActions();
  const [flip, setSoundFlip] = useState<Flip | null>(null);
  useEffect(() => { if (flip && flip.basis !== pushed) setSoundFlip(null); }, [flip, pushed]);
  const deaf = flip && flip.basis === pushed ? flip.value : pushed;
  const toggle = async () => {
    if (hostRole() !== "remote") return;
    setSoundFlip({ value: !deaf, basis: pushed });
    if ((await run("discord.action", { action: "deafen" })) === undefined) setSoundFlip(null);
  };
  return { deaf, toggle };
}

/* ---------------- the people ---------------- */

/** What the card and the sheet show of the call. `audio`: the PC's own switches as the card's buttons show them, so the
 * own person follows a tap there at once. */
export interface CallPeople { members: readonly DiscordVoiceMember[]; speaking: readonly string[]; self?: string; audio?: DiscordState["audio"] }
/** One person: the badge, the name with the state for screen readers, and what a tap switches. */
interface Shown { name: string; local: boolean; deaf: boolean; muted: boolean; label: string; action: string; pressed: boolean; toggle: () => Promise<void> }

const personLabel = (name: string, talking: boolean, local: boolean, deaf: boolean, muted: boolean) =>
  `${name}${talking ? t(", spricht") : ""}${local ? t(", für dich stumm") : deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`;

function useOther(m: DiscordVoiceMember, talking: boolean): Shown {
  const name = memberName(m), s = stateOf(m), local = usePersonMute(m), muted = s.deaf || s.silenced || s.muted;
  return { name, local: local.muted, deaf: s.deaf, muted, label: personLabel(name, talking, local.muted, s.deaf, muted),
    action: t("{name} für dich stummschalten", { name }), pressed: local.muted, toggle: local.toggle };
}
/** You: the microphone from the same source as the card's button, else the two would take back each other's flip. */
function useOwn(m: DiscordVoiceMember, talking: boolean, audio: CallPeople["audio"]): Shown {
  const name = memberName(m), s = stateOf(m), self = useDiscordSelfMute(audio ? !!audio.mute : s.muted);
  const deaf = audio ? !!audio.deaf : s.deaf, muted = deaf || s.silenced || self.muted;
  return { name, local: false, deaf, muted, label: personLabel(name + t(" (du)"), talking, false, deaf, muted),
    action: t("Mikro stumm – {name} (du)", { name }), pressed: self.muted, toggle: self.toggle };
}

/** The avatar with its one badge: muted for you, deafened or muted. */
function Avatar({ m, shown: { name, local, deaf, muted } }: { m: DiscordVoiceMember; shown: Shown }) {
  return <span className="voice-avatar">
    {m.user.avatarData ? <img src={m.user.avatarData} alt="" draggable={false} /> : <span>{initials(name)}</span>}
    {(local || muted) && <span className="voice-badge" aria-hidden="true">{local ? <VolumeX /> : deaf ? <HeadphoneOff /> : <MicOff />}</span>}
  </span>;
}

/** `text`: the name below the avatar on the card (null: none). `tap`: the person is a button there. */
interface PersonProps { m: DiscordVoiceMember; talking: boolean; audio: CallPeople["audio"]; text?: string | null; tap?: boolean; row?: boolean }
const Other = (props: PersonProps) => <Person {...props} shown={useOther(props.m, props.talking)} />;
const Own = (props: PersonProps) => <Person {...props} shown={useOwn(props.m, props.talking, props.audio)} own />;
function Person({ m, talking, text, tap = false, row = false, own = false, shown }: PersonProps & { shown: Shown; own?: boolean }) {
  const g = useDirectGesture({ onTap: () => void shown.toggle(), label: shown.action });
  if (row) return <li className={`direct-person-row${talking ? " speaking" : ""}`} data-muted={shown.local || shown.muted || undefined}>
    <button aria-pressed={shown.pressed} title={shown.label} {...g.surface} {...g.button}>
      <Avatar m={m} shown={shown} /><span className="direct-person-name">{shown.name}{own && t(" (du)")}</span>
    </button>
  </li>;
  return <li className={`voice-member${talking ? " speaking" : ""}${shown.local || shown.muted ? " muted" : ""}`} aria-label={shown.label}>
    <Avatar m={m} shown={shown} />
    {text && <span className="voice-name" aria-hidden="true">{text}</span>}
    {tap && <button className={own ? "direct-self" : "direct-self direct-person"} aria-pressed={shown.pressed} title={shown.action} {...g.surface} {...g.button} />}
  </li>;
}
const everybody = ({ members, speaking, self, audio }: CallPeople, props: (i: number) => Partial<PersonProps>) => members.map((m, i) => {
  const One = m.user.id === self ? Own : Other;
  return <One key={m.user.id} m={m} talking={speaking.includes(m.user.id)} audio={audio} {...props(i)} />;
});

/** The people on the card as `plan` places them (remote/discordPlan.ts): whole ones, and "+N" with a green ring while
 * somebody behind it speaks. `tap`: each one is a button. (Half a px wider than a line of them: their rounded widths
 * must not push the last one into the next line.) */
export function People({ call, plan, tap, more, onMore }: { call: CallPeople; plan: PeoplePlan; tap: boolean; more: Ref<HTMLButtonElement>; onMore: () => void }) {
  const { avatar, cols, cell, row, font, names, shown } = plan, px = (value: number) => `${Math.round(value * 100) / 100}px`;
  return <ul className="device-voice" data-names={!!names || undefined} aria-label={t("Im Sprachkanal")} style={{ "--avatar": px(avatar), "--cell": px(cell.width),
    "--cell-high": px(cell.height), "--name": px(font), rowGap: px(row), columnGap: px(APART), width: px(cols * cell.width + (cols - 1) * APART + .5) } as CSSProperties}>
    {everybody({ ...call, members: call.members.slice(0, shown) }, (i) => ({ tap, text: names?.[i] }))}
    {plan.more > 0 && <li className="direct-more" data-speaking={call.members.slice(shown).some((m) => call.speaking.includes(m.user.id)) || undefined}>
      <PlusChip ref={more} count={plan.more} onOpen={onMore} /></li>}
  </ul>;
}

/** Everyone in the call, as rows of a sheet: a tap on one does what it does on the card. */
export const PeopleRows = ({ call }: { call: CallPeople }) => <ul className="direct-people" aria-label={t("Im Sprachkanal")}>{everybody(call, () => ({ row: true }))}</ul>;
/** Leaving in a sheet's head, small and red. `onLeft`: the PC has left the call. */
export function LeaveButton({ channel, onLeft }: { channel: Channel; onLeft: () => void }) {
  const leave = useLeave(channel);
  return <button type="button" className="direct-leave" aria-label={t("Gespräch verlassen")} title={t("Gespräch verlassen")} onClick={() => void leave().then((left) => { if (left) onLeft(); })}>
    <span className="direct-leave-dot" aria-hidden="true"><PhoneOff size={16} /></span></button>;
}
/** The sheet of a device that may only look: everyone in the call. (With the right it is the menu, remote/DiscordSheet.tsx.) */
export const PeopleSheet = ({ call, channel, count, returnFocus, onClose }: { call: CallPeople; channel: Channel; count: string; returnFocus: RefObject<HTMLElement | null>; onClose: () => void }) =>
  <WidgetSheet title={callName(channel)} subtitle={count} icon={<DiscordLogo size={18} />} returnFocus={returnFocus} onClose={onClose}><PeopleRows call={call} /></WidgetSheet>;
