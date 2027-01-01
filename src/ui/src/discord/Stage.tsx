// The people of a call: round faces, as large as the room lets them be (facesPlan.ts), with a green ring while somebody speaks and below
// each the name and what the person does. A tap mutes somebody for you (people.ts; only in the PC's Discord, the others still hear
// them), a second one takes it back; your own face is your microphone, like the large key. The same on the page, in the window, on every
// card and in a device's menu. Without the right a tap says where it is given.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useDeckActions, useProfile, useSnapshot } from "../DeckContext";
import { cardTextScale, useElementSize } from "../featureHooks";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import type { DiscordState, DiscordVoiceMember } from "../types";
import { Face, type Doing } from "./Face";
import { facesPlan, GAP } from "./facesPlan";
import type { OwnVoice } from "./ownVoice";
import { memberName, personLabel, sortPeople, stateOf, usePerson, useSpeaks } from "./people";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";

const px = (value: number) => `${Math.round(value * 100) / 100}px`;
/** What somebody does right now, in a word or two. */
const wordOf = ({ deaf, muted }: Doing, { own, talking, local, short }: { own: boolean; talking: boolean; local: boolean; short: boolean }) =>
  local ? short ? t("stumm") : t("für dich stumm") : deaf ? t("Ton aus") : muted ? t("Mikro aus") : talking ? t("spricht") : own ? t("Mikro an") : "";

interface PersonProps { m: DiscordVoiceMember; own: boolean; voice: OwnVoice; /** What stands below the face: the name as far as it has room, null: nothing. */ name: string | null; short?: boolean; onUse?: () => void }
function Person({ m, own, voice, name, short = false, onUse }: PersonProps) {
  const called = memberName(m), person = usePerson(m), { toast } = useDeckActions(), speaks = useSpeaks(m.user.id);
  const state = own ? { deaf: voice.off, muted: voice.view.muted } : stateOf(m), local = !own && person.muted, talking = speaks && !local, word = wordOf(state, { own, talking, local, short });
  const said = personLabel(own ? called + t(" (du)") : called, { talking, local, ...state });
  const tap = () => { if (own) voice.tap(); else if (voice.refusal) toast(voice.refusal); else { person.setMuted(!local); onUse?.(); } };
  return <li className="dc-person" aria-label={said} data-local={local || undefined} data-speaking={talking || undefined}>
    <button type="button" aria-pressed={own ? state.muted : local} aria-label={own ? t("Mikro stumm – {name} (du)", { name: called }) : t("{name} für dich stummschalten", { name: called })} title={said} onClick={tap}>
      <Face m={m} local={local} state={state} />
      {name !== null && <span className="dc-person-words" aria-hidden="true"><strong>{name}</strong><small>{word}</small></span>}
    </button>
  </li>;
}
/** "+N" in the last place of a card, with a green ring while somebody behind it speaks. */
function More({ hidden, onOpen }: { hidden: readonly string[]; onOpen: (from: HTMLElement | null) => void }) {
  const button = useRef<HTMLButtonElement>(null), speaks = useSnapshot((s) => hidden.some((id) => !!s.discordSpeaking?.includes(id)));
  return <li className="dc-person"><button ref={button} type="button" className="dc-plus" aria-haspopup="dialog" aria-label={t("{n} weitere anzeigen", { n: hidden.length })} onClick={() => onOpen(button.current)}>
    <span className="dc-face dc-more" data-speaking={speaks || undefined}>+{hidden.length}</span></button></li>;
}

interface StageProps {
  discord: DiscordState; call: NonNullable<DiscordState["voice"]>; voice: OwnVoice;
  /** A card: who has no place is behind "+N", which opens this. Without it everybody is there, and where there is no room for that they scroll. */
  onMore?: (from: HTMLElement | null) => void;
  /** The own face stands on the microphone's key, so it is here only while nobody else is. */
  others?: boolean;
  /** In something that scrolls itself: faces of one size, as high as they need. */
  flows?: boolean;
  /** Somebody was muted or is heard again (a one-time hint has done its work). */
  onUse?: () => void;
}
/** Until it is measured (and in tests, which lay nothing out): the room at 1280 × 800. */
const USUAL = { width: 590, height: 372 };

export function Stage({ discord, call, voice, onMore, others, flows, onUse }: StageProps) {
  const box = useRef<HTMLDivElement>(null), size = useElementSize(box), { fontScale } = useProfile().settings, [scale, setScale] = useState(1);
  useLayoutEffect(() => { if (box.current) setScale(cardTextScale(box.current)); }, [size.width, size.height, fontScale]);
  const self = discord.user?.id, everybody = sortPeople(call.voice_states ?? [], self), away = everybody.filter((m) => m.user.id !== self), people = others && away.length ? away : everybody;
  const room = size.width ? { ...size, width: size.width - 1 } : USUAL, em = useMemo(() => emWidth(600, 16), []), names = people.map((m) => m.user.id === self ? t("Du") : memberName(m)), chip = !!onMore;
  const plan = useMemo(() => flows ? null : facesPlan(room, names, em, { scale, chip, widest: t("für dich stumm"), least: [t("Mikro aus"), t("Mikro an"), t("Ton aus"), t("spricht"), t("stumm")].reduce((a, b) => em(b) > em(a) ? b : a) }), [flows, room.width, room.height, names.join("\n"), scale, chip, em]); // eslint-disable-line react-hooks/exhaustive-deps
  const hidden = plan?.more ? people.slice(plan.shown).map((m) => m.user.id) : [];
  const style = plan && { "--face": px(plan.face), "--name": px(plan.name), "--note": px(plan.note), "--cell": px(plan.width), "--high": px(plan.height), gap: `${px(plan.row)} ${GAP}px`, maxWidth: px(plan.cols * plan.width + (plan.cols - 1) * GAP + .5) } as CSSProperties;
  return <div ref={box} className="dc-stage" data-flows={flows || undefined}>
    {(plan || !chip) && <ul className="dc-persons" data-beside={plan?.beside || undefined} data-short={(plan && !plan.note) || undefined} data-flow={!plan || undefined} aria-label={t("Im Sprachkanal")} style={style ?? undefined}>
      {people.slice(0, plan?.shown).map((m, i) => <Person key={m.user.id} m={m} own={m.user.id === self} voice={voice} name={plan ? plan.name ? plan.names[i] : null : names[i]} short={plan?.short ?? true} onUse={onUse} />)}
      {hidden.length > 0 && <More hidden={hidden} onOpen={onMore!} />}
    </ul>}
  </div>;
}
