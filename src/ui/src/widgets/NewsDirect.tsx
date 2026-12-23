// News on a phone's or tablet's card: whole headlines in the shared list (direct/FitList.tsx). How high a row is comes from
// its headline: newsPlan counts the lines its words need in a column. A picture ends a wide row or stands above the text of a
// tall cell, as large as the headlines leave it, the same in every row; a summary fills lines that are left; time and source
// give way where a headline is whole only without them. A tap shows headline, picture and summary (and counts as read, as on the
// panel); "Im Browser öffnen" opens the article. Loaded only where a card shows it (infoDirectParts.ts).
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { ExternalLink, Newspaper } from "lucide-react";
import { t } from "../i18n";
import { emWidth } from "../textWidth";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { FitList, listFit, type DirectDetail, type DirectStatus, type FitCell, type FitEntry, type FitSpec, type FitSpecOf } from "./direct/FitList";
import "../locales/en-cards-info";
import "./infoDirect.css";
import "./newsDirect.css";

export interface NewsEntry { id: string; feedId: string; title: string; link?: string | null; summary?: string | null; image?: string | null; published: number }

/** A cell's padding at the sides, the gap to its picture, the line under a headline (CSS px at text size 1, newsDirect.css). */
const PAD = 12, GAP = 10, META = 15.7;
/** A headline's line in its letters; the most of them a row makes room for. */
const LINE = 1.3, MOST = 6;

/** The words of a text in em, each with the space after it: a line breaks at spaces and after hyphens, as in the browser. */
interface Word { word: number; space: number }
/** How many lines they need in `room` em. */
function linesOf(words: Word[], room: number): number {
  let lines = 1, used = 0;
  for (const { word, space } of words) {
    if (used > 0 && used + word > room) { lines++; used = 0; }
    used += word + space;
  }
  return lines;
}

/** What stands in a cell: `picture` px of picture beside the text, or one above it (`over`), and whether the summary has
 * room for at least two lines. */
export interface NewsShape { picture: number; over: boolean; summary: boolean }
/** The letters of a headline (CSS px at text size 1), and those of a small card: a list below SMALL px in width or height. */
const LETTERS = 14, LESS = 13, SMALL = { width: 240, height: 110 };
/** The narrowest row with a picture. */
const PICTURED = 260;
/** The list's room on the highest card without a title line, its largest letters, and how much narrower the wider margins of
 * a card with one make the list (direct/fitList.css, design/cardText.css). */
const FLAT = { height: 108, text: 1.08, margins: 12 };

/** What these headlines need in a card, and how each stands in its cell; `em` measures their words (textWidth.ts).
 * `pictures`: they are shown. A small card shows as many as it can, a larger one its pictures and larger letters – but never
 * fewer headlines than a smaller card would. */
export function newsPlan(items: readonly NewsEntry[], pictures: boolean, em: (text: string) => number): { spec: FitSpecOf; shape: (item: NewsEntry, cell: FitCell) => NewsShape } {
  const wordsOf = (text: string) => text.trim().split(/(?<=[\s-])/).map((part): Word => ({ word: em(part.trim()) * 1.01, space: /\s$/.test(part) ? .28 : 0 }));
  const read = (item: NewsEntry) => ({ words: wordsOf(item.title), picture: pictures && !!item.image });
  const all = items.map(read), first = all.slice(0, 8);
  const longest = (of: typeof first, font: number) => font * Math.max(0, ...of.flatMap(({ words }) => words.map(({ word }) => word)));
  const room = (width: number, picture: number, pad: number) => width - pad - (picture ? GAP + picture : pad);
  /** Height of a row that holds each of these headlines and the line under it. */
  const high = (of: typeof first, font: number, width: number, picture: number, pad: number, most = Infinity) => (pad ? .8 * font : 0) + META
    + Math.max(1, ...of.map((item) => Math.min(most, linesOf(item.words, room(width, item.picture ? picture : 0, pad) / font)))) * font * LINE;
  /** The least width of a picture beside the text. */
  const least = (width: number) => Math.min(96, Math.max(56, .22 * width));
  const look = (font: number, picture: boolean): FitSpec => ({ whole: true, alone: true, cols: 3, rows: 8, look: `${font < LETTERS ? "small" : "large"}${picture ? "" : " plain"}`,
    width: Math.min(340, Math.max(longest(first, font) + 2 * PAD, picture ? 280 : 14.6 * font)), height: (width, i) => high([all[i]], font, width, picture ? least(width) : 0, PAD, MOST) });
  /** The best look first; the last holds the most headlines. `bare`: more still, without time and source under them. */
  const looks = [...(pictures ? [look(LETTERS, true), look(LESS, true)] : []), look(LETTERS, false), look(LESS, false)], dense = looks.at(-1)!;
  const bare: FitSpec = { ...dense, height: (width, i) => dense.height(width, i) - META };
  return {
    spec: (box, scale, title) => {
      const held = (spec: FitSpec, width = box.width, height = box.height, text = scale, head = title) => listFit({ width, height }, items.length, spec, text, head).shown;
      const small = box.width < SMALL.width || box.height < SMALL.height, narrow = box.width < PICTURED * scale;
      const able = looks.filter(({ look }) => !(small && look!.startsWith("large")) && !(narrow && !look!.endsWith("plain")));
      let most = held(dense);
      // Room for larger letters and pictures: as many as they leave, but what the widest and the highest small card in this one hold.
      if (!small && most < items.length) most = Math.max(narrow ? 0 : held(able[0]), held(dense, SMALL.width - 1), held(dense, box.width, SMALL.height - 1));
      // Nor fewer than a flat card of the same width, whose lines are a little longer: time and source give way there.
      const flat = title && most < items.length ? held(dense, box.width + FLAT.margins, Math.min(box.height, FLAT.height), Math.min(scale, FLAT.text), false) : 0;
      if (flat > most && held(bare) > most) { most = Math.min(flat, held(bare)); able.push(bare); }
      return { ...(able.find((spec) => held(spec) >= most) ?? dense), most };
    },
    shape: (item, { width, height, lowest = height, alone, look: name = "" }) => {
      const font = name.startsWith("small") ? LESS : LETTERS, own = read(item), of = alone ? [own] : first, pad = alone ? 0 : PAD;
      const over = own.picture && lowest >= 170 && width < 1.6 * lowest && high(of, font, width, 0, pad) + 14 <= .64 * lowest;
      let picture = 0;
      if (own.picture && !over && width >= PICTURED) {
        // As wide as every row can give it (a row's own headline has its room beside the narrowest one).
        for (let size = Math.min(lowest * 4 / 3, .42 * width, 220); !picture && size >= least(width); size -= 6)
          if (longest(of, font) <= room(width, size, pad) && high(of, font, width, size, pad) <= lowest + .5) picture = size;
        if (!picture && (alone ? width >= 300 && height >= 60 : !name.endsWith("plain"))) picture = least(width);
      }
      // Above the text it keeps at least half its width in height before a summary takes room.
      const text = room(width, picture, pad), free = over ? Math.min(.64 * height, height - .5 * width) - 14 : height - (pad ? .8 * font : 0);
      const left = free - linesOf(own.words, text / font) * font * LINE - META;
      const summary = !!item.summary && left >= Math.min(2, linesOf(wordsOf(item.summary), text / (.9 * font))) * .92 * font * 1.32;
      return { picture: Math.round(picture), over, summary };
    },
  };
}

/**
 * `tools`: categories, "mark all read" and refresh, in the sheet of all headlines; `note`: the category that is on;
 * `empty`: why there are none, and what a tap does about it. `failed`: feeds that did not answer (their headlines are
 * missing): named on the card, as the panel's warning does.
 */
export function NewsDirect({ items, feedName, read, when, onRead, onOpenLink, failed, tools, note, empty, pictures }: {
  items: NewsEntry[]; feedName: (id: string) => string; read: ReadonlySet<string>; when: (ms: number) => string;
  onRead: (ids: string[]) => void; onOpenLink: (item: NewsEntry) => void; failed: { id: string; error?: string | null }[];
  tools?: ReactNode; note?: string; empty: ComponentProps<typeof DeviceEmpty>; pictures: boolean;
}) {
  const status: DirectStatus | undefined = failed.length > 0 && items.length > 0 ? { warn: true,
    lines: failed.map((f) => `${feedName(f.id) || f.id}: ${f.error ? t(f.error) : t("Nicht erreichbar")}`),
    short: failed.length === 1 ? [t("1 Feed fehlt"), t("1 fehlt")] : [t("{n} Feeds fehlen", { n: failed.length }), t("{n} fehlen", { n: failed.length })] } : undefined;
  const facts = (item: NewsEntry) => [when(item.published), feedName(item.feedId)].filter(Boolean);
  const plan = newsPlan(items, pictures && items.some((item) => item.image), emWidth(620, LETTERS));
  const entries = items.map((item): FitEntry => {
    const unread = !read.has(item.id), said = facts(item);
    return { key: item.id, className: unread ? "" : "read", label: `${item.title}. ${said.join(", ")}${unread ? ", " + t("ungelesen") : ""}`,
      content: (cell) => {
        const { picture, over, summary } = plan.shape(item, cell);
        return <>
          <span className="fit-text"><strong data-text="" data-lines={cell.alone ? 3 : undefined}>{item.title}</strong>{summary && <span className="fit-rest" data-text="2">{item.summary}</span>}
            <span className="fit-meta" data-gives="">{unread && <i className="news-dot" />}{said.map((fact) => <span key={fact}>{fact}</span>)}</span></span>
          {(over || picture > 0) && <span className={`news-picture${over ? " over" : ""}`} style={over ? undefined : { width: `calc(${picture}px * var(--card-text))` }}>
            <img src={item.image!} alt="" draggable={false} onError={(event) => { event.currentTarget.parentElement!.hidden = true; }} /></span>}
        </>;
      } };
  });
  const detail = (id: string): DirectDetail | null => {
    const item = items.find((i) => i.id === id);
    return item ? { title: item.title, subtitle: facts(item).join(" · "), body: <NewsDetail item={item} onRead={onRead} onOpenLink={onOpenLink} /> } : null;
  };
  return <FitList kind="news" entries={entries} spec={plan.spec} title={t("Nachrichten")} icon={<Newspaper size={20} />} detail={detail} status={status} always atLeast={1}
    count={items.length === 1 ? t("1 Schlagzeile") : t("{n} Schlagzeilen", { n: items.length })} tools={tools} note={note} empty={<DeviceEmpty {...empty} acts />} />;
}

function NewsDetail({ item, onRead, onOpenLink }: { item: NewsEntry; onRead: (ids: string[]) => void; onOpenLink: (item: NewsEntry) => void }) {
  // Reading the details counts as read (once).
  const marked = useRef(false);
  useEffect(() => { if (!marked.current) { marked.current = true; onRead([item.id]); } }, [item.id, onRead]);
  return <div className="info-detail">
    {item.image && <img className="info-detail-picture" src={item.image} alt="" draggable={false} />}
    {item.summary && <p className="info-detail-text">{item.summary}</p>}
    {item.link && /^https?:\/\//i.test(item.link) && <button type="button" className="secondary-button info-detail-action" onClick={() => onOpenLink(item)}>
      <ExternalLink size={16} aria-hidden="true" />{t("Im Browser öffnen")}</button>}
  </div>;
}
