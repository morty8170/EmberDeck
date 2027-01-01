// The Standby page "Klassisch": on black always exactly one thing is huge, normally the time (standbyRules.ts). Small
// around it: the day or the time, the sky, the next appointment, what else waits, the way back and OLED protection. The PC
// (PanelStandby.tsx) and a phone or tablet (remote/DeviceStandby.tsx) give it what they know; what is unknown or not shared is
// not there. Drawn once a minute, every second only while a timer runs or the clock shows seconds. A tap on a line leads to its
// thing, a tap beside everything back.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Bot, CalendarDays, ChevronRight, Timer, X } from "lucide-react";
import { saidAt, timeParts } from "../clock/clockTime";
import { useClockTick } from "../clock/useClockTick";
import { useProfile } from "../DeckContext";
import { nameWidth } from "../evenRow";
import { hostNow } from "../hostClock";
import { locale, t } from "../i18n";
import "../locales/en-standby37";
import { nightDim } from "../shell/display";
import { textWidth } from "../textWidth";
import { appointmentLine, calmMs, minutesTo, settle, things, timerLastMs, type Appointment, type RunningTimer, type Shown, type Thing, type WaitingAgent } from "./standbyRules";
import type { StandbyNav } from "./standbyNav";
import { agentRow, Announce, appointmentWords, BackButton, countdown, moreSaid, MoreWords, Row, Sky, type News } from "./standbyParts";
import "./oneThing.css";

/** How an agent that waits is said and answered. `note` stands in place of the button. */
export interface AgentWay { says: string; label?: string; note?: string; press?: () => void }
export interface OneThingProps {
  timers: readonly RunningTimer[];
  /** null: no calendar is there, or none was read yet. `sure`: all of them answered, so that nothing means nothing. */
  events: readonly Appointment[] | null;
  sure: boolean;
  agents: readonly WaitingAgent[];
  way: (agent: WaitingAgent) => AgentWay;
  /** Newest first; what is new or urgent stands before everything else. */
  news: readonly News[];
  weather: boolean;
  seconds?: boolean;
  oled?: ReactNode;
  nav: StandbyNav;
}

/** After a finger left the screen nothing changes for so long yet: its tap must reach what it was meant for. */
const touchMs = 1000;
/** The opened list closes by itself: the page may stand there all night. */
const listMs = 30_000;

export function OneThing(props: OneThingProps) {
  const hour12 = useProfile().settings.clock24 === false;
  const [touched, touch] = useTouched();
  // Under a finger everything stays as it is.
  const held = useRef(props);
  useLayoutEffect(() => { if (!touched) held.current = props; });
  const { timers, events, sure, agents, way, news, weather, seconds, oled, nav } = touched ? held.current : props;
  const tick = useClockTick(seconds || timers.length ? "second" : "minute", undefined, hostNow), now = tick.getTime();
  const [open, setOpen] = useState(false);
  const list = things({ now, timers, events, agents }), thing = useCalm(list, touched);
  const calendar = nav.card(({ kind }) => kind === "calendar");
  const timerRow = (timer: RunningTimer): News => ({ key: `timer:${timer.id}`, icon: Timer, text: timer.name || t("Timer"), end: timer.end, press: nav.card(({ id }) => id === timer.id) });
  const rows: News[] = [
    ...news.filter(({ fresh }) => fresh),
    ...list.filter(({ key }) => key !== thing.key).flatMap((one): News[] => one.kind === "timer" ? [timerRow(one.timer)]
      // Below a timer stands the timer's own line, everywhere else the next appointment.
      : one.kind === "appointment" && thing.kind === "timer" ? [{ key: one.key, icon: CalendarDays, text: one.event.title || t("Termin"), at: one.event.start, press: calendar }] : []),
    ...agents.map((agent) => agentRow(agent, way(agent), now, hour12)).filter(({ key }) => key !== thing.key),
    ...timers.filter(({ end }) => end - now > timerLastMs).sort((a, b) => a.end - b.end).map(timerRow),
    ...news.filter(({ fresh }) => !fresh),
  ];
  const listed = open && rows.length > 1;
  useEffect(() => {
    if (!listed || touched) return;
    const timer = window.setTimeout(() => setOpen(false), listMs);
    return () => window.clearTimeout(timer);
  }, [listed, touched]);
  // A tap beside everything. One that began on something else is none, whatever stands there by now.
  const began = useRef(false), free = (target: EventTarget) => !(target instanceof Element && target.closest("button, .ot-row"));
  const onClick = ({ target }: MouseEvent) => { if (!began.current || !free(target)) return; if (listed) setOpen(false); else nav.back(); };
  const row = (one: News) => <Row row={one} now={now} hour12={hour12} />;
  return <section className="one-thing standby-tones" aria-label={t("Standby")} data-night={nightDim(tick, "standby") || undefined}
    onPointerDown={({ target }) => { began.current = free(target); touch(); }} onClick={onClick}
    onKeyDown={(event) => { if (event.key === "Escape" && listed) { event.stopPropagation(); setOpen(false); } }}>
    <div className="ot" data-list={listed || undefined}>
      <header className="ot-head">
        {thing.kind === "clock" && !listed ? <span>{tick.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</span> : <time className="ot-time">{saidAt(now, hour12)}</time>}
        {weather && <Sky now={now} hour12={hour12} />}
      </header>
      {listed ? <ul className="ot-list">{rows.map((one) => <li key={one.key}>{row(one)}</li>)}</ul> : <>
        <div key={thing.key} className="ot-big"><Big thing={thing} tick={tick} hour12={hour12} seconds={!!seconds} way={way} /></div>
        <Line thing={thing} line={appointmentLine(events, now, sure)} hour12={hour12} press={calendar} />
      </>}
      <footer className="ot-foot">
        {!listed && rows.length > 0 && row(rows[0])}
        {rows.length > 1 && <button type="button" className="ot-more" aria-expanded={listed} aria-label={listed ? undefined : moreSaid(rows.length - 1)} onClick={() => setOpen(!listed)}>{listed ? <><X aria-hidden="true" />{t("Schließen")}</>
          : <><MoreWords n={rows.length - 1} /><ChevronRight aria-hidden="true" /></>}</button>}
        <div className="ot-acts"><BackButton nav={nav} />{oled}</div>
      </footer>
    </div>
    <Announce rows={props.news} />
  </section>;
}

/** Whether a finger is on the page, or was a moment ago. */
export function useTouched(): [boolean, () => void] {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) return;
    let timer = 0;
    const down = () => window.clearTimeout(timer), left = () => { down(); timer = window.setTimeout(() => setTouched(false), touchMs); };
    const on = Object.entries({ pointerup: left, pointercancel: left, pointerdown: down });
    for (const [name, listen] of on) window.addEventListener(name, listen);
    return () => { down(); for (const [name, listen] of on) window.removeEventListener(name, listen); };
  }, [touched]);
  return [touched, () => setTouched(true)];
}

/** While the page has just opened its answers still come one after the other: what is due then stands there at once. */
const openMs = 2000;

/** The huge thing with its calm change (settle). What is over but still stands under a finger is drawn as it last was. */
function useCalm(list: Thing[], touched: boolean): Thing {
  const [shown, setShown] = useState<Shown>(() => ({ key: list[0].key, since: 0 }));
  const [opened] = useState(() => Date.now());
  const last = useRef(list[0]);
  const keys = list.map(({ key }) => key).join("\n");
  useEffect(() => {
    const look = () => setShown((was) => { const now = Date.now(), next = settle(was, keys.split("\n"), now, touched); return next !== was && now - opened < openMs ? { ...next, since: 0 } : next; });
    look();
    const timer = window.setTimeout(look, Math.min(calmMs, Math.max(0, shown.since + calmMs - Date.now())));
    return () => window.clearTimeout(timer);
  }, [keys, touched, shown.since, opened]);
  const thing = list.find(({ key }) => key === shown.key) ?? last.current;
  useLayoutEffect(() => { last.current = thing; });
  return thing;
}

const digits = "0123456789";
/** How wide a text is in em, in the letters of the huge thing. The widest digit counts for each, so its size is the same all day. */
function useWidths(): [(node: HTMLElement | null) => void, (text: string, weight: number) => number] {
  const [font, setFont] = useState("");
  const [box] = useState(() => (node: HTMLElement | null) => { if (node) setFont(getComputedStyle(node).fontFamily); });
  const em = (text: string, weight: number) => (font && textWidth(text, `${weight} 100px ${font}`) / 100) || nameWidth(text, 1);
  return [box, (text, weight) => {
    const widest = Math.max(...[...digits].map((digit) => em(digit, weight)));
    return text.split(/(\d)/).reduce((sum, part) => sum + (!part ? 0 : digits.includes(part) ? widest : em(part, weight)), 0);
  }];
}
/** How wide the words are on two lines, broken where they are narrowest. */
function broken(words: string, em: (text: string) => number): number {
  const all = words.split(" ");
  return Math.min(...all.slice(1).map((_, i) => Math.max(em(all.slice(0, i + 1).join(" ")), em(all.slice(i + 1).join(" ")))));
}
/** What stands behind the huge number – the unit, the seconds, AM – is as large as this part of it. */
const small = .3;

function Big({ thing, tick, hour12, seconds, way }: { thing: Thing; tick: Date; hour12: boolean; seconds: boolean; way: OneThingProps["way"] }) {
  const [box, em] = useWidths();
  const sized = (wide: number, upright = wide) => ({ "--wide": wide.toFixed(2), "--upright": upright.toFixed(2) } as CSSProperties);
  if (thing.kind === "clock") {
    const { hh, mm, ss, ampm } = timeParts(tick, undefined, hour12), after = [seconds && ss, ampm].filter(Boolean).join(" ");
    return <div ref={box} className="ot-clock" role="img" aria-label={saidAt(tick.getTime(), hour12)} style={sized(em("00:00", 400) + (after ? .1 + small * em(after, 500) : 0), em("00", 400))}>
      <span>{hh}</span><b>:</b><span>{mm}</span>{after && <small>{after}</small>}</div>;
  }
  if (thing.kind === "agent") {
    const { label, note, press } = way(thing.agent), words = t("{agent} wartet", { agent: thing.agent.name });
    return <div ref={box} className="ot-ask" role="status" style={sized(em(words, 700), broken(words, (part) => em(part, 700)))}><Bot aria-hidden="true" /><strong>{words}</strong>
      {label && press ? <button type="button" onClick={press}>{label}</button> : note && <p>{note}</p>}</div>;
  }
  const minutes = thing.kind === "appointment" ? t("Min") : "";
  const text = thing.kind === "appointment" ? String(Math.max(1, minutesTo(thing.event.start, tick.getTime()))) : countdown(thing.timer.end, tick.getTime());
  return <div ref={box} className="ot-count" role="timer" style={sized(em(text, 500) + (minutes ? .16 + small * em(minutes, 600) : 0))}>{text}{minutes && <small>{minutes}</small>}</div>;
}

/** The line below: what the count is about, else the next appointment. */
function Line({ thing, line, hour12, press }: { thing: Thing; line: ReturnType<typeof appointmentLine>; hour12: boolean; press?: () => void }) {
  const said = (at: number) => saidAt(at, hour12);
  if (thing.kind !== "timer" && thing.kind !== "appointment" && !line) return <div className="ot-line" />;
  const [when, what, more] = thing.kind === "timer" ? ["", thing.timer.name || t("Timer"), t("bis {time}", { time: said(thing.timer.end) })]
    : thing.kind === "appointment" ? ["", thing.event.title || t("Termin"), t("um {start}, bis {end}", { start: said(thing.event.start), end: said(thing.event.end) })]
      : appointmentWords(line!, said);
  const words = <>{when && <><time>{when}</time> </>}<strong title={what}>{what}</strong>{more && <> <span>{more}</span></>}</>;
  return press && thing.kind !== "timer" ? <button type="button" className="ot-line" onClick={press}>{words}</button> : <p className="ot-line">{words}</p>;
}
