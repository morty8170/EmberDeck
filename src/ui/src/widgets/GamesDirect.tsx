// The games card on a phone or tablet: the library as a wall of pictures, and the game being played with its picture, its
// name and how it runs. gamesPlan.ts reckons where everything stands and how large it is. Loaded only there (Games.tsx
// lazyPart), so the panel never loads it.
//
// - Library (GamesDirect): the shared list (direct/FitList.tsx) with pictures. The covers (2 : 3) of a card all have their
//   names beside or below them, or none has: a cover says its name itself. A game without one has a plate with its name. A
//   tap starts the game on the PC (right "Programme starten"); without the right it shows what is known about the game and
//   the way to the right. "Startet …" and a refusal stand on the tile at every size.
// - The game being played (GamePlaying): the picture at the right of the text, above it or in its corner, the name and as
//   many values as have room beside it; numbers are never shortened. A tap opens a sheet with all of them.
import { useCallback, useContext, useMemo, useRef, useState, type CSSProperties } from "react";
import { Gamepad2, Star } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { locale, msg, t } from "../i18n";
import type { Game, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { useLetters } from "./cardLetters";
import type { CardSize } from "./direct/controlStyle";
import { FitList, type DirectDetail, type FitCell, type FitEntry, type FitSpec } from "./direct/FitList";
import type { Measure } from "./direct/lines";
import { CardCover } from "./deviceCovers";
import type { LibraryGame } from "./Games";
import { coverFace, coverWall, playingPlan, type CoverFace, type CoverWall, type GameWords, type PlayingValue } from "./gamesPlan";
import { WidgetSheet } from "./sheet/WidgetSheet";
import "../locales/en-cards-play";
import "./gamesDirect.css";

const px = (value: number) => `${Math.round(value * 10) / 10}px`;

/* ------------------------------------------------ library ------------------------------------------------ */

/** What the shared list shows on a card of this size, and how a game stands in one of its cells: the same for all. */
export function gamesOn(card: CardSize, words: readonly GameWords[], letters: { scale?: number; em?: Measure } = {}): { wall: CoverWall; spec: FitSpec; face: (cell: FitCell) => CoverFace } {
  const wall = coverWall(card, words, letters), shown = words.slice(0, wall.cols * wall.rows), alone = shown.length === 1, faces = new Map<string, CoverFace>();
  // (The wall has worked out the arrangement: the list takes it over.)
  return { wall, spec: { width: 34, height: () => 44, cols: wall.cols, rows: wall.rows, worth: (width) => -width / 8 }, face: ({ width, height, column = width, badge }) => {
    const cell = { width: Math.min(width, column), height }, at = `${cell.width.toFixed(1)} × ${height.toFixed(1)} ${badge}`;
    if (!faces.has(at)) faces.set(at, coverFace(cell, shown, { alone, more: badge ? `+${words.length - 1}` : "", ...letters }));
    return faces.get(at)!;
  } };
}
/** The games known to have no cover, kept while the page is open: a card that comes back is right at once. */
const plainGames = new Set<string>();

export interface GamesDirectProps {
  games: LibraryGame[];
  favorites: readonly string[];
  /** The line under a name: when it was played, "Startet …", why it was refused. */
  note: (game: LibraryGame) => string;
  /** The game that is starting, and the refused ones with the reason: their line always shows. */
  starting: string;
  refused: ReadonlyMap<string, string>;
  /** The widget's own start; not given without the right. */
  onStart?: (game: LibraryGame) => void;
  /** The card's size (controlStyle.ts). */
  size: CardSize | null;
}

export function GamesDirect({ games, favorites, note, starting, refused, onStart, size }: GamesDirectProps) {
  const refusal = useContext(RefusalTextContext);
  const root = useRef<HTMLDivElement>(null), { scale, em } = useLetters(root);
  const [plain, setPlain] = useState<ReadonlySet<string>>(() => new Set(plainGames));
  const onPlain = useCallback((id: string, is: boolean) => {
    if (is) plainGames.add(id); else plainGames.delete(id);
    setPlain((old) => (old.has(id) === is ? old : new Set(plainGames)));
  }, []);
  const { width, height } = size ?? { width: 0, height: 0 };
  const find = (id: string) => games.find((game) => game.id === id), tells = (game: LibraryGame) => refused.has(game.id) || starting === game.id;
  const key = JSON.stringify(games.map((game): GameWords => ({ title: game.title, note: tells(game) ? "" : note(game), plain: plain.has(game.id) })));
  const { words, wall, spec, face } = useMemo(() => { const words = JSON.parse(key) as GameWords[]; return { words, ...gamesOn({ width, height }, words, { scale, em }) }; }, [key, width, height, scale, em]);
  const entries = games.map((game, i): FitEntry => {
    const said = tells(game);
    return { key: game.id, className: starting === game.id ? "starting" : undefined,
      label: [onStart ? t("{title} starten", { title: game.title }) : t("{title} – Details", { title: game.title }), note(game)].filter(Boolean).join(". "),
      content: (cell) => {
        const place = cell.sheet ? coverFace(cell, [words[i]], { scale, em }) : face(cell), { form, cover } = place, side = form === "side", bare = form === "bare";
        // The name on a plate has all of it where the sign above it has no room.
        const plate = bare && words[i].plain, name = <strong data-text="">{game.title}</strong>, more = cell.badge && <i aria-hidden="true">+{games.length - 1}</i>;
        return <span className="game-pick" data-form={form} style={{ "--w": (plate ? place.plate : cover.width).toFixed(1), "--h": cover.height.toFixed(1), "--tall": place.tall.toFixed(1), "--type": place.letters, "--lines": place.lines } as CSSProperties}>
          <span className="game-face" data-plate={plate ? place.sign ? "sign" : "name" : undefined}><CardCover game={game} onPlain={onPlain} />{plate && <span className="fit-text">{name}</span>}
            {favorites.includes(game.id) && cover.width * scale >= 50 && <Star className="game-star" fill="currentColor" aria-hidden="true" />}
            {said && !side && <span className="game-said" data-said=""><span data-text="2">{note(game)}</span></span>}
            {bare && more}</span>
          {!bare && <span className="fit-text">{name}
            {side && said ? <span className="fit-rest" data-text="2" data-said="">{note(game)}</span>
              : (place.noted && !said || more) && <span className="game-note">{place.noted && !said && <span>{note(game)}</span>}{more}</span>}</span>}
        </span>;
      } };
  });
  const detail = (id: string): DirectDetail | null => {
    const game = find(id);
    return game ? { title: game.title, subtitle: [...new Set([game.source, note(game)])].filter(Boolean).join(" · "),
      body: <div className="game-facts"><CardCover game={game} /><p>{refusal?.("games.launch") ?? t("Für dieses Gerät nicht freigegeben.")}</p></div> } : null;
  };
  return <div ref={root} className="games-wall" data-form={wall.form} style={{ "--across": px(wall.across), "--down": px(wall.down) } as CSSProperties}><FitList kind="games" entries={entries} spec={spec} title={t("Deine Spiele")} icon={<Gamepad2 size={20} />}
    count={t("{n} Spiele", { n: games.length })} detail={detail}
    onPick={onStart ? (id) => { const game = find(id); if (game) onStart(game); } : undefined} /></div>;
}

/* ------------------------------------------- the game being played ------------------------------------------- */

const LOW1 = msg("1 % Low"), LOW01 = msg("0,1 % Low");

/** The values the PC measures, most important first; none while it measures nothing. */
export function playingValues(fps: Snapshot["fps"]): PlayingValue[] {
  const number = (value: number, digits = 0) => value.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (fps?.value == null) return [];
  return [{ key: "fps", label: "FPS", value: number(fps.value) },
    ...(fps.low1 != null ? [{ key: "low1", label: t(LOW1), value: number(fps.low1) }] : []),
    ...(fps.low01 != null ? [{ key: "low01", label: t(LOW01), value: number(fps.low01) }] : []),
    ...(fps.frameTime != null ? [{ key: "time", label: t("Frametime"), value: number(fps.frameTime, 1), unit: "ms" }] : [])];
}

/** The time of the last frames as a line, from nothing to twice the usual time: level is smooth, a hitch stands out.
 * `named`: with its name (not where the number of the same name stands right above it). */
function FrameLine({ frames, named = true }: { frames: number[]; named?: boolean }) {
  const top = Math.max(...frames, 2 * frames.reduce((sum, ms) => sum + ms, 0) / frames.length) || 1;
  const points = frames.map((ms, i) => `${(i / (frames.length - 1) * 100).toFixed(1)},${(31 - ms / top * 30).toFixed(1)}`).join(" ");
  return <span className="game-frames">{named && <small>{t("Frametime")}</small>}
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polygon points={`0,32 ${points} 100,32`} /><polyline points={points} /></svg>
  </span>;
}
/** Stands for a frame rate the PC does not measure where the reason has no room. */
const dash: PlayingValue = { key: "fps", label: "FPS", value: "–" };

export function GamePlaying({ game, size }: { game: Game; size: CardSize | null }) {
  const { fps } = useSnapshotOf("fps");
  const [open, setOpen] = useState(false);
  // The address of a wide picture that did not load.
  const [broken, setBroken] = useState<string | null>();
  const button = useRef<HTMLButtonElement>(null), { scale, em, bold } = useLetters(button);
  const { width, height } = size ?? { width: 0, height: 0 }, { title } = game, wide = !!game.artwork && broken !== game.artwork, values = playingValues(fps), frames = values.length ? fps?.frames ?? [] : [], line = frames.length > 1;
  // Why there is no frame rate, in the PC's words; while it is only not known yet: where the game comes from.
  const say = t("Du spielst"), why = !values.length && fps?.status ? t(fps.status) : "", instead = values.length ? "" : why || game.source || "";
  // (Planned anew only where a number gets a digit more, not with every frame rate.)
  const key = JSON.stringify(values.map((value) => ({ ...value, value: value.value.replace(/\d/g, "0") })));
  const { plan, dashed } = useMemo(() => {
    const of = (values: PlayingValue[], why = "") => playingPlan({ width, height }, title, values, { scale, frames: line, why, wide, say, em, bold });
    const plan = of(JSON.parse(key), instead), short = instead ? of(why ? [dash] : []) : plan;
    // (Words that would cost the picture its place or the name a part give way to the dash; the sheet has them.)
    return short === plan || plan.words && plan.place !== "none" && plan.read >= short.read ? { plan, dashed: false } : { plan: short, dashed: !!why };
  }, [key, width, height, title, scale, em, bold, line, why, instead, wide, say]);
  const shown = dashed ? [dash] : values.slice(0, plan.values), { place, picture } = plan, named = plan.form !== "lines" || shown.at(-1)?.key !== "time";
  return <>
    <button ref={button} type="button" className="game-now" data-place={place} data-form={plan.form} onClick={() => setOpen(true)}
      style={{ "--w": px(picture.width), "--h": px(picture.height), "--pad": px(plan.pad), "--above": px(plan.above), "--apart": px(plan.apart), "--name": px(plan.name), "--lines": plan.lines, "--value": px(plan.value), "--rest": px(plan.rest),
        "--small": px(plan.small), "--line": px(plan.curve + (named ? 0 : plan.small)), "--others": Math.max(1, plan.values - 1) } as CSSProperties}
      aria-label={[t("{title} – Details", { title }), values[0] ? `${values[0].value} FPS` : why].filter(Boolean).join(". ")}>
      {place !== "none" && <span className="game-now-picture" data-poster={plan.poster || undefined}>
        {wide && <img className="game-now-art" src={game.artwork!} alt="" draggable={false} onError={() => setBroken(game.artwork)} />}
        {(plan.poster || !wide) && <CardCover game={game} />}
      </span>}
      <span className="game-now-text">
        <span className="game-now-name">
          {plan.head && <small><Gamepad2 aria-hidden="true" />{say}</small>}
          <strong title={title}>{title}</strong>
        </span>
        {plan.words && <span className="game-now-why">{instead}</span>}
        {shown.length > 0 && <span className="game-now-values">
          {shown.map(({ key, label, value, unit }) => <span key={key}><b>{value}{unit && <i>{unit}</i>}</b><small>{label}</small></span>)}
        </span>}
        {plan.curve > 0 && line && <FrameLine frames={frames} named={named} />}
      </span>
    </button>
    {open && <WidgetSheet title={title} subtitle={[say, game.source].filter(Boolean).join(" · ")} icon={<Gamepad2 size={20} />} returnFocus={button} onClose={() => setOpen(false)}>
      <div className="game-facts">
        {wide && <img className="game-facts-art" src={game.artwork!} alt="" draggable={false} />}
        {values.length > 0 && <dl>{values.map(({ key, label, value, unit }) => <div key={key}><dt>{label}</dt><dd>{value}{unit && ` ${unit}`}</dd></div>)}</dl>}
        {line && <FrameLine frames={frames} />}
        {why && <p>{why}</p>}
      </div>
    </WidgetSheet>}
  </>;
}
