// What every Standby place shares, so that the same thing looks and reads the same everywhere: a line of what waits, the way
// back, the sky, the words for an appointment, and the night's ember tones (standbyParts.css). Used by the page "Klassisch"
// (OneThing.tsx), over the other templates (StandbyFoot in PanelStandby.tsx) and by the clock screen saver of a phone or tablet
// (remote/SaverPanel.tsx).
import { Bot, Headphones, Pause, Play, type LucideIcon } from "lucide-react";
import { saidAt } from "../clock/clockTime";
import { language, t } from "../i18n";
import "../locales/en-standby37";
import { modeIcons } from "../shell/panels";
import { clock } from "../SleepTimer";
import { modeLabels, type Snapshot } from "../types";
import { useWeather } from "../useWeather";
import { degrees, forecastHour, placeTime, weatherCondition } from "../weather";
import type { AgentWay } from "./OneThing";
import { skyAhead, waitsLong, type AppointmentLine, type WaitingAgent } from "./standbyRules";
import type { StandbyNav } from "./standbyNav";
import "./standbyParts.css";

/** One line of what else there is. `end`: a running timer's; `play`: the button of the music. `fresh`: it stands first and highlighted, a
 * new one for a moment (freshNews.ts), an urgent one until it is read or gone; then `said` is its text and `act` a button of its own.
 * `hold`: the mouse or the keyboard is on it. */
export interface News {
  key: string; icon: LucideIcon; text: string; sub?: string; cover?: string; coverName?: string; at?: number; end?: number; ask?: boolean;
  press?: () => void; play?: { playing: boolean; toggle: () => void };
  fresh?: "new" | "urgent"; said?: string; act?: { label: string; run: () => void }; hold?: (on: boolean) => void;
}

/** m:ss until a moment; 0:00 once it is over. */
export const countdown = (end: number, now: number) => clock(Math.max(0, Math.ceil((end - now) / 1000)));

const inMinutes = (minutes: number) => minutes >= 720 ? "" : minutes === 1 ? t("in 1 Minute") : minutes < 60 ? t("in {n} Minuten", { n: minutes })
  : minutes % 60 ? t("in {h} Std. {m} Min.", { h: Math.floor(minutes / 60), m: minutes % 60 }) : t("in {h} Std.", { h: minutes / 60 });
/** An appointment in words: when, what, and quieter how far away it is. */
export function appointmentWords(line: AppointmentLine, said: (at: number) => string): [when: string, what: string, more: string] {
  if (line.kind === "free") return ["", line.evening ? t("Heute nichts mehr") : t("Heute frei"), line.next ? `${t("Morgen")} ${said(line.next.start)} ${line.next.title || t("Termin")}` : ""];
  const { title, start, end } = line.event, what = title || t("Termin");
  return line.kind !== "next" ? (line.kind === "now" ? [t("Jetzt"), what, t("bis {time}", { time: said(end) })] : [t("Heute"), what, ""])
    : line.day ? [`${t("Morgen")} ${said(start)}`, what, ""] : [said(start), what, inMinutes(line.minutes)];
}

/** The warm line of an agent that waits; after its ten minutes as the huge thing it says since when, where that is known. */
export function agentRow(agent: WaitingAgent, { says, press }: AgentWay, now: number, hour12: boolean): News {
  const long = agent.since !== undefined && waitsLong(agent, now);
  return { key: `agent:${agent.name}`, icon: Bot, ask: true, press, ...(long ? { text: t("{agent} wartet seit {time}", { agent: agent.name, time: saidAt(agent.since!, hour12) }) } : { text: says, at: agent.since }) };
}

/** The call the user is in, and its server where the PC knows it. */
export const callNow = ({ discord }: Snapshot) => discord?.ready && discord.voice?.id ? { name: discord.voice.name ?? "", server: discord.voice.guild?.name, icon: discord.voice.guild?.icon ?? undefined } : null;
/** Its line, with the server's own logo; without one it is a headset, never Discord's sign in the server's place. */
export const callRow = ({ name, server, icon }: NonNullable<ReturnType<typeof callNow>>, nav: StandbyNav): News =>
  ({ key: "call", icon: Headphones, text: t("Im Gespräch"), sub: name || server || undefined, cover: icon, coverName: server, press: () => nav.go("discord") });

export function Row({ row, now, hour12 }: { row: News; now: number; hour12: boolean }) {
  const { icon: Icon, text, sub, cover, coverName = "", at, end, ask, press, play, fresh, said, act, hold } = row;
  const words = <>{cover ? <img src={cover} alt={coverName} draggable={false} /> : <Icon aria-hidden="true" />}
    {fresh ? <span className="ot-news">{fresh === "urgent" && <><em>{t("Wichtig")}</em> </>}<strong dir="auto">{text}</strong>{said && <> <span dir="auto">{said}</span></>}</span>
      : <strong title={text}>{text}{sub && <small>{sub}</small>}</strong>}
    {end !== undefined ? <span className="ot-run">{countdown(end, now)}</span> : at !== undefined && fresh !== "new" && <time>{saidAt(at, hour12)}</time>}</>;
  return <div className="ot-row" data-ask={ask || undefined} data-fresh={fresh} {...(hold && {
    // A finger "enters" on every tap: only a mouse holds.
    onPointerEnter: ({ pointerType }: { pointerType: string }) => { if (pointerType === "mouse") hold(true); }, onPointerLeave: () => hold(false), onFocus: () => hold(true), onBlur: () => hold(false) })}>
    {press ? <button type="button" onClick={press}>{words}</button> : <div>{words}</div>}
    {act && <button type="button" className="ot-do" onClick={act.run}>{act.label}</button>}
    {play && <button type="button" className="ot-play" aria-label={play.playing ? t("Pause") : t("Wiedergabe")} onClick={play.toggle}>{play.playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>}
  </div>;
}

/** A new message for a screen reader, in the place of the banner's own announcement. */
export function Announce({ rows }: { rows: readonly News[] }) {
  const one = rows.find(({ fresh }) => fresh);
  return <p className="sr-only" role="status">{one && [one.text, one.said].filter(Boolean).join(". ")}</p>;
}

/** How many more there are. */
export const moreSaid = (n: number) => (n === 1 ? t("1 weiteres") : t("{n} weitere", { n }));
/** In words or, where the letters are large for the screen, as a number; the button itself is named moreSaid. */
export const MoreWords = ({ n }: { n: number }) => <><span className="ot-many">{moreSaid(n)}</span><span className="ot-few">+{n}</span></>;

export function BackButton({ nav }: { nav: StandbyNav }) {
  const Icon = modeIcons[nav.before];
  return <button type="button" className="ot-button" onClick={nav.back}><Icon aria-hidden="true" />{t("Zurück zu {view}", { view: modeLabels[nav.before] })}</button>;
}

/** The sky at the weather's place and what it does next. Not once the PC cannot renew it: here is no room to say how old it is. */
export function Sky({ now, hour12 }: { now: number; hour12: boolean }) {
  const { weather, state, expired } = useWeather();
  if (!weather || expired || state === "failed") return null;
  const { data } = weather, { weather_code: code, is_day: day, temperature_2m: warm } = data.current, at = placeTime(data, now), next = skyAhead(data, at);
  const { icon: Icon, label } = weatherCondition(code, day !== 0);
  const hour = (time: string) => hour12 || language() === "en" ? forecastHour(time, hour12) : t("{n} Uhr", { n: Number(time.slice(11, 13)) });
  const says = !next ? "" : next.kind === "now" ? t(label) : next.kind === "high" ? (next.day ? t("Morgen bis {degrees}", { degrees: degrees(next.value) }) : t("Heute bis {degrees}", { degrees: degrees(next.value) }))
    : next.kind === "rain" ? t("Ab {hour} Regen", { hour: hour(next.hour) }) : next.kind === "snow" ? t("Ab {hour} Schnee", { hour: hour(next.hour) }) : t("Ab {hour} Gewitter", { hour: hour(next.hour) });
  return <span className="ot-sky" title={t(label)}><Icon role="img" aria-label={t(label)} />{degrees(warm)}{says && <span>{says}</span>}</span>;
}
