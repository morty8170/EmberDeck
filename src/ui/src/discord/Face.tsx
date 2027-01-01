// A person in Discord, everywhere the same: a round picture (or the first letters of the name), a green ring while they speak, and
// one badge at the lower right – muted for you, no sound, microphone off. The own picture is the large one of the account, and an
// animated one moves (AnimatedPicture.tsx). Sizes: `--face`, set by whoever shows it (discord.css).
import { HeadphoneOff, MicOff, VolumeX } from "lucide-react";
import { AnimatedPicture } from "../AnimatedPicture";
import { useSnapshot } from "../DeckContext";
import type { DiscordVoiceMember } from "../types";
import { initials, memberName, stateOf, useSpeaks } from "./people";
import type { Sitting } from "./sitting";
import "../locales/en-discord37";
import "./discord.css";

export const Picture = ({ name, src }: { name: string; src?: string | null }) => src ? <AnimatedPicture src={src} /> : <span className="dc-letters">{initials(name)}</span>;
export type BadgeKind = "local" | "deaf" | "muted" | null;
const badges = { local: VolumeX, deaf: HeadphoneOff, muted: MicOff };
export function Badge({ kind }: { kind: BadgeKind }) {
  const Icon = kind && badges[kind];
  return Icon ? <span className="dc-badge" data-kind={kind} aria-hidden="true"><Icon /></span> : null;
}

/** The own picture (the PC sends it larger than the others', and as it moves), where `id` is the person. */
const useOwnPicture = (id: string) => useSnapshot((s) => s.discord?.user?.id === id ? s.discord.user.avatarData : undefined);
/** What somebody does: their sound is off, their microphone is. */
export interface Doing { deaf: boolean; muted: boolean }
/** Somebody in the call. `local`: muted for you; `state`: their own microphone and sound, for the own face as switched here. */
export function Face({ m, local = false, state = stateOf(m), bare }: { m: DiscordVoiceMember; local?: boolean; state?: Doing; /** Without the badge: what it says stands beside the name. */ bare?: boolean }) {
  const talking = useSpeaks(m.user.id) && !local, own = useOwnPicture(m.user.id);
  return <span className="dc-face" data-speaking={talking || undefined} data-quiet={state.muted || undefined} data-local={local || undefined}>
    <Picture name={memberName(m)} src={own ?? m.user.avatarData} />
    <Badge kind={bare ? null : local ? "local" : state.deaf ? "deaf" : state.muted ? "muted" : null} />
  </span>;
}
/** The own face alone, for the key that is the own microphone. */
export function OwnFace() {
  const user = useSnapshot((s) => s.discord?.user);
  return user ? <span className="dc-face"><Picture name={user.global_name || user.username} src={user.avatarData} /></span> : null;
}

/** The people of a channel one is not in: their faces over each other, the last place "+N". `most`: places. */
export function Faces({ sitting: { people, count }, most }: { sitting: Sitting; most: number }) {
  const shown = people.slice(0, count > most ? most - 1 : most), more = count - shown.length;
  return <span className="dc-faces" aria-hidden="true">
    {shown.map((one) => <span key={one.id} className="dc-face"><Picture name={one.name} src={one.avatarData} /></span>)}
    {more > 0 && <span className="dc-face dc-more">+{more}</span>}
  </span>;
}
