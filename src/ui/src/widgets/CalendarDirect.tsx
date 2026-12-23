// The calendar on a phone or tablet: the next appointment first and largest (when, what, where), below or beside it as many
// further ones as the card holds whole. "+N" opens the sheet with all of them by day, a tap on one its details. The card never
// scrolls, and nothing here changes a calendar. agendaPlan.ts divides the card, agendaWords.ts says when and where in the
// longest wording that fits, direct/FitList.tsx fills the list.
// Loaded only on a device (CalendarWidget in extraWidgets.tsx), never on the panel.
import { useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CalendarDays, Clock3, MapPin, TriangleAlert } from "lucide-react";
import type { CalendarEvent } from "../extraWidgets";
import { t } from "../i18n";
import { agendaPlan, BADGE, BESIDE, BOLD, CHIP, COLUMN, nextFace, QUIET, ROW, rowNeed, TIME_IN_FRONT, titleRoom, type LetterEm, type NextFace } from "./agendaPlan";
import { agenda, dayWords, isRunning, leafWords, minutesTo, rowLines, rowWhen, sheetWhen, timeInFull, whenWords, whereWords, type Appointment } from "./agendaWords";
import { FitList, StatusFull, useFitBox, type DirectDetail, type DirectStatus, type FitCell, type FitEntry, type FitSpec } from "./direct/FitList";
import { widthInEm } from "./letterWidths";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "./listDirect.css";
import "./calendarDirect.css";

/** From so many minutes before it on, the time of the next one is in the accent colour. */
const SOON = 15;
/** The card holds the next one only: all of it is its place. */
const onlyNext: FitSpec = { width: 1, height: () => 44, cols: 1, rows: 1, alone: true };
/** The dot before "now" (em, calendarDirect.css has the same), how far a row's letters grow (direct/FitList.tsx fitTexts has the
 * same steps), the size of the line under its title and the room "+N" takes at its end (em of that line, direct/fitList.css). */
const DOT = .9, GROW = [1.25, 1.12], LINE = 12.1, MORE = 2.4;
/** On a card lower than this an outage is a sign at its end (with its gap SIGN px wide): a line about it would leave no
 * room for an appointment. */
const LOW = 64, SIGN = 28;

const px = (value: number) => `${value.toFixed(1)}px`;
/** All that a button is about, in the longest wording. */
const nameOf = (a: Appointment, now: number) => [t("{title}, {when}: Details", { title: a.title, when: whenWords(a, now)[0] }), a.place].filter(Boolean).join(". ");
/** In front of a row: the time over its day; what goes on: "now" or its day over how long. */
function inFront(a: Appointment, now: number): readonly [string, string] {
  const { day, time } = rowWhen(a, now);
  return a.allDay || isRunning(a, now) ? [day, time] : [time, day];
}

/** The next appointment as worked out (agendaPlan.ts nextFace). `only`: there is no other one, so it stands in the middle. */
function Next({ a, now, face, only }: { a: Appointment; now: number; face: NextFace; only: boolean }) {
  const words = useRef<HTMLSpanElement>(null), { when, where, leaf } = face, running = isRunning(a, now);
  // A last look at the real letters: words that need more room than worked out get a little smaller, they are not cut.
  useLayoutEffect(() => {
    const el = words.current!, lines = [...el.querySelectorAll(":scope > :not([data-cut])")];
    for (const step of [1, .96, .92, .88]) {
      el.style.setProperty("--fit", String(step));
      if (!lines.some((line) => line.scrollWidth > line.clientWidth || line.scrollHeight > line.clientHeight + 1)) break;
    }
  });
  const [weekday, day] = leafWords(Math.max(a.from, now));
  return <span className="agenda-next" data-leaf={leaf ? face.side : undefined} data-only={only || undefined}
    style={{ "--leaf": px(leaf), "--when": px(when.size), "--title": px(face.title.size), "--lines": face.title.lines, "--where": px(where?.size ?? 0) } as CSSProperties}>
    {leaf > 0 && <span className="agenda-leaf" aria-hidden="true"><small>{weekday}</small><b>{day}</b></span>}
    <span ref={words} className="agenda-words">
      <span className="agenda-when" data-cut={when.cut || undefined} data-now={running || undefined} data-soon={running || (!a.allDay && minutesTo(a, now) <= SOON) || undefined}>{when.text}</span>
      <strong>{face.title.text}</strong>
      {where && <span className="agenda-where" data-cut={where.cut || undefined} data-lines={where.lines}>{where.text}</span>}
    </span>
  </span>;
}

/** The sheet with all of them, by day. */
function Days({ list, now, onOpen }: { list: readonly Appointment[]; now: number; onOpen: (a: Appointment, from: HTMLElement) => void }) {
  const days = new Map<string, Appointment[]>();
  for (const a of [...list].sort((one, other) => one.from - other.from)) {
    const [day] = dayWords(a.from, now);
    days.set(day, [...(days.get(day) ?? []), a]);
  }
  return [...days].map(([day, all]) => <section key={day} className="agenda-day"><h3>{day}</h3>
    <ul className="fit-sheet fit-agenda" aria-label={day}>{all.map((a) => {
      const [from, to] = sheetWhen(a, now);
      return <li key={a.key}><button type="button" className="fit-cell" aria-label={nameOf(a, now)} onClick={(event) => onOpen(a, event.currentTarget)}>
        <span className="agenda-time"><b>{from}</b>{to && <small>{to}</small>}</span>
        <span className="fit-text"><strong>{a.title}</strong>{(a.place || a.calendar) && <span className="fit-rest">{a.place || a.calendar}</span>}</span>
      </button></li>;
    })}</ul>
  </section>);
}

const detailOf = (a: Appointment, now: number): DirectDetail => ({ title: a.title, subtitle: dayWords(a.from, now)[0], body: <dl className="direct-detail direct-detail-facts">
  <div><dt><Clock3 size={16} aria-hidden="true" />{t("Zeit")}</dt><dd>{timeInFull(a)}</dd></div>
  {a.place && <div><dt><MapPin size={16} aria-hidden="true" />{t("Ort")}</dt><dd>{a.place}</dd></div>}
  {a.calendar && <div><dt><CalendarDays size={16} aria-hidden="true" />{t("Kalender")}</dt><dd>{a.calendar}</dd></div>}
</dl> });

/** `events`: at least one that is not over at `now`. `status`: what makes them old or incomplete. */
export function CalendarDirect({ events, now, status }: { events: readonly CalendarEvent[]; now: number; status?: DirectStatus }) {
  const root = useRef<HTMLDivElement>(null), opener = useRef<HTMLElement | null>(null), box = useFitBox(root);
  const [font, setFont] = useState("sans-serif"), [open, setOpen] = useState<string | null>(null);
  // After every drawing: another font changes no box.
  const readFont = useEffectEvent(() => setFont(getComputedStyle(root.current!).fontFamily));
  useLayoutEffect(() => { readFont(); });
  const em: LetterEm = (text, weight = QUIET) => widthInEm(text, weight, font, 16);

  const list = agenda(events, now), [next, ...rest] = list, chosen = list.find((a) => a.key === open), icon = <CalendarDays size={20} />;
  const time = Math.max(0, ...rest.map((a) => { const [main, small] = inFront(a, now); return Math.max(em(main, BOLD), em(small) * .9); }));
  const words = { when: whenWords(next, now), title: next.title, where: whereWords(next), mark: isRunning(next, now) ? DOT : 0 };
  // Smaller text than normal would fall below what can be read, and no more rows a finger can hit would fit.
  const size = Math.max(1, box.scale), low = !!status?.lines.length && box.height / size < LOW, sign = low && !!status?.warn;
  const plan = agendaPlan({ width: box.width - (sign ? SIGN * size : 0), height: box.height }, words, rest.map((a) => a.title), em, { titled: !!box.head, status: !low && !!status?.lines.length, time, text: size });

  const show = (a: Appointment, from: HTMLElement) => { opener.current = from; setOpen(a.key); };
  const lead = ({ width, height, badge }: FitCell) => <Next a={next} now={now} face={nextFace({ width, height }, words, em, badge ? BADGE : 0)} only={!rest.length} />;
  const need = (width: number, a: Appointment) => rowNeed(width, a.title, em, time, plan.zoom, plan.lines), shown = rest.slice(0, plan.shown), more = plan.shown < rest.length;
  /** What the rows of the list have in common: the time in front of all of them or of none, and letters of one size. A day has
   * the same name in all of them, the long one where it fits everywhere. Then the letters grow (FitList.tsx: with the row
   * that has the least room, not while some are behind "+N") as far as that costs no row its time or its place. */
  const alike = ({ width, height, column = width, lowest = height, badge }: FitCell) => {
    const front = column >= TIME_IN_FRONT, beside = more && !box.head && shown.length > plan.cols && column >= BESIDE;
    const room = (letters: number, wide = column - (beside ? CHIP : 0)) => titleRoom(wide, time, plan.zoom, front) - (badge ? MORE * letters : 0);
    const short = shown.some((a) => !isRunning(a, now) && em(rowLines(a, now)[0]) * LINE > room(LINE));
    const said = (a: Appointment, letters: number, wide?: number) => {
      const lines = rowLines(a, now), has = room(letters, wide), fits = (text: string) => em(text) * letters <= has;
      const line = isRunning(a, now) ? lines.find(fits) ?? lines[1] : lines[short ? 1 : 0], left = has - (front ? 0 : (em(line) + 1.2) * letters);
      return { line, whole: front || fits(line), place: whereWords(a).find((text) => em(text) * letters <= left) };
    };
    const most = more ? 1 : Math.min(GROW[0], ...shown.map((a) => lowest / need(column, a)));
    const letters = LINE * ([most, ...GROW].find((step) => step > 1 && step <= most && shown.every((a) => { const { whole, place } = said(a, LINE * step); return whole && !place === !said(a, LINE).place; })) ?? 1);
    return { front, said: (a: Appointment) => said(a, letters, width) };
  };
  const row = (a: Appointment) => (cell: FitCell) => {
    const { front, said } = alike(cell), [main, small] = inFront(a, now), { line, place = front ? whereWords(a).at(-1) : undefined } = said(a);
    return <>
      {front && <span className="agenda-time"><b>{main}</b><small>{small}</small></span>}
      <span className="fit-text"><strong data-text="">{a.title}</strong>
        {(!front || place) && <span className="fit-meta">{!front && <span>{line}</span>}{place && <span>{place}</span>}</span>}</span>
    </>;
  };
  const entries = list.map((a): FitEntry => ({ key: a.key, label: nameOf(a, now), content: a === next ? lead : row(a) }));
  // Where the card has no line about an outage, the sheets have it all the same.
  const said = low && <StatusFull status={status} />;
  const shared = { kind: "agenda", title: t("Termine"), icon, status: low ? undefined : status, tools: said, count: t("{n} Termine", { n: list.length }), sheet: <Days list={list} now={now} onOpen={show} />,
    detail: (key: string) => { const a = list.find((one) => one.key === key), facts = a && detailOf(a, now); return facts ? { ...facts, body: <>{facts.body}{said}</> } : null; } };
  // Everything inside is drawn at the text size of the card, larger on a large one.
  const scale = plan.zoom, most = px(plan.most * scale), detail = chosen && detailOf(chosen, now);
  return <>
    <div ref={root} className="agenda-box">{box.width > 0 && <div className="agenda-parts" data-form={plan.form} style={{ "--card-text": scale.toFixed(3), "--time": time.toFixed(2) } as CSSProperties}>
      {plan.form === "one" ? <FitList {...shared} entries={entries} spec={onlyNext} /> : <>
        <button type="button" className="agenda-lead" aria-label={nameOf(next, now)} onClick={(event) => show(next, event.currentTarget)}
          style={plan.form === "below" ? { height: px(plan.next.height * scale) } : { width: px(plan.next.width * scale) }}>{lead(plan.next)}</button>
        <div className="agenda-rest" style={plan.form === "below" ? { maxHeight: most } : { height: `min(100%, ${most})` }}>
          <FitList {...shared} entries={entries.slice(1)} spec={{ width: COLUMN, cols: plan.cols, max: ROW, height: (width, i) => need(width, rest[i]) }} />
        </div>
      </>}
      {sign && <span className="agenda-sign" role="img" aria-label={status!.lines.join(" · ")} title={status!.lines.join(" · ")}><TriangleAlert aria-hidden="true" /></span>}
    </div>}</div>
    {detail && <WidgetSheet title={detail.title} subtitle={detail.subtitle} icon={icon} returnFocus={opener} onClose={() => setOpen(null)}>{detail.body}<StatusFull status={status} /></WidgetSheet>}
  </>;
}
