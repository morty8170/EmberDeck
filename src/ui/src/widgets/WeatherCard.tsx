// The weather on its card, on the dashboard as on a phone or tablet: measures its own box and its fonts and draws the plan
// of weatherPlan.ts – the weather now, the coming hours and the days, as much as fits whole. Sizes stand inline: they are
// results, not rules. With the direct controls of a phone or tablet the whole card is the button that opens all hours and
// days (WeatherSheet); the dashboard keeps its title row, and what a card there has no room for is in its tooltip.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, type LucideIcon } from "lucide-react";
import { useProfile } from "../DeckContext";
import { cardTextScale } from "../featureHooks";
import { locale, t } from "../i18n";
import { hostRole } from "../transport";
import type { Weather } from "../types";
import { degrees, forecastHour, weatherAhead, weatherCondition, weatherStaleNotes, type AheadDay, type AheadHour } from "../weather";
import { levelZoom, useControlStyle } from "./direct/controlStyle";
import { InfoCover, InfoCue } from "./InfoCover";
import { infoNormalSize, WeatherSheet } from "./readOnlyDirectParts";
import { dashboardSizes, noteGap, planWeather, type CardBox, type DaysPlan, type Em, type HoursPlan, type NowPlan, type WeatherPlan, type WeatherTexts } from "./weatherPlan";
import "./weatherCard.css";

/** `card`: the height of the whole card on the dashboard, 0 on a phone or tablet; `text`: the person's text size alone.
 * `bar`: the dashboard's title row, if it is shown, with the title, its font size and the room beside it. */
interface Measured extends CardBox { corner: number; font: string; card: number; text: number; bar: HTMLElement | null; heading: string; headingSize: number; free: number }
/** The side of the media card's button over its weather side (weatherCard.css). */
const flipSize = 48;
/** The card's box, the person's text size and the font; null before the first measuring. The box is the card's own size on
 * every level of its body (remote/fitLevel.ts): a plan made for a smaller level's larger pixels would never fit the full
 * one again. */
function useBox(root: RefObject<HTMLElement | null>): Measured | null {
  const [box, setBox] = useState<Measured | null>(null);
  const read = () => {
    const el = root.current;
    if (!el) return;
    const style = getComputedStyle(el), zoom = levelZoom(el), frame = el.closest<HTMLElement>(".widget"), row = frame?.querySelector<HTMLElement>(":scope > .widget-title-bar");
    const bar = row?.offsetHeight ? row : null, title = bar?.querySelector<HTMLElement>(".widget-heading-text"), edge = bar ? parseFloat(getComputedStyle(bar).paddingLeft) : 0;
    const next: Measured = {
      width: Math.round(el.clientWidth * zoom), height: Math.round(el.clientHeight * zoom), scale: Number(style.getPropertyValue("--font-scale")) || 1,
      corner: el.parentElement?.querySelector(":scope > .media-flip") ? flipSize : 0, font: style.fontFamily,
      title: bar ? edge : undefined, card: hostRole() === "panel" ? (frame ?? el).clientHeight : 0, text: cardTextScale(el),
      bar, heading: title?.textContent ?? "", headingSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0, free: bar && title ? bar.clientWidth - edge - 14 - (title.offsetLeft - bar.offsetLeft + title.scrollWidth) : 0,
    };
    setBox((old) => old && (Object.keys(next) as (keyof Measured)[]).every((key) => old[key] === next[key]) ? old : next);
  };
  // After every drawing too: another text size or font changes no box.
  useLayoutEffect(read);
  useLayoutEffect(() => {
    if (!root.current || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(read);
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [root]);   // eslint-disable-line react-hooks/exhaustive-deps -- read uses only root
  return box && box.width > 0 && box.height > 0 ? box : null;
}

/** The weights the card writes with (weatherCard.css). */
const weights = { value: 600, text: 450 } as const;
let pen: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
/** Text widths in the card's own font. Every digit counts as "0", so the plan stays when 14:00 becomes 15:00. */
const emOf = (font: string): Em => (text, kind = "text") => {
  const shown = text.replace(/\d/g, "0"), key = `${weights[kind]} ${font} ${shown}`;
  let width = widths.get(key);
  if (width === undefined) {
    if (pen === undefined) pen = document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `${weights[kind]} 100px ${font}`;
    width = (pen ? pen.measureText(shown).width / 100 : [...shown].reduce((sum, ch) => sum + (/[:.,·|' il]/.test(ch) ? .28 : /[A-ZÄÖÜMmWw]/.test(ch) ? .74 : .56), 0)) * 1.02;
    if (widths.size > 400) widths.clear();
    widths.set(key, width);
  }
  return width;
};

/** A symbol of any size with a line that is neither hair-thin nor heavy. */
function Sky({ icon: Icon, size }: { icon: LucideIcon; size: number }) {
  return <Icon size={size} strokeWidth={Math.max(1.4, Math.min(3.4, .5 + size * .036)) * 24 / size} aria-hidden="true" />;
}

const dayName = (date: string, i: number) => i === 0 ? t("Heute") : new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: "short" });

export function WeatherCard({ weather, failed, at }: {
  weather: Weather;
  /** The last refresh failed: the weather is kept from before. */
  failed: boolean;
  /** The time at the weather's place (weather.ts placeTime). */
  at: string;
}) {
  const { settings } = useProfile(), hour12 = settings.clock24 === false, place = t(settings.weather.name);
  const root = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null);
  const direct = useControlStyle("weather", root, infoNormalSize.weather) === "direct";
  const [sheet, setSheet] = useState(false);
  // Loaded ahead, so a tap opens the sheet at once.
  useEffect(() => { if (direct) WeatherSheet.preload(); }, [direct]);
  const box = useBox(root);

  const { current } = weather.data, { hours, days } = weatherAhead(weather.data, at), today = days[0];
  const condition = weatherCondition(current.weather_code, current.is_day !== 0), notes = weatherStaleNotes(weather.updatedAt, failed, hour12);
  const texts: WeatherTexts = {
    temp: degrees(current.temperature_2m), label: t(condition.label), place, range: today ? { high: degrees(today.high), low: degrees(today.low) } : null,
    hours: hours.map((h) => ({ time: forecastHour(h.time, hour12), temp: degrees(h.temp), label: t(weatherCondition(h.code).label) })),
    days: days.map((d, i) => ({ name: dayName(d.date, i), low: degrees(d.low), high: degrees(d.high), label: t(weatherCondition(d.code).label) })),
    notes, source: t("Open-Meteo · CC BY 4.0"),
  };
  // Made again only when the card or what it says changes.
  const kept = useRef<{ box: Measured; key: string; plan: WeatherPlan; named: boolean; town: number } | null>(null), key = JSON.stringify(texts);
  if (box && (kept.current?.box !== box || kept.current.key !== key)) {
    const least = box.card ? dashboardSizes(box.width, box.card, box.scale, box.text) : undefined, em = emOf(box.font);
    // The dashboard's title row takes the place where it is large enough there, or where the card has no room for it. (It may
    // be the card's title already.)
    const named = !!least && box.free > 0 && box.heading.includes(place), town = least && place && !named ? Math.min(box.headingSize, box.free / em(place)) : 0;
    const plan = planWeather({ ...box, least }, least && (named || town >= least.label) ? { ...texts, place: "" } : texts, em);
    kept.current = { box, key, plan, named, town: town >= 12 * box.scale && !plan.now.lines.some((line) => line.key === "place") ? town : 0 };
  }
  const plan = box && kept.current ? kept.current.plan : null, town = plan ? kept.current!.town : 0;

  const source = t("Wetterdaten: Open-Meteo · CC BY 4.0"), now = `${texts.temp}, ${texts.label}`, old = weather.stale ? t(weather.stale) : notes[0];
  const said = (key: "place" | "label") => plan?.now.lines.some((line) => line.key === key), unsaid = direct ? "" : [kept.current?.named || town || said("place") ? "" : place, said("label") ? "" : texts.label].filter(Boolean).join(" · ");
  // The source stays named on every card size: as tooltip and for screen readers.
  return <div ref={root} className="wx" title={source} data-hours={plan?.hours?.count} data-days={plan?.days?.count}>
    {plan && <div className="wx-plan" data-alone={plan.columns.length === 1 && plan.columns[0].zones.length === 1 || undefined} style={{ padding: `${plan.top}px ${plan.x}px ${plan.y}px`, "--wx-x": `${plan.x}px`, "--wx-y": `${plan.y}px` } as CSSProperties}>
      <div className="wx-columns" style={{ gap: plan.between, "--wx-between": `${plan.between}px` } as CSSProperties}>
        {plan.columns.map(({ zones, width, gap }) => <div key={zones.join()} className="wx-column" style={{ width, gap, "--wx-gap": `${gap}px` } as CSSProperties}>
          {zones.map((zone) => zone === "now" ? <Now key={zone} plan={plan.now} texts={texts} icon={condition.icon} old={old} tip={direct ? undefined : [place, texts.label].filter(Boolean).join(" · ")} />
            : zone === "hours" ? <Hours key={zone} plan={plan.hours!} width={width} hours={hours} texts={texts} />
            : <Days key={zone} plan={plan.days!} days={days} texts={texts} now={current.temperature_2m} />)}
        </div>)}
      </div>
      {plan.foot && <div className="wx-last" style={{ marginTop: plan.foot.gap, columnGap: plan.foot.size * noteGap }}>
        <small className="wx-foot" data-note={plan.foot.note || undefined} role={plan.foot.note ? "status" : undefined} aria-hidden={plan.foot.note ? undefined : true}
          title={plan.foot.note ? old : undefined} style={{ fontSize: plan.foot.size }}>{plan.foot.text}</small>
        {plan.foot.source > 0 && <small className="wx-foot" aria-hidden="true" style={{ fontSize: plan.foot.source }}>{texts.source}</small>}
      </div>}
      {direct && plan.cue && <InfoCue />}
    </div>}
    {town > 0 && box!.bar && createPortal(<span className="wx-town" style={{ fontSize: town }}>{place}</span>, box!.bar)}
    <p className="sr-only">{source}</p>
    {plan && unsaid && <p className="sr-only">{unsaid}</p>}
    {direct && <InfoCover ref={opener} name={`${place ? `${place}: ` : ""}${now} – ${t("Wetter: Stunden und nächste Tage")}`} onOpen={() => setSheet((open) => !open)} />}
    {direct && sheet && <WeatherSheet weather={weather} place={place} at={at} hour12={hour12} staleNote={notes[0] ?? null} returnFocus={opener} onClose={() => setSheet(false)} />}
  </div>;
}

const Arrow = ({ up }: { up: boolean }) => up ? <ArrowUp strokeWidth={2.4} aria-hidden="true" /> : <ArrowDown strokeWidth={2.4} aria-hidden="true" />;

/** `old`: why the weather is not current, as the note's tooltip; `tip`: place and condition, as the one of the rest. */
function Now({ plan, texts, icon, old, tip }: { plan: NowPlan; texts: WeatherTexts; icon: LucideIcon; old?: string; tip?: string }) {
  const { range } = texts;
  return <div className="wx-now" data-column={plan.column || undefined} data-beside={plan.beside || undefined} title={tip} style={{ gap: plan.gap }}>
    <div className="wx-main" style={{ gap: plan.near }}>
      <Sky icon={icon} size={plan.icon} />
      <strong style={{ fontSize: plan.temp }}>{texts.temp}</strong>
    </div>
    {plan.lines.length > 0 && <div className="wx-texts">{plan.lines.map(({ key, text, size }, i) =>
      <span key={i} className={`wx-${key}`} role={key === "note" ? "status" : undefined} title={key === "note" ? old : undefined} style={{ fontSize: size }}>
        {key === "range" ? <><span><Arrow up />{range!.high}</span><span><Arrow up={false} />{range!.low}</span></> : key === "high" || key === "low" ? <><Arrow up={key === "high"} />{text}</> : text}
      </span>)}</div>}
  </div>;
}

function Hours({ plan, width, hours, texts }: { plan: HoursPlan; width: number; hours: readonly AheadHour[]; texts: WeatherTexts }) {
  const shown = hours.slice(0, plan.count);
  if (plan.form === "rows") {
    // The symbol after the time as in the days' rows, before the condition in words; in a narrow card in the middle.
    const roomy = plan.icon > 0 && width - plan.name - plan.icon - plan.value > plan.temp * 3;
    const grid = roomy ? `${plan.name}px ${plan.icon}px ${plan.label ? `${plan.label}px ` : ""}minmax(${plan.value}px, 1fr)` : `${plan.name}px minmax(0, 1fr) ${plan.value}px`;
    return <ul className="wx-rows" style={{ height: plan.height }}>{shown.map((hour, i) => <li key={hour.time} className="wx-hour-row" style={{ height: plan.cell, columnGap: roomy ? plan.gap : 0, gridTemplateColumns: grid, fontSize: plan.time }}>
      <span>{texts.hours[i].time}</span>
      {plan.icon > 0 && <Sky icon={weatherCondition(hour.code, hour.day).icon} size={plan.icon} />}
      {plan.label > 0 && <span className="wx-dim" style={{ fontSize: plan.small }}>{texts.hours[i].label}</span>}
      <strong style={{ fontSize: plan.temp }}>{texts.hours[i].temp}</strong>
    </li>)}</ul>;
  }
  const line = plan.temp * 1.2, rise = plan.curve * .6, temps = shown.map((h) => h.temp), low = Math.min(...temps), span = Math.max(4, Math.max(...temps) - low), idle = (span - (Math.max(...temps) - low)) / 2;
  // How far a temperature stands below the top of its room; a change of a degree or two stays a gentle slope.
  const down = (temp: number) => plan.curve ? (1 - (temp - low + idle) / span) * rise : 0;
  return <div className="wx-hours" style={{ height: plan.height }}>
    <ul>{shown.map((hour, i) => <li key={hour.time} className="wx-hour" style={{ width: plan.cell }}>
      <span style={{ fontSize: plan.time }}>{texts.hours[i].time}</span>
      {plan.icon > 0 && <span className="wx-sky" style={{ margin: `${plan.gap}px 0` }}><Sky icon={weatherCondition(hour.code, hour.day).icon} size={plan.icon} /></span>}
      <strong style={{ fontSize: plan.temp, height: line, marginTop: down(hour.temp) + (plan.icon ? 0 : plan.gap) }}>{texts.hours[i].temp}</strong>
    </li>)}</ul>
    {plan.curve > 0 && <Curve width={width} height={line + plan.curve} points={shown.map((hour, i) => ({ x: plan.cell / 2 + i * (width - plan.cell) / (shown.length - 1), y: down(hour.temp) + line + plan.curve * .1 }))} />}
  </div>;
}

/** The line through the hours' temperatures, below their numbers. */
function Curve({ width, height, points }: { width: number; height: number; points: readonly { x: number; y: number }[] }) {
  const id = useId(), last = points.length - 1, slope = (i: number) => (points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x);
  // Never over- or undershoots the hours it runs through: level at every high and low point.
  const lean = points.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === last) return slope(last - 1);
    const a = slope(i - 1), b = slope(i);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  });
  const path = points.slice(1).reduce((d, p, i) => { const from = points[i], third = (p.x - from.x) / 3; return `${d}C${from.x + third} ${from.y + lean[i] * third} ${p.x - third} ${p.y - lean[i + 1] * third} ${p.x} ${p.y}`; }, `M${points[0].x} ${points[0].y}`);
  return <svg className="wx-curve" viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".3" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
    <path d={`${path}V${height}H${points[0].x}Z`} fill={`url(#${id})`} />
    <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" />
  </svg>;
}

/** The least length of today's span for the mark of the temperature now, in text sizes: a shorter one it would hide. */
const markFrom = 2.3;
function Days({ plan, days, texts, now }: { plan: DaysPlan; days: readonly AheadDay[]; texts: WeatherTexts; now: number }) {
  const shown = days.slice(plan.from, plan.from + plan.count), low = Math.min(...shown.map((d) => d.low)), span = Math.max(1, Math.max(...shown.map((d) => d.high)) - low);
  if (plan.form === "line") return <ul className="wx-line" style={{ height: plan.height, fontSize: plan.text }}>{shown.map((day, i) => {
    const words = texts.days[plan.from + i];
    return <li key={day.date} className="wx-day" style={{ columnGap: plan.gap }}><span className="wx-day-name">{words.name}</span><span className="wx-day-low">{words.low}</span><strong>{words.high}</strong></li>;
  })}</ul>;
  const at = (temp: number) => `${Math.max(0, Math.min(1, (temp - low) / span)) * 100}%`;
  const grid = [`${plan.name}px`, ...(plan.icon ? [`${plan.icon}px`] : []), ...(plan.label ? [`${plan.label}px`] : []), ...(plan.bar ? [`${plan.temp}px`, "minmax(0, 1fr)"] : [`minmax(${plan.temp}px, 1fr)`]), `${plan.temp}px`].join(" ");
  return <ul className="wx-rows" style={{ height: plan.height, fontSize: plan.text }}>{shown.map((day, i) => {
    const words = texts.days[plan.from + i], { icon } = weatherCondition(day.code), today = plan.from + i === 0;
    return <li key={day.date} className="wx-day" style={{ height: plan.row, columnGap: plan.gap, gridTemplateColumns: grid }}>
      <span className="wx-day-name">{words.name}</span>
      {plan.icon > 0 && <Sky icon={icon} size={plan.icon} />}
      {plan.label > 0 && <span className="wx-dim" style={{ fontSize: plan.small }}>{words.label}</span>}
      <span className="wx-day-low">{words.low}</span>
      {plan.bar > 0 && <span className="wx-bar" aria-hidden="true"><i style={{ left: at(day.low), right: `calc(100% - ${at(day.high)})` }} />{today && (day.high - day.low) / span * plan.bar >= plan.text * markFrom && <b style={{ left: at(now) }} />}</span>}
      <strong>{words.high}</strong>
    </li>;
  })}</ul>;
}
