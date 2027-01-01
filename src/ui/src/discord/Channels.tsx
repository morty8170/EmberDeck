// The voice channels one can go to, with the people who sit in them: as rows in a window or sheet, as tiles on a card, and as the large
// tiles of the page outside a call. Where Discord does not tell who is there (sitting.ts) a row says "Beitreten" or "Wechseln" – never
// that nobody is. The channel just left comes first with its way back.
import { useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { ChevronRight, LayoutGrid, LoaderCircle, RotateCcw, Star, Users } from "lucide-react";
import { useProfile } from "../DeckContext";
import { useElementSize } from "../featureHooks";
import { t, tIn } from "../i18n";
import { hostRole } from "../transport";
import { GuildBadge } from "../widgets/Discord";
import { Faces } from "./Face";
import { whoSits, type Rooms, type Sitting } from "./sitting";
import "../locales/en-direct-l9d";
import "../locales/en-discord37";
import "./discord.css";

/** `icon`: the server's logo. `back`: the call just left, which may still be joined again. */
export interface Place { id: string; name: string; guildName: string; icon?: string | null; back?: boolean }
export interface Go { /** Already in a call: another channel is a change. */ inCall: boolean; joining: string | null; join: (place: Place) => void; /** Why this device may not. */ refusal: string | null }

const Sign = ({ place }: { place: Place }) => <span className="dc-server" aria-hidden="true">{place.back ? <RotateCcw /> : <GuildBadge name={place.guildName} icon={place.icon} />}</span>;
function Right({ place, sitting, go, most }: { place: Place; sitting: Sitting | null | undefined; go: Go; most: number }) {
  if (go.joining === place.id) return <LoaderCircle className="spin dc-busy" aria-hidden="true" />;
  if (place.back) return <em className="dc-go">{t("Wieder beitreten")}</em>;
  // (Not asked yet: the answer is there in a moment. The preview asks for nothing.)
  if (sitting === undefined && hostRole() !== "preview") return null;
  if (!sitting) return <em className="dc-go">{go.inCall ? t("Wechseln") : t("Beitreten")}</em>;
  return sitting.count ? <><Faces sitting={sitting} most={most} /><span className="dc-count" aria-hidden="true"><Users />{sitting.count}</span></> : <em className="dc-empty">{tIn("discord", "leer")}</em>;
}
export const labelOf = (place: Place) => place.back ? t("{name} wieder beitreten", { name: place.name }) : t("{name} auf {guildName} beitreten", { name: place.name, guildName: place.guildName });
const told = (sitting: Sitting | null | undefined) => sitting ? whoSits(sitting) : undefined;

/** `here`: the call one is in. `within`: it stands below its server's name, so its second line says who is there instead.
 * `children`: a second button beside it (its star). */
export function ChannelRow({ place, rooms, go, here, within, children }: { place: Place; rooms: Rooms; go: Go; here?: boolean; within?: boolean; children?: ReactNode }) {
  const sitting = rooms[place.id], below = here ? t("Verbunden") : within ? sitting?.count ? whoSits(sitting, 2) : "" : place.guildName;
  return <li className="dc-channel" data-connected={here || undefined}><button type="button" className="dc-row-button" disabled={here || !!go.joining} aria-current={here || undefined} aria-label={here ? `${place.name}, ${t("Verbunden")}` : labelOf(place)} aria-description={told(sitting)} title={sitting?.count ? whoSits(sitting, 8) : undefined} onClick={() => go.join(place)}>
    <Sign place={place} /><span className="dc-words"><strong>{place.name}</strong>{below && <small>{below}</small>}</span><Right place={place} sitting={here && !sitting?.count ? undefined : sitting} go={go} most={4} />
  </button>{children}</li>;
}
/** A large tile with the faces at its end. `first`: the one most likely wanted, a little larger. `children`: as beside a row. */
export function JoinTile({ place, rooms, go, first, children }: { place: Place; rooms: Rooms; go: Go; first?: boolean; children?: ReactNode }) {
  const sitting = rooms[place.id];
  return <li><button type="button" className="dc-join" data-first={first || undefined} disabled={!!go.joining} aria-label={labelOf(place)} aria-description={place.back ? undefined : told(sitting)} onClick={() => go.join(place)}>
    <Sign place={place} /><span className="dc-words"><strong>{place.name}</strong><small>{place.guildName}</small></span><Right place={place} sitting={sitting?.count === 0 ? undefined : sitting} go={go} most={5} />
  </button>{children}</li>;
}
/** On a card: as many of them as have room in whole rows, and in the last place the way to all of them with how many more there
 * are. Nothing scrolls there. */
const TILE = 168, HIGH = 52, SPACE = 6;
/** `scale`: the person's text size, so the names stay whole with larger letters. */
export function nearPlan({ width, height }: { width: number; height: number }, count: number, scale = 1) {
  const cols = Math.max(1, Math.min(4, Math.floor((width + SPACE) / (TILE * Math.max(1, .1 + .9 * scale) + SPACE)))), rows = Math.max(1, Math.floor((height + SPACE) / (HIGH * Math.max(1, .4 + .6 * scale) + SPACE)));
  const shown = Math.min(count, cols * rows - 1), across = Math.min(cols, shown + 1), down = Math.ceil((shown + 1) / across);
  return { shown, more: count - shown, cols: across, /** Columns the last place takes. */ last: across * down - shown, high: Math.min(76, (height - (down - 1) * SPACE) / down) };
}
/** `lead`: something to say before them, in a place of its own. */
export function Near({ places, rooms, go, onAll, lead }: { places: readonly Place[]; rooms: Rooms; go: Go; onAll?: (from: HTMLElement | null) => void; lead?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), all = useRef<HTMLButtonElement>(null), size = useElementSize(box), { fontScale } = useProfile().settings, before = lead ? 1 : 0, plan = nearPlan(size.width ? size : { width: 430, height: 200 }, places.length + before, fontScale);
  const label = `${t("Alle Server")} – ${t("Kanal wählen")}`, wide = (size.width + SPACE) / plan.cols * plan.last - SPACE, word = size.width && wide < 122 ? t("Alle") : t("Alle Server");
  return <div ref={box} className="dc-near-box"><ul className="dc-near" style={{ gridTemplateColumns: `repeat(${plan.cols}, minmax(0, 1fr))`, gridAutoRows: plan.high } as CSSProperties}>
    {lead && plan.shown > 0 && <li className="dc-channel">{lead}</li>}
    {places.slice(0, Math.max(0, plan.shown - before)).map((place) => <ChannelRow key={place.id} place={place} rooms={rooms} go={go} />)}
    {onAll && <li style={{ gridColumn: `span ${plan.last}` }}><button ref={all} type="button" className="dc-row-button dc-near-all" aria-haspopup="dialog" aria-label={label} onClick={() => onAll(all.current)}><span className="dc-server" aria-hidden="true"><LayoutGrid /></span>
      <span className="dc-words"><strong>{plan.more > 0 ? `${word} +${plan.more}` : word}</strong></span></button></li>}
  </ul></div>;
}
/** Loading, and what Discord or the PC did not name, with another try. */
export const Waiting = ({ text }: { text: string }) => <p className="dc-note-line" role="status"><LoaderCircle className="spin" size={16} aria-hidden="true" />{text}</p>;
export const Failed = ({ text, again }: { text: string; again?: () => void }) => <div className="dc-note-line" role="alert"><span>{text}</span><button type="button" className="secondary-button" onClick={again}><RotateCcw size={18} aria-hidden="true" />{t("Erneut versuchen")}</button></div>;
/** The star beside a channel: a favourite of the PC. */
export const StarKey = ({ name, on, onTap }: { name: string; on: boolean; onTap: () => void }) =>
  <button type="button" className="dc-star" aria-pressed={on} aria-label={t("{name} als Favorit merken", { name })} onClick={onTap}><Star fill={on ? "currentColor" : "none"} aria-hidden="true" /></button>;
/** A server: opens its channels. */
export const ServerRow = ({ name, icon, note, onOpen }: { name: string; icon?: string | null; note?: ReactNode; onOpen: (event: MouseEvent<HTMLButtonElement>) => void }) =>
  <li><button type="button" className="dc-row-button" onClick={onOpen}><span className="dc-server" aria-hidden="true"><GuildBadge name={name} icon={icon} /></span>
    <span className="dc-words"><strong>{name}</strong>{note && <small>{note}</small>}</span><ChevronRight className="dc-into" aria-hidden="true" /></button></li>;
