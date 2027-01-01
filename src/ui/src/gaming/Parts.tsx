// The parts of the Gaming page, the same on the PC, a phone and a tablet (Scene.tsx puts them together): the large number with the 1 % low, the
// three parts of the PC, the people on the line, the keys, the last game and the covers. Each follows only the values it shows.
import { useEffect, useState, type ComponentType, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { LockKeyhole, Play, Plus } from "lucide-react";
import { useSnapshot, useSnapshotOf } from "../DeckContext";
import { CpuIcon, GpuIcon, RamIcon } from "../DeckIcons";
import { Face } from "../discord/Face";
import { memberName, sortPeople } from "../discord/people";
import { FitLabel } from "../FitLabel";
import { titleKey, type LibraryEntry } from "../gameLibrary";
import { playedText } from "../gamePlayed";
import { hostNow } from "../hostClock";
import { t } from "../i18n";
import { num, percent, unitText, withUnit } from "../numberFormat";
import type { Friend } from "../SteamFriends";
import { emWidth } from "../textWidth";
import type { DiscordState, DiscordVoiceMember } from "../types";
import { keyNote } from "./keyRow";
import type { SmallValue } from "./picks";
import type { HotPart } from "./rules";
import { Shelf } from "./Shelf";
import type { PartNeed } from "./stage";
import { saidTemperature, Temperature, useHot } from "./Temperature";
import { useGraphics, useMemoryUse, useProcessor, useRate, type RateLack } from "./values";
import "../locales/en-cards-play";
import "../locales/en-direct-l9d";
import "../locales/en-gaming";
import "./land.css";

/* ---------------- the number ---------------- */

/** The measured 1 % low beside the frame rate. `lowWide`: how wide it is with so many digits (em). */
export const Low = ({ value }: { value: number }) => <span className="gm-say"><i>{t("1 % Low")}</i> {value}</span>;
export const lowWide = (digits: number) => emWidth(620, 16)(`${t("1 % Low")} ${"0".repeat(Math.max(1, digits))}`);

/** What the page is about: the frame rate, or a load while that cannot be measured or was not chosen. */
export type Hero = "fps" | "gpu" | "cpu";
/** `hero` "fps" gives way to a load while there is no frame rate to come, and the graphics card to the processor where only that has a value
 * (`cpuOnly`): asked once, for the number and the line (Scene.tsx). */
export const heroOf = (hero: Hero, lack: RateLack | null, cpuOnly: boolean): Hero => hero === "fps" && lack !== "locked" && lack !== "none" ? hero : cpuOnly || hero === "cpu" ? "cpu" : "gpu";
/** `apart`: the words beside it stand elsewhere (on a phone during a call the people have their place). */
export function Number({ hero, apart }: { hero: Hero; apart?: boolean }): ReactNode {
  const rate = useRate(), gpu = useGraphics(), cpu = useProcessor(), load = hero === "gpu" ? gpu.load : cpu.load;
  if (hero !== "fps") return <div className="gm-number"><strong className="gm-mega" data-none={load === null || undefined}>{load ?? "–"}</strong>
    <div className="gm-beside"><span className="gm-unit">{unitText("%").trim()}</span>{!apart && <span className="gm-say">{hero === "gpu" ? t("Grafikkarte") : t("Prozessor")}</span>}</div></div>;
  return <div className="gm-number"><strong className="gm-mega" data-none={rate.fps === null || undefined}>{rate.fps ?? "–"}</strong>
    <div className="gm-beside"><span className="gm-unit">FPS</span>{!apart && (rate.low1 !== null ? <Low value={rate.low1} /> : rate.fps === null && <span className="gm-say" data-quiet="">{t("Wird gemessen …")}</span>)}</div></div>;
}

/** How wide each of them is at most (em), so that their line has its room before the first value came (stage.ts). */
export function smallWidths(values: readonly SmallValue[], note?: string): number[] {
  const em = emWidth(520, 16), widest: Record<SmallValue, () => string> = { low1: () => `${t("1 % Low")} 100`, low01: () => `${t("0,1 % Low")} 100`, frametime: () => `${t("Bildzeit")} 10,0 ms`, ping: () => `${t("Ping")} 100 ms` };
  return [...values.map((value) => widest[value]()), ...(note ? [note] : [])].map(em);
}
/** The chosen values that have no place of their own, below the game's name (picks.ts). */
export function SmallValues({ values, note }: { values: readonly SmallValue[]; /** One more line of words behind them. */ note?: string }) {
  const { low1, low01, frameTime } = useRate(), ping = useSnapshot((s) => s.network?.pingInternet == null ? null : Math.round(s.network.pingInternet));
  const text = (value: SmallValue): string | null => {
    switch (value) {
      case "low1": return low1 === null ? null : `${t("1 % Low")} ${low1}`;
      case "low01": return low01 === null ? null : `${t("0,1 % Low")} ${low01}`;
      case "frametime": return frameTime === null ? null : `${t("Bildzeit")} ${num(frameTime, 1)} ms`;
      case "ping": return `${t("Ping")} ${ping === null ? "–" : `${ping} ms`}`;
    }
  };
  const shown = values.flatMap((value) => { const said = text(value); return said ? [<span key={value}>{said}</span>] : []; });
  return shown.length || note ? <p className="gm-small">{shown}{note && <span>{note}</span>}</p> : null;
}

/* ---------------- graphics card, processor and memory ---------------- */

/** How the load shows beside its number on a device whose layout asks for more ("Hardware in der Gaming-Ansicht"). */
export type LoadLook = "bars" | "graph" | undefined;
export interface PartProps { onOpen?: (from: HTMLButtonElement) => void; look?: LoadLook; curve?: ReactNode; /** It is a row of its own: the number stands at its end, or below that of the second of two halves. */ flat?: "row" | "halves" }
/** `facts`: what stands below the number behind the temperature, the longest wording first; `said`: the same for a screen reader. What the PC does not
 * measure is left out. */
function Part({ name, icon, load, heat, facts = [], said, onOpen, look, curve, flat }: PartProps & { name: string; icon: ReactNode; load: number | null; heat?: { part: HotPart; value: number | null }; facts?: readonly string[]; said?: string }) {
  const warm = heat?.value ?? null, hot = useHot(heat?.part ?? "cpu", warm), spoken = [load === null ? "" : percent(load, 0), warm === null ? "" : saidTemperature(warm, hot), said].filter(Boolean).join(", ");
  const inside = <><h2>{icon}<span>{name}</span></h2>
    {load !== null && <div className="gm-value"><p className="gm-pair">{load}<i>{unitText("%").trim()}</i></p>{curve}</div>}
    {look === "bars" && load !== null && <span className="gm-bar" aria-hidden="true"><i style={{ transform: `scaleX(${load / 100})` }} /></span>}
    {/* (Empty beside parts that have some, so that all names and numbers stand on one line.) */}
    {(!flat || warm !== null || facts.length > 0) && <p className="gm-facts">{warm !== null && <Temperature part={heat!.part} value={warm} hot={hot} />}{facts.length > 0 && <FitLabel options={warm === null ? [...facts] : [...facts.map((one) => `· ${one}`), ""]} />}</p>}</>;
  return onOpen ? <button type="button" className="gm-part" data-flat={flat} aria-haspopup="dialog" aria-label={`${name}${spoken && `: ${spoken}`}. ${t("Details zeigen")}`} onClick={(event) => onOpen(event.currentTarget)}>{inside}</button> : <div className="gm-part" data-flat={flat}>{inside}</div>;
}
/** "8,5 von 12 GB", and shorter where that has no room, at last what is used alone. */
function usedOf(used: number | null, total: number | null, unit: string): string[] {
  if (used === null || total === null) return [];
  const digits = unit === "GB" ? 1 : 0, own = num(used, digits), all = withUnit(num(total, total % 1 ? digits : 0), unit);
  return [t("{used} von {total}", { used: own, total: all }), `${own} / ${all}`, withUnit(own, unit)];
}
export function GraphicsPart(props: PartProps) {
  const { load, temperature, used, total, unit } = useGraphics(), memory = usedOf(used, total, unit);
  return <Part {...props} name={t("Grafikkarte")} icon={<GpuIcon size={26} aria-hidden="true" />} load={load} heat={{ part: "gpu", value: temperature }} facts={memory} said={memory[0] && t("Speicher {memory}", { memory: memory[0] })} />;
}
export function ProcessorPart(props: PartProps) {
  const { load, temperature, clock } = useProcessor(), speed = clock === null ? undefined : `${num(clock, 1)} GHz`;
  return <Part {...props} name={t("Prozessor")} icon={<CpuIcon size={26} aria-hidden="true" />} load={load} heat={{ part: "cpu", value: temperature }} facts={speed ? [speed] : []} said={speed} />;
}
export function MemoryPart(props: PartProps) {
  const { load, used, total } = useMemoryUse(), memory = usedOf(used, total, t("GB"));
  return <Part {...props} name="RAM" icon={<RamIcon size={26} aria-hidden="true" />} load={load} facts={memory} said={memory[0]} />;
}
export type PcPart = "gpu" | "cpu" | "ram";
/** How wide a part's words get at most on this PC (em), so that its place never depends on a value: the facts with two digits of a temperature, the sign
 * of a hot part and as much memory as there is. */
export function partNeed(part: PcPart, total: number | null, unit: string): PartNeed {
  const fact = emWidth(600, 16), heat = fact("88 °C") + 1.25, memory = usedOf(total ?? 24, total ?? 24, unit), name = emWidth(650, 16)(part === "gpu" ? t("Grafikkarte") : part === "cpu" ? t("Prozessor") : "RAM");
  if (part === "ram") return { name, facts: fact(memory[0]) + .2, least: fact(memory[2]) + .2 };
  return { name, facts: heat + .55 + fact(`· ${part === "gpu" ? memory[0] : `${num(5.5, 1)} GHz`}`), least: part === "gpu" ? heat + .55 + fact(`· ${memory[2]}`) : heat };
}
export const pcParts: Record<PcPart, ComponentType<PartProps>> = { gpu: GraphicsPart, cpu: ProcessorPart, ram: MemoryPart };

/* ---------------- the people ---------------- */

/** Who shows where not all have room: who speaks is always among them, in the place of the last of the others. */
export function shownPeople(people: readonly DiscordVoiceMember[], places: number, speaking: readonly string[]): DiscordVoiceMember[] {
  if (people.length <= places) return [...people];
  const first = people.slice(0, places), hidden = people.slice(places).filter((m) => speaking.includes(m.user.id));
  for (let i = first.length - 1; i > 0 && hidden.length; i--) if (!speaking.includes(first[i].user.id)) first[i] = hidden.shift()!;
  return first;
}
/** All faces are one button: it opens the call. `own`: the person's own microphone and sound as their keys show them. */
export function People({ places, onOpen, own }: { places: number; onOpen?: (from: HTMLButtonElement) => void; own: { deaf: boolean; muted: boolean } }) {
  const { discord, discordSpeaking = [] } = useSnapshotOf("discord", "discordSpeaking"), self = discord?.user?.id, people = sortPeople(discord?.voice?.voice_states ?? [], self);
  const shown = shownPeople(people, places, discordSpeaking), more = people.length - shown.length, talking = people.filter((m) => discordSpeaking.includes(m.user.id)).map(memberName);
  const count = people.length === 1 ? t("Nur du") : t("{n} im Gespräch", { n: people.length }), label = [discord?.voice?.name || t("Gespräch"), count, talking.length > 0 && t("Spricht: {names}", { names: talking.join(", ") })].filter(Boolean).join(", ");
  const speaker = shown.findIndex((m) => discordSpeaking.includes(m.user.id));
  const inside = <>
    {shown.map((m, i) => <span key={m.user.id} className="gm-person" title={memberName(m)}><Face m={m} state={m.user.id === self ? { deaf: own.deaf, muted: own.muted || own.deaf } : undefined} />{i === speaker && <span className="gm-speaks">{memberName(m)}</span>}</span>)}
    {more > 0 && <span className="gm-person"><span className="dc-face dc-more">+{more}</span></span>}
  </>;
  return onOpen ? <button type="button" className="gm-people" aria-haspopup="dialog" aria-label={`${label}. ${t("Gespräch öffnen")}`} onClick={(event) => onOpen(event.currentTarget)}>{inside}</button> : <div className="gm-people" role="img" aria-label={label}>{inside}</div>;
}
/** The server's logo, the channel and since when, counted on the PC's clock. Its own part: only these few letters change every second. */
export function CallChip({ discord }: { discord: DiscordState }) {
  const since = Date.parse(discord.voice?.since ?? ""), [, tick] = useState(0);
  useEffect(() => { if (!(since > 0)) return; const timer = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(timer); }, [since]);
  const seconds = Math.max(0, Math.floor((hostNow() - since) / 1000)), two = (n: number) => String(n).padStart(2, "0"), hours = Math.floor(seconds / 3600);
  return <span className="gm-chip gm-call">{serverLogo(discord.voice?.guild?.icon, discord.voice?.guild?.name)}<strong>{discord.voice?.name || t("Gespräch")}</strong>{since > 0 && <small>{hours ? `${hours}:${two(Math.floor(seconds / 60) % 60)}` : Math.floor(seconds / 60)}:{two(seconds % 60)}</small>}</span>;
}

/* ---------------- the keys ---------------- */

export interface GameKey {
  id: string; icon: ComponentType<{ "aria-hidden"?: "true" }> | null; picture?: ReactNode; name: string; /** What it is about or how it stands, the longest wording first. */ line?: readonly string[];
  /** It needs its name on it (a voice channel), or a word below its symbol ("30 s"). Every other key is its symbol alone. */
  named?: boolean; cap?: string;
  /** "on": something runs or is switched on; "stop": it ends something; "rest": there is nothing to do; "wrong": it did not work. */
  tone?: "on" | "stop" | "rest" | "wrong"; pressed?: boolean; /** A right is missing: a tap says where to allow it. */ locked?: boolean; disabled?: boolean; busy?: boolean; /** It answers a tap right now. */ news?: boolean;
  /** The whole name for a screen reader, where the words on the key are not enough. */
  label?: string; opens?: boolean; /** How far something is (0 to 1). */ level?: number; tap: (event: MouseEvent<HTMLButtonElement>) => void;
}
/** The name of a voice channel that may need a second line. */
export const longName = (name: string) => name.length > 9;
export function KeyButton({ of: { icon: Icon, picture, name, line, named, cap, tone, pressed, locked, disabled, busy, label, opens, level, tap } }: { of: GameKey }) {
  const says = line?.filter(Boolean) ?? [], closed = locked && !says.includes(t("Nicht freigegeben")) && t("Nicht freigegeben"), spoken = [label ?? [name, says[0]].filter(Boolean).join(", "), closed].filter(Boolean).join(", ");
  return <button type="button" className="gm-key" data-tone={tone} data-named={named || undefined} data-locked={locked || undefined} aria-pressed={pressed} aria-disabled={locked || undefined} aria-busy={busy || undefined} aria-haspopup={opens ? "dialog" : undefined}
    aria-label={spoken} title={[name, says[0], closed].filter(Boolean).join(" · ")} disabled={disabled} onClick={tap} style={level === undefined ? undefined : { "--level": level } as CSSProperties} data-level={level === undefined ? undefined : ""}>
    {(picture || Icon) && <span className="gm-key-icon">{picture ?? (Icon && <Icon aria-hidden="true" />)}{locked && <LockKeyhole className="gm-lock" aria-hidden="true" />}</span>}
    {named ? <span className="gm-key-text"><strong data-long={longName(name) || undefined}>{name}</strong>{says.length > 0 && <small><FitLabel options={[...says, ""]} /></small>}</span> : cap && !picture && <small className="gm-key-cap">{cap}</small>}
  </button>;
}
/** All keys, in one row or two (stage.ts keyGrid), and below them in words what matters most right now (keyRow.ts keyNote); every key says its own to a screen reader. */
export function Keys({ keys }: { keys: readonly GameKey[] }) {
  const of = keyNote(keys);
  return <div className="gm-keys" role="group" aria-label={t("Tasten")} data-count={keys.length}>{keys.map((key) => <KeyButton key={key.id} of={key} />)}
    <p className="gm-keynote" data-tone={of?.tone} aria-hidden="true">{of && <><strong>{of.name}</strong><FitLabel options={[...of.line!.filter(Boolean), ""]} /></>}</p></div>;
}
/** A server's logo, where it is known; nothing else stands for it. */
export const serverLogo = (icon: string | null | undefined, name = "") => icon ? <img className="gm-logo" src={icon} alt={name} draggable={false} /> : undefined;

/* ---------------- without a game ---------------- */

/** Who of the friends plays a game right now, by its title. */
export const playing = (friends: readonly Friend[] | undefined, title: string) => { const key = titleKey(title); return key ? (friends ?? []).filter((f) => f.game && titleKey(f.game) === key) : []; };

export interface LastProps { game: Pick<LibraryEntry, "id" | "title" | "lastPlayed"> | null; /** The library was read and is empty, or is still being read. */ empty: boolean; hours?: number | null; starting: boolean; onStart?: () => void; /** Why it cannot start from here. */ refused?: string; onAdd?: () => void; onRefused?: () => void }
export function LastGame({ game, empty, hours, starting, onStart, refused, onAdd, onRefused }: LastProps) {
  const played = game && playedText(game.lastPlayed);
  if (!game) return <div className="gm-last" data-none=""><h1>{empty ? t("Keine Spiele gefunden") : t("Spiele werden gelesen …")}</h1>
    {empty && <><p>{t("Spiele von Steam, Epic und anderen erkennt EmberDeck von selbst.")}</p>{onAdd && <button type="button" className="gm-go" onClick={onAdd}><Plus aria-hidden="true" />{t("Spiel hinzufügen")}</button>}</>}</div>;
  return <div className="gm-last"><h1 title={game.title} data-long={game.title.length > 26 || undefined}>{game.title}</h1>
    <p>{played && hours ? t("{played}, insgesamt {n} Stunden", { played, n: num(hours) }) : played ?? t("Noch nicht gespielt")}</p>
    <button type="button" className="gm-go" data-refused={!onStart || undefined} aria-busy={starting || undefined} title={refused} onClick={onStart ?? onRefused}>{starting ? null : onStart ? <Play fill="currentColor" aria-hidden="true" /> : <LockKeyhole aria-hidden="true" />}{starting ? t("Startet …") : played ? t("Weiterspielen") : t("Spielen")}</button></div>;
}
/** The other games beside the last one: their covers, a friend's face on the one they play, and the way to all. */
export function Covers({ games, friends, starting, onStart, cover, onAll }: { games: readonly LibraryEntry[]; friends?: readonly Friend[]; starting: string; onStart: (game: LibraryEntry) => void; cover: (game: LibraryEntry) => ReactNode; onAll?: (from: HTMLButtonElement) => void }) {
  const said = (game: LibraryEntry) => (starting === game.id ? t("Startet …") : undefined);
  const note = (game: LibraryEntry) => { const who = playing(friends, game.title); return said(game) ?? (who.length === 1 ? t("{name} spielt", { name: who[0].name }) : who.length ? t("{n} Freunde spielen", { n: who.length }) : playedText(game.lastPlayed) ?? game.source); };
  return <Shelf games={games} cover={cover} said={said} friend={(game) => playing(friends, game.title)[0]} label={(game) => `${t("{title} starten", { title: game.title })}, ${note(game)}`} onPick={onStart}
    more="always" align="start" all={onAll && { label: t("Alle Spiele"), words: t("Alle Spiele"), open: onAll }} />;
}

