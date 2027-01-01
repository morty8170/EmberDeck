// The games card on a phone or tablet: the covers to start, and the game being played with its picture, its name and its frame rate. Loaded only there
// (Games.tsx lazyPart), so the panel never loads it.
//
// - Library (GamesDirect): the shelf of covers every games card has (gaming/Shelf.tsx); "+N" opens the sheet with all games and their names
//   (gaming/GamesSheet.tsx). A tap starts the game on the PC (right "Programme starten"); without the right it shows what is known about the
//   game and the way to the right. "Startet …" and a refusal stand on the cover.
// - The game being played (GamePlaying): the picture at the right of the text, above it or in its corner, the name and as
//   many values as have room beside it; numbers are never shortened. A tap opens a sheet with all of them.
import { useContext, useMemo, useRef, useState, type CSSProperties } from "react";
import { Gamepad2 } from "lucide-react";
import { useSnapshotOf } from "../DeckContext";
import { locale, msg, t } from "../i18n";
import type { Game, Snapshot } from "../types";
import { RefusalTextContext } from "../widgetContext";
import { useLetters } from "./cardLetters";
import type { CardSize } from "./direct/controlStyle";
import { CardCover } from "./deviceCovers";
import type { LibraryGame } from "./Games";
import { playingPlan, type PlayingValue } from "./gamesPlan";
import { WidgetSheet } from "./sheet/WidgetSheet";
import { useElementSize } from "../featureHooks";
import { GamesSheet } from "../gaming/GamesSheet";
import { Horizon } from "../gaming/Land";
import { Shelf } from "../gaming/Shelf";
import { useLine } from "../gaming/values";
import "../locales/en-gaming";
import "../locales/en-cards-play";
import "./gamesDirect.css";

const px = (value: number) => `${Math.round(value * 10) / 10}px`;

/* ------------------------------------------------ library ------------------------------------------------ */

export interface GamesDirectProps {
  games: LibraryGame[];
  favorites: readonly string[];
  /** When it was played, "Startet …", why it was refused. */
  note: (game: LibraryGame) => string;
  /** The game that is starting, and the refused ones with the reason: these words stand on the cover. */
  starting: string;
  refused: ReadonlyMap<string, string>;
  /** The widget's own start; not given without the right. */
  onStart?: (game: LibraryGame) => void;
}

export function GamesDirect({ games, favorites, note, starting, refused, onStart }: GamesDirectProps) {
  const refusal = useContext(RefusalTextContext), [all, setAll] = useState(false), [open, setOpen] = useState<string | null>(null), opener = useRef<HTMLElement | null>(null);
  const label = (game: LibraryGame) => [onStart ? t("{title} starten", { title: game.title }) : t("{title} – Details", { title: game.title }), note(game)].filter(Boolean).join(". "), shown = games.find((game) => game.id === open);
  const pick = (game: LibraryGame) => { if (onStart) { onStart(game); return; } opener.current = document.activeElement as HTMLElement | null; setAll(false); setOpen(game.id); };
  return <><Shelf games={games} favorites={favorites} cover={(game) => <CardCover game={game} named />} label={label} onPick={pick} said={(game) => (refused.has(game.id) || starting === game.id ? note(game) : undefined)}
    more="rest" all={{ label: t("Alle Spiele"), open: (from) => { opener.current = from; setAll(true); } }} />
    {all && <GamesSheet games={games} note={note} label={label} onPick={pick} returnFocus={opener} onClose={() => setAll(false)} />}
    {shown && <WidgetSheet title={shown.title} subtitle={[...new Set([shown.source, note(shown)])].filter(Boolean).join(" · ")} icon={<Gamepad2 size={20} />} returnFocus={opener} onClose={() => setOpen(null)}>
      <div className="game-facts"><CardCover game={shown} /><p>{refusal?.("games.launch") ?? t("Für dieses Gerät nicht freigegeben.")}</p></div></WidgetSheet>}
  </>;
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
/** The last ten minutes with their lowest point, as on the Gaming page. Nothing where the PC does not say (no game yet, or the data area "System" is off). */
function Minutes() {
  const root = useRef<HTMLDivElement>(null), { width } = useElementSize(root), line = useLine("fps");
  return <div ref={root} className="gm-strip" hidden={!line.track}>{line.track && width > 0 && <Horizon line={line} width={width} height={112} side={2} font={14} floor={24} short={width < 420} />}</div>;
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
  const playing = t("Du spielst"), why = !values.length && fps?.status ? t(fps.status) : "", instead = values.length ? "" : why || game.source || "";
  // (Planned anew only where a number gets a digit more, not with every frame rate.)
  const key = JSON.stringify(values.map((value) => ({ ...value, value: value.value.replace(/\d/g, "0") })));
  const { plan, dashed } = useMemo(() => {
    const of = (values: PlayingValue[], why = "") => playingPlan({ width, height }, title, values, { scale, frames: line, why, wide, say: playing, em, bold });
    const plan = of(JSON.parse(key), instead), short = instead ? of(why ? [dash] : []) : plan;
    // (Words that would cost the picture its place or the name a part give way to the dash; the sheet has them.)
    return short !== plan && !(plan.words && plan.place !== "none" && plan.read >= short.read) ? { plan: short, dashed: !!why } : { plan, dashed: false };
  }, [key, width, height, title, scale, em, bold, line, why, instead, wide, playing]);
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
          {plan.head && <small><Gamepad2 aria-hidden="true" />{playing}</small>}
          <strong title={title}>{title}</strong>
        </span>
        {plan.words && <span className="game-now-why">{instead}</span>}
        {shown.length > 0 && <span className="game-now-values">
          {shown.map(({ key, label, value, unit }) => <span key={key}><b>{value}{unit && <i>{unit}</i>}</b><small>{label}</small></span>)}
        </span>}
        {plan.curve > 0 && line && <FrameLine frames={frames} named={named} />}
      </span>
    </button>
    {open && <WidgetSheet title={title} subtitle={[playing, game.source].filter(Boolean).join(" · ")} icon={<Gamepad2 size={20} />} returnFocus={button} onClose={() => setOpen(false)}>
      <div className="game-facts">
        {wide && <img className="game-facts-art" src={game.artwork!} alt="" draggable={false} />}
        {values.length > 0 && <dl>{values.map(({ key, label, value, unit }) => <div key={key}><dt>{label}</dt><dd>{value}{unit && ` ${unit}`}</dd></div>)}</dl>}
        <Minutes />
        {line && <FrameLine frames={frames} />}
        {why && <p>{why}</p>}
      </div>
    </WidgetSheet>}
  </>;
}
