// The channels of the Discord page, as Discord itself shows them: each server with its voice channels, and below a channel the people who
// sit in it (treePlan.ts, sitting.ts). The own call is marked with its time; a tap on another channel joins it. Where it is not known
// who is there (Discord does not tell, or a long list has not come to it yet) a channel offers to join instead – never that nobody is. The list scrolls; until it does it ends with a whole line.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronRight, HeadphoneOff, LoaderCircle, MicOff, Volume2, VolumeX } from "lucide-react";
import { useProfile } from "../DeckContext";
import { useElementSize } from "../featureHooks";
import { t } from "../i18n";
import type { DiscordPerson, DiscordState, DiscordVoiceMember } from "../types";
import { GuildBadge } from "../widgets/Discord";
import { CallTime } from "./CallHead";
import { labelOf, type Go, type Place } from "./Channels";
import { Face, Picture } from "./Face";
import { memberName, sortPeople, stateOf, usePerson, useSpeaks } from "./people";
import { whoSits, type Rooms } from "./sitting";
import { peopleShown, type Server } from "./treePlan";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discord.css";

/** What mutes somebody, as a small sign behind the name. */
const Sign = ({ local, deaf, muted }: { local?: boolean; deaf: boolean; muted: boolean }) => { const Icon = local ? VolumeX : deaf ? HeadphoneOff : muted ? MicOff : null; return Icon && <Icon aria-hidden="true" />; };
/** Somebody in the own call, with the ring while they speak. */
function Here({ m, own }: { m: DiscordVoiceMember; own: boolean }) {
  const local = usePerson(m).muted && !own, talking = useSpeaks(m.user.id) && !local;
  return <li className="dc-sits" data-speaking={talking || undefined}><Face m={m} bare local={local} /><span>{own ? t("Du") : memberName(m)}</span><Sign local={local} {...stateOf(m)} /></li>;
}
const There = ({ one }: { one: DiscordPerson }) => <li className="dc-sits"><span className="dc-face"><Picture name={one.name} src={one.avatarData} /></span><span>{one.name}</span><Sign deaf={one.deaf} muted={one.mute} /></li>;

function Channel({ place, here, rooms, go, fits, call, self }: { place: Place; here: boolean; rooms: Rooms; go: Go; fits: boolean; call: NonNullable<DiscordState["voice"]> | null; self?: string }) {
  const sitting = rooms[place.id], members = here ? sortPeople(call?.voice_states ?? [], self) : [], count = here ? members.length : sitting?.count ?? 0, known = here ? members.length : sitting?.people.length ?? 0;
  const shown = Math.min(known, peopleShown(count, here, fits)), more = count - shown;
  const inside = <>
    <span className="dc-tree-line"><Volume2 aria-hidden="true" /><strong>{place.name}</strong>
      {here ? <CallTime since={call?.since} /> : go.joining === place.id ? <LoaderCircle className="spin dc-busy" aria-hidden="true" /> : place.back ? <em>{t("Wieder beitreten")}</em> : sitting === null && <em>{go.inCall ? t("Wechseln") : t("Beitreten")}</em>}</span>
    {shown > 0 && <ul aria-hidden={!here || undefined}>{here ? members.slice(0, shown).map((m) => <Here key={m.user.id} m={m} own={m.user.id === self} />) : sitting!.people.slice(0, shown).map((one) => <There key={one.id} one={one} />)}
      {more > 0 && <li className="dc-sits dc-rest"><span>{t("und {n} weitere", { n: more })}</span></li>}</ul>}
  </>;
  return <li className="dc-tree-channel" data-connected={here || undefined} aria-current={here || undefined}>{here ? inside
    : <button type="button" disabled={!!go.joining} aria-label={labelOf(place)} aria-description={sitting ? whoSits(sitting, 8) : undefined} onClick={() => go.join(place)}>{inside}</button>}</li>;
}

/** The list ends with a whole line where it scrolls: as high as the last channel or person that has all its room (never with a
 * server's name, whose channels would be missing below it). `fits`: everybody has room, tried
 * anew whenever somebody comes or goes (`rows`) or the room changes. */
function useWhole(rows: string) {
  const list = useRef<HTMLDivElement>(null), { width, height } = useElementSize(list), { fontScale } = useProfile().settings, key = `${width} ${height} ${fontScale} ${rows}`, [over, setOver] = useState(""), fits = over !== key;
  useLayoutEffect(() => {
    const box = list.current, inner = box?.firstElementChild as HTMLElement | null;
    if (!box || !inner) return;
    inner.style.maxHeight = "";
    if (inner.scrollHeight <= box.clientHeight + 1) return;
    if (fits) { setOver(key); return; }
    const top = inner.getBoundingClientRect().top - inner.scrollTop, ends = [...inner.querySelectorAll(".dc-tree-line, .dc-sits")].map((line) => line.getBoundingClientRect().bottom - top).filter((end) => end <= box.clientHeight);
    if (ends.length) inner.style.maxHeight = `${Math.max(...ends) + 2}px`;
  }, [key, fits]);
  return { list, fits };
}

export interface TreeProps { servers: readonly Server[]; rooms: Rooms; go: Go; call: NonNullable<DiscordState["voice"]> | null; self?: string; /** Tells which channels one sees right now. */ seen?: RefObject<() => readonly string[]>; /** Below the servers: what is still missing. */ children?: ReactNode }
export function Tree({ servers, rooms, go, call, self, seen, children }: TreeProps) {
  const rows = JSON.stringify(servers.map(({ key, channels }) => [key, channels.map(({ id }) => id === call?.id ? call.voice_states?.length : rooms[id]?.count)])), { list, fits } = useWhole(rows);
  useEffect(() => {
    if (!seen) return;
    seen.current = () => {
      const box = list.current!.getBoundingClientRect(), lines = list.current!.querySelectorAll(".dc-tree-channel");
      return servers.flatMap(({ channels }) => channels).filter((_, i) => { const line = lines[i]?.getBoundingClientRect(); return !!line && line.bottom > box.top && line.top < box.bottom; }).map(({ id }) => id);
    };
    return () => { seen.current = () => []; };
  }, [seen, servers, list]);
  return <div ref={list} className="dc-tree"><div>
    <ul aria-label={t("Kanäle")}>{servers.map((server) => <li key={server.key}>
      {server.name && <div className="dc-tree-name"><span className="dc-server" aria-hidden="true"><GuildBadge name={server.name} icon={server.icon} /></span><strong>{server.name}</strong></div>}
      <ul>{server.channels.map((place) => <Channel key={place.id} place={place} here={place.id === call?.id} rooms={rooms} go={go} fits={fits} call={call} self={self} />)}</ul></li>)}</ul>
    {children}
  </div></div>;
}
/** The way to every server, with the stars. */
export const AllServers = ({ onOpen, short }: { onOpen: () => void; short?: boolean }) =>
  <button type="button" className="dc-all" aria-haspopup="dialog" aria-label={t("Alle Server")} onClick={onOpen}>{short ? t("Alle") : t("Alle Server")}<ChevronRight aria-hidden="true" /></button>;
