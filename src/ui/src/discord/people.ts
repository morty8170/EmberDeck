// The people of a Discord call and the one thing that is set for each of them here: muted for the person, only in the PC's Discord;
// nobody else hears a difference. The page, the window, the cards and a device's menu show the same person from one place, so all
// of them follow a tap at once.
import { useSyncExternalStore } from "react";
import { useDeckActions, useSnapshot } from "../DeckContext";
import { t } from "../i18n";
import { hostRole } from "../transport";
import type { DiscordVoiceMember } from "../types";
import "../locales/en-direct-l9d";

export const memberName = (m: DiscordVoiceMember) => m.nick || m.user.global_name || m.user.username;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0]).join("").toUpperCase() || "?";
/** Stable order (you first, then by name): nobody jumps while people talk. */
export const sortPeople = (members: readonly DiscordVoiceMember[], self?: string) =>
  [...members].sort((a, b) => a.user.id === self ? -1 : b.user.id === self ? 1 : memberName(a).localeCompare(memberName(b), "de"));
/** A person's own state as Discord pushes it: they hear nothing, or their microphone is off (by themselves or the server). */
export const stateOf = ({ voice_state: s }: DiscordVoiceMember) => {
  const deaf = !!(s?.deaf || s?.self_deaf);
  return { deaf, muted: deaf || !!(s?.mute || s?.self_mute || s?.suppress) };
};
/** For a screen reader. `local`: muted for the person here. */
export const personLabel = (name: string, { talking, local, deaf, muted }: { talking: boolean; local: boolean; deaf: boolean; muted: boolean }) =>
  `${name}${talking ? t(", spricht") : ""}${local ? t(", für dich stumm") : deaf ? t(", Ton aus") : muted ? t(", stumm") : ""}`;

/** Whether somebody speaks right now. Only what asks this is drawn again while people talk. */
export const useSpeaks = (id: string) => useSnapshot((s) => !!s.discordSpeaking?.includes(id));

/* ---------------- muted for the person ---------------- */

/** How long what was tapped stays after the PC took it, while Discord still says how it was before (ms). */
const HOLD_MS = 1500;
/** What was tapped here, by person. Until its time is over it counts, whatever Discord says meanwhile: two quick taps are told one
 * after the other, and the first answer would turn the second back for a moment. */
let held: ReadonlyMap<string, { mute: boolean }> = new Map();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => held;
function hold(id: string, next?: { mute: boolean }) {
  const copy = new Map(held);
  if (next) copy.set(id, next); else copy.delete(id);
  held = copy;
  for (const listener of listeners) listener();
}
/** Tests only: nothing tapped in one test reaches the next. */
export function forgetPeopleForTests() { held = new Map(); for (const listener of listeners) listener(); }

/** Whether somebody is muted for the person, and the switch. Whether this device may is the caller's business; the preview shows
 * everything and never sends. */
export function usePerson(m: DiscordVoiceMember): { muted: boolean; setMuted: (mute: boolean) => void } {
  const { run } = useDeckActions(), id = m.user.id, own = useSyncExternalStore(subscribe, read, read).get(id);
  return { muted: own?.mute ?? !!m.mute, setMuted: (mute) => {
    const mine = { mute }, over = () => { if (held.get(id) === mine) hold(id); };
    hold(id, mine);
    // (Refused, it is as it was at once; the deck says why.)
    if (hostRole() !== "preview") void run("discord.action", { action: "userMute", id, mute }).then((done) => { if (done === undefined) over(); else window.setTimeout(over, HOLD_MS); });
  } };
}
