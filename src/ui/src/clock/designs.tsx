// The clock designs beside digital and analog (clock/ClockFace.tsx loads this module when one is first shown): Flip,
// word clock, retro LED, LCD, dot matrix, minimal, outline, stacked, rings, binary, day arc and world clock. Each is a
// size container (`clock-face`, designs.css) and one image for screen readers named with the whole time and date.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Sunrise, Sunset } from "lucide-react";
import { useDeckActions, useProfile } from "../DeckContext";
import { locale, t } from "../i18n";
import { usableWeather } from "../weather";
import { useWidgetArgs } from "../widgetContext";
import type { Weather } from "../types";
import type { ClockDesignSpec, ClockOptions } from "./clockConfig";
import { FitLabel } from "../FitLabel";
import { calendarWeek, dateSteps, dateText, offsetText, timeParts, timeText, worldPlaces, zoneName, type TimeParts } from "./clockTime";
import { behind, digitForms, even, faceSteps, flatCard, halfSize, largest, planFace, planWorld, ringText, sentenceShapes, smallestText, smallSize, splitLines, type DigitForms, type FaceCandidate, type FacePlan, type FaceText } from "./facePlan";
import { emOf, placeOf, Planned, PlannedDigits, saidTime, towerOf, useFaceBox, usePlan, type MeasuredBox } from "./useFacePlan";
import { arcPoint, binaryColumns, matrixDigits, segmentNames, sevenSegments, sunFromWeather, type SunState } from "./clockMath";
import { litCells, minuteDots, sentence, wordGrid, wordsFor } from "./wordClock";
import { faceLook } from "./faceLook";
import { useClockTick } from "./useClockTick";
import { zoneOffset } from "../featureConfig";
import "./designs.css";

/** `box`: the card of a phone or tablet the face plans itself for (facePlan.ts); null = the stylesheet's sizes. */
interface BodyProps { o: ClockOptions; now: Date; p: TimeParts; date: string; thumb: boolean; box: MeasuredBox | null }

/** True from the second render on: digits that change roll in, the first ones simply stand there. */
function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => { setSettled(true); }, []);
  return settled;
}

/** The place line above a face ("Tokyo +8 h"), like the digital clock's. */
function ZoneLine({ o, now }: { o: ClockOptions; now: Date }) {
  const label = zoneName(o.zone, o.zoneLabel);
  if (!label) return null;
  const offset = zoneOffset(o.zone, now);
  return <span className="cf-zone">{label}{offset && <small>{offset}</small>}</span>;
}
const DateLine = ({ date }: { date: string }) => (date ? <span className="cf-date">{date}</span> : null);

/* ---------------- planned for a card (phone, tablet) ---------------- */
const shows = (plan: FacePlan | null, extra: "seconds" | "ampm") => !plan || plan.name.includes(extra);
/** The attributes of a time that may stand as hours above minutes (clock.css face-tower). */
const towered = (name: string, plan: FacePlan | null) => { const tower = towerOf(plan?.name); return { className: `cf-main ${name}${tower === undefined ? "" : " face-tower"}`, "data-tower": tower }; };
/** Two digits: one part of a planned time, which can stand above the other two. */
const Pair = ({ planned, children }: { planned: boolean; children: ReactNode }) => (planned ? <span className="face-pair">{children}</span> : children);
const sized = (name: string, plan: FacePlan | null) => (plan ? { [name]: `${plan.unit}px` } as CSSProperties : undefined);

/** Digits that roll in when they change (with motion), each keyed by its place and value. */
function Rolling({ text, settled, className }: { text: string; settled: boolean; className?: string }) {
  return <span className={className}>{[...text].map((ch, i) => <span key={`${i}${ch}`} className={settled ? "cf-roll" : undefined}>{ch}</span>)}</span>;
}

/* ---------------- Flip ---------------- */
/** One card of the split-flap clock. On a new value its upper flap falls and shows the new value's lower half: the
 * flip always animates, also with "Bewegung reduzieren" (owner decision, DESIGN_SYSTEM.md). `corner`: AM/PM on the card. */
function FlipCard({ value, small = false, corner }: { value: string; small?: boolean; corner?: string }) {
  const [state, setState] = useState({ current: value, previous: value, turn: 0 });
  if (state.current !== value) setState({ current: value, previous: state.current, turn: state.turn + 1 });
  const { current, previous, turn } = state, label = corner && <i className="flip-corner">{corner}</i>;
  return <span className={`flip-card${small ? " small" : ""}`}>
    <span className="flip-half top"><span>{current}</span>{label}</span>
    <span className="flip-half bottom"><span>{turn ? previous : current}</span></span>
    {turn > 0 && <span key={turn} className="flip-flaps">
      <span className="flip-flap top"><span>{previous}</span>{label}</span>
      <span className="flip-flap bottom"><span>{current}</span></span>
    </span>}
  </span>;
}
function Flip({ o, now, p, date, box }: BodyProps) {
  const draw = (plan: FacePlan | null) => {
    const seconds = o.seconds && shows(plan, "seconds"), ampm = shows(plan, "ampm") ? p.ampm : undefined, corner = plan?.name.includes("corner");
    const extras = <>{seconds && <FlipCard value={p.ss} small />}{ampm && !corner && <span className="flip-ampm">{ampm}</span>}</>;
    return <div {...towered("flip-row", plan)} data-seconds={o.seconds || undefined} style={sized("--flip-h", plan)}>
      <FlipCard value={p.hh} corner={corner ? ampm : undefined} />
      <FlipCard value={p.mm} />
      {plan ? (seconds || ampm && !corner) && <span className="flip-extra face-extra">{extras}</span> : extras}
    </div>;
  };
  return <PlannedDigits o={o} now={now} box={box} draw={draw} fallback={<><ZoneLine o={o} now={now} />{draw(null)}<DateLine date={date} /></>}
    digits={(em) => ({ row: { w: 2.26, h: 1.04 }, tower: { w: 1.08, h: 2.14 }, tall: .54, seconds: (u) => .72 * u, ampm: (u) => .1 * u + smallSize(u, .27) * (em("AM", "strong") + .74), extra: .66, corner: 60 })} />;
}

/* ---------------- word clock ---------------- */
/** The dots for the minutes between the five-minute steps. */
const MinuteDots = ({ minute, size }: { minute: number; size?: number }) =>
  <div className="words-dots" style={size ? { gap: size * .9 } : undefined}>{[1, 2, 3, 4].map((i) => <i key={i} className={i <= minuteDots(minute) ? "on" : undefined} style={size ? { width: size, height: size } : undefined} />)}</div>;
function Words({ o, now, p, date, box }: BodyProps) {
  const grid = wordGrid(o.words);
  const keys = wordsFor(p.h24, p.m, o.words, o.wordRegional);
  const lit = litCells(grid, keys);
  const columns = grid.rows[0].length, text = sentence(grid, keys);
  const letters = (size?: CSSProperties) => <div className="cf-main words-grid" style={{ "--cols": columns, "--rows": grid.rows.length, ...size } as CSSProperties} lang={o.words}>
    {grid.rows.map((row, r) => [...row].map((letter, c) => <span key={`${r}-${c}`} className={lit.has(r * columns + c) ? "on" : undefined}>{letter}</span>))}
  </div>;
  // "DREIVIERTEL" is too long a word for the smallest cards, "DREI VIERTEL" says the same.
  const said = text.replace("DREIVIERTEL", "DREI VIERTEL"), dates = dateSteps(now, o), place = placeOf(o, now);
  const plan = usePlan(box, JSON.stringify([said, place.key, dates, o.wordDots]), (card) => {
    const em = emOf(card, { weight: 750, spacing: .01 }), shapes = sentenceShapes(said.split(" ").map((word) => em(word, "digits")), em(" ", "digits"));
    // The letters of the grid from 15.5 px on, in squares where the card is high enough, larger ones also closer together; a
    // card too small or too flat for them shows the lit words alone, as large as it allows. The minutes' dots come last; on
    // a flat card nothing beside the words makes them much smaller.
    const best = planFace(card, faceSteps({ hour12: false, seconds: o.wordDots }, place.on(card, em), dates, ({ part, seconds }) => {
      const texts: FaceText[] = seconds ? [{ key: "dots", lines: [""], size: .8, wide: 3 }] : [];
      return [...[1.55, 1.3].map((row) => ({ name: `grid ${row}`, block: even(columns * 1.55, grid.rows.length * row), min: row > 1.3 ? 15.5 : 18, write: .4, value: row > 1.3 ? 10.5 : 10, texts })),
        ...shapes.map(({ lines, w }) => ({ name: `sentence ${lines}`, block: even(w, lines * 1.06), bleed: .12, min: part === "time" || part === "place" ? smallestText : part === "whole" ? 16 : card.height < flatCard ? 15.5 : 14, max: 64, write: .8, value: 1, texts }))];
    }), em);
    const shape = best && shapes.find(({ lines }) => best.name === `sentence ${lines}`);
    return best && { ...best, width: shape ? Math.ceil(shape.w * best.unit) + 1 : 0 };
  });
  if (plan) return <Planned plan={plan} nodes={{ dots: <MinuteDots minute={p.m} size={Math.max(5, plan.text * .42)} /> }}>
    {plan.width ? <span className="cf-main words-sentence" lang={o.words} style={{ display: "block", width: plan.width, fontSize: plan.unit }}>{said}</span>
      : letters({ ...sized("--fs", plan), gridAutoRows: `${plan.unit * Number(plan.name.slice(5))}px` })}
  </Planned>;
  return <>
    {letters()}
    {/* Where twelve letters a row would be smaller than 12 px, the lit words alone (designs.css). */}
    <span className="cf-main words-sentence" lang={o.words}>{text}</span>
    {o.wordDots && <MinuteDots minute={p.m} />}
    <DateLine date={date} />
  </>;
}

/* ---------------- seven segments (LED, LCD) ---------------- */
const W = 60, H = 108;
function segmentPoints(name: string, thick: number, gap: number): string {
  const hseg = (x1: number, x2: number, y: number) => [[x1, y], [x1 + thick / 2, y - thick / 2], [x2 - thick / 2, y - thick / 2], [x2, y], [x2 - thick / 2, y + thick / 2], [x1 + thick / 2, y + thick / 2]];
  const vseg = (y1: number, y2: number, x: number) => [[x, y1], [x + thick / 2, y1 + thick / 2], [x + thick / 2, y2 - thick / 2], [x, y2], [x - thick / 2, y2 - thick / 2], [x - thick / 2, y1 + thick / 2]];
  const h = thick / 2, x1 = h + gap, x2 = W - h - gap;
  const pts = { a: hseg(x1, x2, h), g: hseg(x1, x2, H / 2), d: hseg(x1, x2, H - h),
    f: vseg(h + gap, H / 2 - gap, h), b: vseg(h + gap, H / 2 - gap, W - h), e: vseg(H / 2 + gap, H - h - gap, h), c: vseg(H / 2 + gap, H - h - gap, W - h) }[name]!;
  return pts.map(([x, y]) => `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`).join(" ");
}
const shapes = { led: { thick: 11, gap: 1.8 }, lcd: { thick: 8, gap: 1.6 } } as const;
const segmentCache = new Map<string, string>();
const points = (kind: keyof typeof shapes, name: string) => {
  const key = kind + name;
  if (!segmentCache.has(key)) segmentCache.set(key, segmentPoints(name, shapes[kind].thick, shapes[kind].gap));
  return segmentCache.get(key)!;
};
function Segments({ ch, kind, className = "" }: { ch: string; kind: keyof typeof shapes; className?: string }) {
  const on = sevenSegments[ch] ?? "";
  return <svg className={`seg ${className}`} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
    {segmentNames.map((name) => <polygon key={name} className={on.includes(name) ? "on" : "off"} points={points(kind, name)} />)}
  </svg>;
}
const Colon = ({ className = "seg-colon" }: { className?: string }) =>
  <svg className={className} viewBox="0 0 16 108" aria-hidden="true"><rect className="on" x="3" y="30" width="10" height="10" rx="2" /><rect className="on" x="3" y="68" width="10" height="10" rx="2" /></svg>;
const digitsOf = (hh: string) => hh.padStart(2, " ");

/** Seconds and AM/PM share the place after the time, one above the other: together they are as wide as one of them. `gap`: before them. */
const sideForms = (row: number, tower: DigitForms["tower"], gap: number, seconds: number, half: number): DigitForms =>
  ({ row: { w: row, h: 1 }, tower, tall: 1, seconds: (u) => (gap + seconds) * u, ampm: (u) => gap * u + smallSize(u, .24) * (half + .1), shared: true, extra: tower.h - 2 + .46 });
function Led({ o, now, p, date, box }: BodyProps) {
  const hh = digitsOf(p.hh);
  const draw = (plan: FacePlan | null) => {
    const seconds = o.seconds && shows(plan, "seconds"), ampm = !!p.ampm && shows(plan, "ampm");
    return <div {...towered("led-row", plan)} data-seconds={o.seconds || undefined} style={sized("--led-h", plan)}>
      <Pair planned={!!plan}><Segments ch={hh[0]} kind="led" /><Segments ch={hh[1]} kind="led" /></Pair><Colon />
      <Pair planned={!!plan}><Segments ch={p.mm[0]} kind="led" /><Segments ch={p.mm[1]} kind="led" /></Pair>
      {(seconds || ampm) && <span className={plan ? "led-side face-extra" : "led-side"}>
        {ampm && <span className="led-ampm">{p.ampm}</span>}
        {seconds && <span className="led-seconds"><Segments ch={p.ss[0]} kind="led" /><Segments ch={p.ss[1]} kind="led" /></span>}
      </span>}
    </div>;
  };
  return <PlannedDigits o={o} now={now} box={box} digits={(em) => sideForms(2.77, { w: 1.22, h: 2.16 }, .14, .56, em("AM", "strong"))} draw={draw}
    fallback={<><ZoneLine o={o} now={now} />{draw(null)}<DateLine date={date} /></>} />;
}

/** Weekday letters of the LCD's strip, Monday first ("MO", "DI" … / "MO", "TU" …; 1 January 2024 was a Monday). */
const weekdayLetters = () => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: "short" }).replace(/\.$/, "").slice(0, 2).toUpperCase());
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Where the housing has the date on a planned card: above the time, below it or beside it; `all`: the letters of the whole week. */
const lcdStrips = {
  line: { all: false, date: "top", week: "top" }, split: { all: false, date: "foot", week: "top" }, side: { all: false, date: "side", week: "side" },
  days: { all: true, date: "foot", week: "top" }, flat: { all: true, date: "top", week: "top" }, tall: { all: true, date: "foot", week: "foot" },
} as const;
function Lcd({ o, now, p, box }: BodyProps) {
  const hh = digitsOf(p.hh);
  const showDate = o.date !== "off";
  const zonedDay = weekdays.indexOf(new Intl.DateTimeFormat("en-US", { timeZone: o.zone, weekday: "short" }).format(now));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: o.zone, day: "2-digit", month: "2-digit" }).formatToParts(now);
  const dd = day.find((x) => x.type === "day")?.value ?? "01", mo = day.find((x) => x.type === "month")?.value ?? "01";
  // Day and month as the interface language writes them: 23.09 in German, 23/09 or 09/23 in English.
  const order = new Intl.DateTimeFormat(locale(), { day: "2-digit", month: "2-digit" }).formatToParts(new Date(2024, 11, 31)), monthFirst = order.find((x) => x.type !== "literal")?.type === "month";
  const dateDigits = monthFirst ? [mo, dd] : [dd, mo], between = order.find((x) => x.type === "literal")?.value.trim() ?? ".";
  const letters = weekdayLetters();
  const week = o.week ? t("KW {n}", { n: calendarWeek(now, o.zone) }) : "";
  const dayMonth = <span className="lcd-date"><Segments ch={dateDigits[0][0]} kind="lcd" /><Segments ch={dateDigits[0][1]} kind="lcd" /><i className="lcd-dot" data-sign={between === "." ? undefined : between} />
    <Segments ch={dateDigits[1][0]} kind="lcd" /><Segments ch={dateDigits[1][1]} kind="lcd" /></span>;
  const place = placeOf(o, now), steps = dateSteps(now, o), last = steps.at(-1);
  // Its last step is always the whole week's letters.
  const dates = last && last.part !== "whole" ? [...steps, { ...last, part: "whole" as const }] : steps;
  const plan = usePlan(box, JSON.stringify([o.seconds, o.hour12, place.key, letters, dates, between]), (card) => {
    const em = emOf(card, { weight: 700 }), today = letters[0], number = `00${between}00`;
    const forms: DigitForms = { row: { w: 3.13, h: 1.28 }, tower: { w: 1.63, h: 2.44 }, tall: .75, shared: true, seconds: (u) => .62 * u, ampm: (u) => .1 * u + smallSize(u, .21) * (em("AM", "strong") + .05), extra: .52 };
    return planFace(card, faceSteps(o, place.on(card, em), dates, (step) => digitForms(forms, step, card).flatMap((form): FaceCandidate[] => {
      const plain = { ...form, name: `${form.name} | ` };
      if (!step.date) return [plain];
      // In the housing: today above the time and the date beside or below it, both beside the time on a flat card, and as
      // soon as it has room the letters of the whole week. Outside, beside the housing, the date in words.
      const inWeek = !!week && (step.date.part === "week" || step.date.part === "whole"), whole = step.part === "whole", all = letters.join("  "), gap = step.part === "least" ? "  " : "   ", worth = whole ? .8 : 1;
      const strip = (name: keyof typeof lcdStrips, value: number, ...lines: string[]): FaceCandidate =>
        // The housing's second line of texts has a gap of its own.
        ({ ...form, ...(lines.length === 2 && name !== "side" ? { block: (u: number) => { const main = form.block(u)!; return { w: main.w, h: main.h + .09 * u }; } } : {}),
          name: `${form.name} | ${name}${inWeek ? "+" : ""}`, dated: true, inset: .44, beside: name === "side", value: form.value * value, texts: [{ key: "strip", lines }] });
      const more = inWeek ? gap + week : "";
      return [{ ...plain, beside: true, value: form.value * (whole ? .8 : .86) }, strip("line", worth, today + gap + number + more), strip("split", .98 * worth, today + more, number),
        ...(place.key ? [] : [strip("side", .98 * worth, today, number, ...(inWeek ? [week] : []))]),
        ...(whole ? [strip("days", 1, all + more, number), strip("flat", 1, all + gap + number + more), strip("tall", .97, all, more + gap + number)] : [])];
    })), em);
  });
  if (plan) {
    const strip = plan.name.split(" | ")[1], at = strip ? lcdStrips[strip.replace("+", "") as keyof typeof lcdStrips] : undefined, weekAt = strip.endsWith("+") ? at?.week : undefined, seconds = o.seconds && shows(plan, "seconds"), ampm = shows(plan, "ampm") ? p.ampm : undefined, tower = towerOf(plan.name.split(" | ")[0]);
    return <Planned plan={plan}>
      <div className="cf-main lcd-panel" data-tower={tower} style={{ ...sized("--lcd-h", plan), "--lcd-text": `${plan.text}px` } as CSSProperties}>
        {at && at.date !== "side" && <div className="lcd-top">
          <span className="lcd-days">{letters.map((name, i) => (at.all || i === zonedDay) && <span key={i} className={i === zonedDay ? "on" : undefined}>{name}</span>)}</span>
          {at.date === "top" && dayMonth}
          {weekAt === "top" && <span className="lcd-week">{week}</span>}
        </div>}
        <div className="lcd-main">
          <span className={tower === undefined ? "lcd-digits" : "lcd-digits face-tower"} data-tower={tower}>
            <Pair planned><Segments ch={hh[0]} kind="lcd" /><Segments ch={hh[1]} kind="lcd" /></Pair><Colon className="seg-colon lcd" />
            <Pair planned><Segments ch={p.mm[0]} kind="lcd" /><Segments ch={p.mm[1]} kind="lcd" /></Pair>
          </span>
          {(seconds || ampm) && <span className="lcd-side">{ampm && <span className="lcd-ampm">{ampm}</span>}{seconds && <span className="lcd-seconds"><Segments ch={p.ss[0]} kind="lcd" /><Segments ch={p.ss[1]} kind="lcd" /></span>}</span>}
          {at?.date === "side" && <span className="lcd-aside"><span className="lcd-days"><span>{letters[zonedDay]}</span></span>{dayMonth}{weekAt && <span className="lcd-week">{week}</span>}</span>}
        </div>
        {at?.date === "foot" && <div className="lcd-bottom">{weekAt === "foot" && <span className="lcd-week">{week}</span>}{dayMonth}</div>}
      </div>
    </Planned>;
  }
  return <>
    <ZoneLine o={o} now={now} />
    <div className="cf-main lcd-panel" data-date={showDate || undefined}>
      {showDate && <div className="lcd-top">
        <span className="lcd-days">{letters.map((name, i) => <span key={i} className={i === zonedDay ? "on" : undefined}>{name}</span>)}</span>
        {week && <span className="lcd-week">{week}</span>}
      </div>}
      <div className="lcd-main">
        <span className="lcd-flags"><span className={p.ampm === "AM" ? "on" : undefined}>{p.ampm ? "AM" : ""}</span><span className={p.ampm === "PM" ? "on" : undefined}>{p.ampm ? "PM" : ""}</span></span>
        <span className="lcd-digits">
          <Segments ch={hh[0]} kind="lcd" /><Segments ch={hh[1]} kind="lcd" /><Colon className="seg-colon lcd" />
          <Segments ch={p.mm[0]} kind="lcd" /><Segments ch={p.mm[1]} kind="lcd" />
        </span>
        {o.seconds && <span className="lcd-seconds"><Segments ch={p.ss[0]} kind="lcd" /><Segments ch={p.ss[1]} kind="lcd" /></span>}
      </div>
      {showDate && <div className="lcd-bottom">{dayMonth}</div>}
    </div>
  </>;
}

/* ---------------- dot matrix ---------------- */
function MatrixChar({ ch }: { ch: string }) {
  if (ch === ":") return <svg className="mx-char colon" viewBox="0 0 1 7" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((row) => <circle key={row} className={row === 2 || row === 4 ? "on" : "off"} cx=".5" cy={row + .5} r=".36" />)}</svg>;
  const rows = matrixDigits[ch] ?? matrixDigits[" "];
  return <svg className="mx-char" viewBox="0 0 5 7" aria-hidden="true">
    {rows.flatMap((row, y) => [...row].map((cell, x) => <circle key={`${x}-${y}`} className={cell === "#" ? "on" : "off"} cx={x + .5} cy={y + .5} r=".36" />))}
  </svg>;
}
function Matrix({ o, now, p, date, box }: BodyProps) {
  const text = `${digitsOf(p.hh)}:${p.mm}`;
  const draw = (plan: FacePlan | null) => {
    const seconds = o.seconds && shows(plan, "seconds"), ampm = !!p.ampm && shows(plan, "ampm");
    return <div {...towered("mx-row", plan)} data-seconds={o.seconds || undefined} style={sized("--mx-h", plan)}>
      <Pair planned={!!plan}><MatrixChar ch={text[0]} /><MatrixChar ch={text[1]} /></Pair><MatrixChar ch=":" />
      <Pair planned={!!plan}><MatrixChar ch={text[3]} /><MatrixChar ch={text[4]} /></Pair>
      {(seconds || ampm) && <span className={plan ? "mx-side face-extra" : "mx-side"}>
        {ampm && <span className="mx-ampm">{p.ampm}</span>}
        {seconds && <span className="mx-seconds">{[...p.ss].map((ch, i) => <MatrixChar key={i} ch={ch} />)}</span>}
      </span>}
    </div>;
  };
  return <PlannedDigits o={o} now={now} box={box} digits={(em) => sideForms(3.48, { w: 1.55, h: 2.2 }, .16, .72, em("AM", "strong"))} draw={draw}
    fallback={<><ZoneLine o={o} now={now} />{draw(null)}<DateLine date={date} /></>} />;
}

/* ---------------- minimal, outline, stacked ---------------- */
const textFonts = {
  minimal: { digits: { weight: 200, spacing: -.015 }, text: { weight: 500, spacing: .1, upper: true } },
  outline: { digits: { weight: 800, spacing: .015 }, text: { weight: 400, spacing: .04 } },
} as const;
function TextTime({ o, now, p, date, kind, box }: BodyProps & { kind: "minimal" | "outline" }) {
  const settled = useSettled();
  const draw = (plan: FacePlan | null) => {
    const extras = <>{o.seconds && shows(plan, "seconds") && <Rolling text={p.ss} settled={settled} className="tx-s" />}{p.ampm && shows(plan, "ampm") && <span className="tx-ampm">{p.ampm}</span>}</>;
    return <div {...towered(`tx-time ${kind}`, plan)} style={plan ? { fontSize: plan.unit } : undefined}>
      <Rolling text={p.hh} settled={settled} className="tx-h" /><span className="tx-sep">:</span><Rolling text={p.mm} settled={settled} className={plan ? "tx-m face-mm" : "tx-m"} />
      {plan ? plan.name.includes(" ") && <span className="tx-extra face-extra">{extras}</span> : extras}
    </div>;
  };
  return <PlannedDigits o={o} now={now} box={box} fonts={textFonts[kind].digits} text={textFonts[kind].text} draw={draw}
    digits={(em) => ({ row: { w: em("00:00", "digits") + .06, h: .92 }, tower: { w: em("00", "digits"), h: 1.8 }, tall: .7, bleed: .24, seconds: behind(em, "00", .34), ampm: behind(em, "AM", .3), side: behind(em, "AM", .22, .3), extra: .44, wide: kind === "minimal" ? .48 : undefined })}
    fallback={<><ZoneLine o={o} now={now} />{draw(null)}<DateLine date={date} /></>} />;
}
function Stacked({ o, now, p, date, box }: BodyProps) {
  const settled = useSettled();
  if (box) return <PlannedDigits o={o} now={now} box={box} fonts={{ weight: 760, spacing: -.03 }} fallback={null}
    digits={(em) => ({ row: { w: 2 * em("00", "digits") + .16, h: .9 }, tower: { w: em("00", "digits"), h: 1.72 }, tall: .72, bleed: .24, seconds: behind(em, "00", .34), ampm: behind(em, "AM", .34), side: behind(em, "AM", .22, .3), extra: .44, stands: true })}
    draw={(plan) => <div {...towered("stack", plan)} style={{ fontSize: plan.unit }}>
      <Rolling text={p.hh} settled={settled} className="stack-h" />
      <Rolling text={p.mm} settled={settled} className="stack-m face-mm" />
      {plan.name.includes(" ") && <span className="stack-extra face-extra">{shows(plan, "seconds") && <Rolling text={p.ss} settled={settled} className="stack-s" />}{shows(plan, "ampm") && <span>{p.ampm}</span>}</span>}
    </div>} />;
  // The layout box below the face's own container: a wide card puts the side beside the digits (designs.css).
  return <div className="stack-layout">
    <div className="cf-main stack">
      <Rolling text={p.hh} settled={settled} className="stack-h" />
      <Rolling text={p.mm} settled={settled} className="stack-m" />
    </div>
    <div className="stack-side">
      <ZoneLine o={o} now={now} />
      {(o.seconds || p.ampm) && <span className="stack-extra">{o.seconds && <Rolling text={p.ss} settled={settled} className="stack-s" />}{p.ampm && <span>{p.ampm}</span>}</span>}
      <DateLine date={date} />
    </div>
  </div>;
}

/* ---------------- rings ---------------- */
function Ring({ r, width, value, cycle, kind }: { r: number; width: number; value: number; cycle: string | number; kind: string }) {
  return <>
    <circle className={`ring-track ${kind}`} cx="100" cy="100" r={r} strokeWidth={width} />
    {/* A new round (the minutes from 59 to 0) starts without running backwards: keyed by its round. */}
    <circle key={cycle} className={`ring-fill ${kind}`} cx="100" cy="100" r={r} strokeWidth={width} pathLength={1000}
      strokeDasharray={`${Math.max(0.5, Math.round(value * 1000))} 1000`} transform="rotate(-90 100 100)" />
  </>;
}
function Rings({ o, now, p, date, box }: BodyProps) {
  const place = placeOf(o, now), dates = dateSteps(now, o);
  // Without a plan (the PC): the first way to stand on lines short enough for the inside of the ring.
  const ways = dates.at(-1)?.lines, lines = ways?.find((way) => way.every((line) => line.length <= 14)) ?? ways?.at(-1);
  const hours = o.hour12 ? ((p.h24 % 12) + p.m / 60) / 12 : (p.h24 + p.m / 60) / 24;
  const draw = (plan: RingPlan | null) => {
    // A ring of seconds needs its room: a small clock is hours and minutes.
    const seconds = o.seconds && shows(plan, "seconds");
    return <div className="cf-main rings-wrap" style={plan ? { width: plan.unit, height: plan.unit } : undefined}>
      <svg className="rings-svg" viewBox="0 0 200 200" aria-hidden="true">
        {seconds && <Ring r={93} width={5} value={p.s / 60} cycle={`${p.h24}-${p.m}`} kind="sec" />}
        <Ring r={seconds ? 81 : 88} width={11} value={(p.m + p.s / 60) / 60} cycle={p.h24} kind="min" />
        <Ring r={seconds ? 66 : 72} width={11} value={hours} cycle={o.hour12 ? p.h24 < 12 ? "am" : "pm" : "day"} kind="hour" />
      </svg>
      {(!plan || plan.size > 0) && <span className="rings-center">
        <span className="rings-time" style={plan ? { fontSize: plan.size } : undefined}>{p.hh}:{p.mm}{p.ampm && shows(plan, "ampm") && <small>{p.ampm}</small>}</span>
        {plan ? plan.lines.length > 0 && <span className="rings-date" style={{ fontSize: plan.small }}>{plan.lines.map((line) => <span key={line}>{line}</span>)}</span> : lines && <span className="rings-date" title={date}>{lines.map((line) => <span key={line}>{line}</span>)}</span>}
      </span>}
    </div>;
  };
  const plan = usePlan(box, JSON.stringify([place.key, dates, o.seconds, o.hour12]), (card): RingPlan | null => {
    const em = emOf(card, { weight: 650 }), digits = em("00:00", "strong"), half = em("AM", "strong");
    const small = (r: number) => Math.max(smallestText * Math.max(1, card.scale), r * .062);
    /** The time's size in a ring of `r` px, over the date's lines. */
    const inside = (r: number, ampm: boolean, seconds: boolean, lines: readonly string[] = []) => Math.min(r * .24, ringText(r * (seconds ? .28 : .31),
      (size) => size * digits + (ampm ? size * .12 + smallSize(size, .38) * half : 0), lines.map((line) => em(line) * small(r)), lines.length ? small(r) * 1.15 + r * .02 / lines.length : 0));
    // The time stands in the ring as soon as it can be read there, from a larger ring on with the date under it (on a wide
    // card beside it). A ring too small for that stays empty, and the time stands beside or below it in larger digits; so
    // it does on a very wide card, where it becomes much larger that way.
    const wide = card.width / card.height;
    const best = planFace(card, faceSteps(o, place.on(card, em), dates, ({ part, ampm, seconds, date: step }) => {
      const name = `${seconds ? " seconds" : ""}${ampm ? " ampm" : ""}`, ring = { block: even(1, 1), write: .5 }, long = part === "week" || part === "whole";
      const from = (size: number, lines?: readonly string[]) => Math.max(seconds ? 90 : 0, largest(900, (r) => inside(r, ampm, seconds, lines) < size) + .25);
      return [
        { ...ring, name: `ring${name}`, min: from(ringFrom[part]), value: 1 },
        ...(step ? step.lines.map((lines, i) => ({ ...ring, name: `dated ${step.part} ${i}${name}`, dated: true, min: from(ringFrom.whole, lines), value: (wide > 1.7 ? .9 : 1.03) - .02 * i })) : []),
        ...[2.1, 1.7, 1.35, 1.15].flatMap((size, i) => [true, false].map((beside) => ({ ...ring, name: `bare${name}`, beside, most: { w: .6 }, min: seconds ? 90 : beside ? long ? 40 : 22 : long ? 52 : 26, write: .8, texts: [saidTime(now, o, em, size, ampm)], value: beside && !i && wide > 2.4 ? 1.3 : .5 - .06 * i }))),
      ];
    }), em);
    if (!best) return null;
    const [, part, i] = /^dated (\w+) (\d+)/.exec(best.name) ?? [], lines = dates.find((x) => x.part === part)?.lines[Number(i)] ?? [];
    return { ...best, lines, small: small(best.unit), size: best.name.startsWith("bare") ? 0 : inside(best.unit, best.name.includes("ampm"), best.name.includes("seconds"), lines) };
  });
  if (plan) return <Planned plan={plan}>{draw(plan)}</Planned>;
  return <>
    {draw(null)}
    <ZoneLine o={o} now={now} />
  </>;
}
/** `size`: the time inside the ring (0: it stands outside), over the date's `lines` in `small` px. */
interface RingPlan extends FacePlan { size: number; lines: readonly string[]; small: number }
/** The size (px) the time inside a ring must have with each step. */
const ringFrom = { time: smallestText, place: 13, ampm: 13, least: 14, brief: 14, week: 15, seconds: 15, whole: 15 };

/* ---------------- binary ---------------- */
function Binary({ o, now, p, date, box }: BodyProps) {
  const hh = o.hour12 ? String(p.h).padStart(2, "0") : p.hh;
  const columns = binaryColumns(hh, p.mm, o.seconds ? p.ss : undefined);
  const groups = [columns.slice(0, 2), columns.slice(2, 4), ...(o.seconds ? [columns.slice(4, 6)] : [])];
  const draw = (plan: FacePlan | null) => <div className="cf-main bin-board" data-seconds={o.seconds || undefined} style={sized("--dot", plan)}>
    {(!plan || plan.name.includes("scale")) && <span className="bin-scale" aria-hidden="true">{[8, 4, 2, 1].map((n) => <span key={n}>{n}</span>)}</span>}
    {(shows(plan, "seconds") ? groups : groups.slice(0, 2)).map((group, g) => <span key={g} className="bin-group">
      {group.map((column, c) => <span key={c} className="bin-col">
        <span className="bin-dots" style={{ "--bits": column.bits.length } as CSSProperties}>{column.bits.map((on, b) => <i key={b} className={on ? "on" : undefined} />)}</span>
        {(!plan || plan.name.startsWith("digits")) && <span className="bin-digit">{column.digit}</span>}
      </span>)}
    </span>)}
    {p.ampm && (!plan || plan.name.startsWith("digits") && shows(plan, "ampm")) && <span className="bin-ampm">{p.ampm}</span>}
  </div>;
  const place = placeOf(o, now), dates = dateSteps(now, o);
  const plan = usePlan(box, JSON.stringify([o.seconds, o.hour12, place.key, dates]), (card) => {
    const em = emOf(card, { weight: 650 }), half = em("AM", "strong");
    // Digits under the dots from 12 px on; on a smaller board the time stands beside or below the dots, on the very
    // smallest card they stand alone.
    return planFace(card, faceSteps(o, place.on(card, em), dates, ({ part, ampm, seconds }): FaceCandidate[] => {
      const name = `${seconds ? " seconds" : ""}${ampm ? " ampm" : ""}`, w = seconds ? 9.75 : 6.15, few = part === "time" || part === "place" || part === "ampm";
      const digits = (scale: number) => (unit: number) => ({ w: (w + scale) * unit + (ampm ? unit + smallSize(unit, .95) * half : 0), h: 7 * unit });
      return [{ name: `digits scale${name}`, block: digits(1.5), min: 18, write: .7, value: 1.12 }, { name: `digits${name}`, block: digits(0), min: 12.7, write: .7, value: 1 },
        ...[1.8, 1.4, 1.2].map((size, i) => ({ name: `dots${name}`, block: even(w, 5.35), most: { w: .6 }, min: few ? 4.75 : part === "whole" ? 7.5 : 7, write: .9, value: .68 - .04 * i, texts: [saidTime(now, o, em, size, ampm)] })),
        ...(part === "time" ? [{ name: "dots", block: even(w, 5.35), value: .2 }] : [])];
    }), em);
  });
  if (plan) return <Planned plan={plan}>{draw(plan)}</Planned>;
  return <><ZoneLine o={o} now={now} />{draw(null)}<DateLine date={date} /></>;
}

/* ---------------- day arc ---------------- */
/** The weather of the place, only for the day arc's sunrise and sunset (the host keeps it for 15 minutes, so a second
 * card costs no second request). Never without a weather place: no invented times. */
function useSunWeather(active: boolean) {
  const { run } = useDeckActions();
  const { enabled, name, latitude, longitude, unit } = useProfile().settings.weather;
  const args = useWidgetArgs();
  const [state, setState] = useState<{ weather?: Weather; failed: boolean }>({ failed: false });
  useEffect(() => {
    if (!active || !enabled) { setState({ failed: false }); return; }
    let live = true;
    // On a phone the host reads the saved place itself (deviceArgs sends only the widget).
    const place = { enabled, name, latitude, longitude, unit };
    const load = async () => {
      const result = await run("weather.read", args(place), { quiet: true });
      if (!live) return;
      setState((before) => usableWeather(result) ? { weather: result, failed: false } : { weather: before.weather, failed: true });
    };
    void load();
    const timer = window.setInterval(() => void load(), 30 * 60_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [active, enabled, name, latitude, longitude, unit, run, args]);
  return { enabled, ...state };
}
const hm = (minutes: number) => { const m = Math.max(0, Math.round(minutes)); return t("{h} h {m} min", { h: Math.floor(m / 60), m: m % 60 }); };
function sunLine(state: SunState): string {
  switch (state.kind) {
    case "day": return t("Noch {time} Tageslicht", { time: hm(state.left) });
    case "night": return t("Sonnenaufgang in {time}", { time: hm(state.until) });
    case "polarDay": return t("Polartag: Die Sonne geht heute nicht unter.");
    case "polarNight": return t("Polarnacht: Die Sonne geht heute nicht auf.");
    default: return "";
  }
}
/** Sunrise and sunset label in the clock's 12/24 h. */
const sunTime = (time: string | undefined, hour12: boolean) => {
  if (!time || !/^\d{2}:\d{2}$/.test(time)) return "";
  if (!hour12) return time;
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
function DayArc({ o, now, p, thumb, box }: BodyProps) {
  const sun = useSunWeather(!thumb);
  const reading = sun.weather ? sunFromWeather(sun.weather.data, now.getTime()) : null;
  // The picker's preview is a pictogram: the sun high on its arc, no times.
  const state: SunState = thumb ? { kind: "day", t: .4, rise: 0, set: 0, left: 0 } : reading?.state ?? { kind: "unknown" };
  const cx = 120, cy = 104, rx = 104, ry = 80, nightRy = 16;
  const sunAt = state.kind === "day" ? arcPoint(state.t, cx, cy, rx, ry) : null;
  const night = state.kind === "night" ? { x: cx + rx * Math.cos(Math.PI * state.t), y: cy + nightRy * Math.sin(Math.PI * state.t) } : null;
  const hint = thumb ? "" : !sun.enabled ? t("Für Sonnenauf- und -untergang einen Wetterstandort wählen (Einstellungen → Wetter).")
    : reading ? sunLine(reading.state) || t("Für heute liegen keine Sonnenzeiten vor.") : sun.failed ? t("Sonnenzeiten nicht erreichbar") : t("Sonnenzeiten werden geladen …");
  const ends = !thumb && reading && reading.state.kind !== "polarDay" && reading.state.kind !== "polarNight" && reading.rise && reading.set
    ? { rise: sunTime(reading.rise, o.hour12), set: sunTime(reading.set, o.hour12) } : null;
  const arc = (width?: number) => <div className="cf-main arc-wrap" data-state={state.kind} style={width ? { width } : undefined}>
      <svg className="arc-svg" viewBox="0 0 240 124" aria-hidden="true">
        <path className="arc-sky" d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy} Z`} />
        <path className="arc-night" d={`M ${cx + rx} ${cy} A ${rx} ${nightRy} 0 0 1 ${cx - rx} ${cy}`} />
        <path className={`arc-day${state.kind === "polarDay" ? " lit" : ""}`} d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} />
        {state.kind === "day" && <path className="arc-done" d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy}`} pathLength={1} strokeDasharray={`${state.t} 1`} />}
        <line className="arc-horizon" x1="2" y1={cy} x2="238" y2={cy} />
        <circle className="arc-end" cx={cx - rx} cy={cy} r="2.6" />
        <circle className="arc-end" cx={cx + rx} cy={cy} r="2.6" />
        {sunAt && <g className="arc-sun"><circle className="halo" cx={sunAt.x} cy={sunAt.y} r="15" /><circle className="core" cx={sunAt.x} cy={sunAt.y} r="8" /></g>}
        {night && <circle className="arc-moon" cx={night.x} cy={night.y} r="5" />}
      </svg>
    </div>;
  const place = placeOf(o, now);
  const plan = usePlan(box, JSON.stringify([place.key, p.hh, p.mm, p.ampm, ends, hint]), (card) => {
    const em = emOf(card, { weight: 650 }), zone = place.on(card, em), end = ends ? Math.max(em(ends.rise), em(ends.set)) : 0;
    // How long the sun still shines, on one line or two (a note on more: it is all there is to say); sunrise and sunset
    // beside the time (under the arc's ends) or as a line of their own.
    const lines = [...new Set((reading ? [1, 2] : [1, 2, 3, 4]).map((n) => splitLines(hint.replace(/(\d) (h|min)\b/g, "$1\u00a0$2"), n).join("\n")))].map((x): FaceText => ({ key: "line", lines: x.split("\n") }));
    const both = [false, true], steps: FaceCandidate[][] = [], spans = ends ? [[`${ends.rise} – ${ends.set}`], [`${ends.rise} –`, ends.set]] : [];
    // Beside the arc at most three lines stand below the time, as few as possible, and the time stays much larger than they.
    const calm = (beside: boolean, size: number, note: FaceText | null, lines: readonly string[]) => !beside || !note || size > 1.4 && note.lines.length + lines.length <= 3;
    const add = (min: number, ampm: boolean, sun: boolean, notes: (FaceText | null)[], where = zone) => steps.push([2.6, 1.7, 1.4, 1.2].flatMap((size, s) => notes.flatMap((note, i) => {
      const text = saidTime(now, o, em, size, ampm), more = note ? [note] : [], value = (1 - .15 * s) * (1 - .04 * i), lean = 1 - .2 * i, one = { block: even(1, 124 / 240), min, most: { w: .6, h: .5 }, write: .75, step: steps.length };
      return sun && ends ? [{ ...one, name: "ends", texts: [...where, { ...text, wide: text.wide! + 2 * end + 1.6 }, ...more], value }, ...spans.flatMap((lines, j) => both.filter((beside) => calm(beside, size, note, lines)).map((beside) => ({ ...one, name: "sun", beside, texts: [...where, text, ...more, { key: "sun" as const, lines }], value: value * (beside ? lean : 1) * (.95 - .04 * j) })))]
        : both.map((beside) => ({ ...one, name: "arc", beside, texts: [...where, text, ...more], value: value * (beside ? .95 : 1) }));
    })));
    add(34, false, false, [null], []);
    add(34, false, false, [null]);
    if (o.hour12) add(34, true, false, [null]);
    if (ends) add(60, o.hour12, true, [null]);
    if (hint) add(76, o.hour12, true, lines);
    return planFace(card, steps.flat(), em);
  });
  if (plan) return <Planned plan={plan} nodes={{ time: plan.name === "ends" ? <span className="arc-ends" style={{ minWidth: plan.unit, gap: plan.text * .8 }}><small style={{ fontSize: plan.text }}>{ends!.rise}</small>{plan.texts.find(({ key }) => key === "time")!.lines[0]}<small style={{ fontSize: plan.text }}>{ends!.set}</small></span> : undefined }}>{arc(plan.unit)}</Planned>;
  // The sky stays free for the sun: the time stands under the horizon, between sunrise and sunset.
  return <div className="arc-layout" data-state={state.kind}>
    <ZoneLine o={o} now={now} />
    {arc()}
    <div className="arc-row">
      <span className="arc-rise">{ends && <><Sunrise aria-hidden="true" />{ends.rise}</>}</span>
      <span className="arc-time">{p.hh}:{p.mm}{p.ampm && <small>{p.ampm}</small>}</span>
      <span className="arc-set">{ends && <>{ends.set}<Sunset aria-hidden="true" /></>}</span>
    </div>
    {hint && <span className="arc-line">{hint}</span>}
  </div>;
}

/* ---------------- world clock ---------------- */
function World({ o, now, thumb, box }: BodyProps) {
  const shown = thumb && o.places.length < 2 ? [...o.places, { zone: "UTC" }] : o.places;
  const places = worldPlaces(now, shown);
  const day = (d: -1 | 0 | 1) => (d === 0 ? t("Heute") : d === 1 ? t("Morgen") : t("Gestern"));
  const alone = !thumb && places.length < 2 ? t("Weitere Orte wählst du in den Einstellungen dieses Widgets.") : "";
  const written = places.map((place) => { const tp = timeParts(now, place.zone, o.hour12); return { name: place.name, time: `${tp.hh}:${tp.mm}`, half: tp.ampm ?? "", day: day(place.day), meta: places.length > 1 ? `${day(place.day)}${place.offset ? ` · ${offsetText(place.offset)}` : ""}` : "" }; });
  const plan = usePlan(box, JSON.stringify(written), (card) => planWorld(card, written, emOf(card, { weight: 650 }, { weight: 600 })));
  return <>
    <div className="cf-main world-row" data-count={places.length} data-rows={places.length >= 3 || undefined} data-form={plan?.form} data-tight={plan?.tight || undefined}
      style={plan ? { padding: `${plan.pad.y}px ${plan.pad.x}px`, "--wp-time": `${plan.time}px`, "--wp-text": `${plan.text}px`, "--wp-half": `${halfSize(plan.time)}px` } as CSSProperties : undefined}>
      {written.map(({ name, time, half, day: date, meta }, i) => <span key={`${places[i].zone ?? "here"}-${i}`} className="world-place">
        <span className="wp-name" title={name}>{name}</span>
        <span className="wp-time">{time}{half && (!plan || plan.half) && <small>{half}</small>}</span>
        {meta && (!plan || plan.meta) && <span className="wp-meta" title={meta}>{plan ? meta : <FitLabel options={[meta, date]} />}</span>}
      </span>)}
    </div>
    {alone && !box && <span className="cf-hint">{alone}</span>}
  </>;
}

const bodies: Record<string, (props: BodyProps) => ReactNode> = {
  flip: Flip, words: Words, led: Led, lcd: Lcd, matrix: Matrix,
  minimal: (props) => <TextTime {...props} kind="minimal" />, outline: (props) => <TextTime {...props} kind="outline" />,
  stacked: Stacked, rings: Rings, binary: Binary, dayarc: DayArc, world: World,
};

/** What a screen reader hears for the face: place, time and date (the world clock: each place with its time). */
function faceName(o: ClockOptions, now: Date, date: string): string {
  if (o.design === "world") return worldPlaces(now, o.places).map((place) => `${place.name} ${timeText(now, place.zone, o.hour12)}`).join(", ");
  return [zoneName(o.zone, o.zoneLabel), timeText(now, o.zone, o.hour12, o.seconds), date].filter(Boolean).join(", ");
}

/** One clock in a design of this module. */
export function ClockDesignFace({ o, time, thumb = false, fit = false, spec }: { o: ClockOptions; time?: Date; thumb?: boolean; fit?: boolean; spec: ClockDesignSpec }) {
  const root = useRef<HTMLDivElement>(null), box = useFaceBox(root, fit && !thumb);
  const now = useClockTick(o.seconds ? "second" : "minute", time);
  const p = timeParts(now, o.zone, o.hour12);
  const date = dateText(now, o);
  const look = faceLook(o);
  const Body = bodies[o.design] ?? bodies.minimal;
  // Flip animates through its own rule, whatever data-motion says (spec.alwaysAnimates).
  return <div ref={root} className={`cf cf-${o.design}`} data-planned={box ? "" : undefined} {...look.attrs} data-motion={o.motion && !spec.alwaysAnimates ? "" : undefined} data-thumb={thumb || undefined}
    style={look.style} {...(thumb ? { "aria-hidden": true } : { role: "img", "aria-label": faceName(o, now, date) })}>
    <Body o={o} now={now} p={p} date={date} thumb={thumb} box={box} />
  </div>;
}
