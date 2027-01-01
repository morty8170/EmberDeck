// The game card on the PC: while a game runs its picture ends at the horizon of the last ten minutes, with the frame rate and its 1 % low on it and
// its name below (as on the Gaming page, in small: cardPlan.ts); else the person's games to start. Loaded with the first card of that kind, never
// on a phone or tablet (widgets/GamesDirect.tsx is theirs).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Gamepad2, LoaderCircle, Plus } from "lucide-react";
import { useProfile } from "../DeckContext";
import { cardTextScale, useElementSize } from "../featureHooks";
import { FitLabel } from "../FitLabel";
import { GamesLibraryDialog, useLaunch, useLibrary } from "../GamesLibrary";
import { sortGames } from "../gameLibrary";
import { playedText } from "../gamePlayed";
import { t } from "../i18n";
import "../locales/en-cards-play";
import "../locales/en-gaming";
import { emWidth } from "../textWidth";
import type { Game } from "../types";
import { GameCover, type LibraryGame } from "../widgets/Games";
import { Nothing } from "../widgets/Nothing";
import { cardPlan } from "./cardPlan";
import { Horizon } from "./Land";
import { Low, lowWide } from "./Parts";
import { Shelf } from "./Shelf";
import { useLine, useRate } from "./values";
import "./gameCard.css";

export function PanelGames({ game }: { game?: Game | null }) {
  return game ? <GameNow game={game} /> : <GameLibrary />;
}
function GameNow({ game }: { game: Game }) {
  const root = useRef<HTMLDivElement>(null), { width, height } = useElementSize(root), { fontScale } = useProfile().settings, [text, setText] = useState(1);
  useLayoutEffect(() => { if (root.current) setText(cardTextScale(root.current) || 1); }, [width, height, fontScale]);
  const { fps, low1, low01 } = useRate(), digits = fps === null ? 0 : String(fps).length, digit = useMemo(() => Math.max(.5, emWidth(680, 100)("0") - .02), []);
  const plan = cardPlan({ width: width || 285, height: height || 168, text, digits, digit, words: low1 === null ? 0 : lowWide(digits) }), line = useLine(digits && plan.form === "scene" ? "fps" : null);
  const words = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(" · "), low = low1 !== null && `${t("1 % Low")} ${low1}`, lowest = low01 !== null && `${t("0,1 % Low")} ${low01}`;
  // The longest wording that has room; the 1 % low stands here only where the number leaves it none.
  const own = plan.low !== "beside" && low, small = digits ? [words(own, lowest, game.source), words(own, lowest), own || lowest || "", ""] : [game.source, ""];
  return <div ref={root} className="gm-card" data-form={plan.form} data-measured={digits ? "" : undefined} role="group" aria-label={words(t("Du spielst"), game.title, fps !== null && `${fps} FPS`, low, game.source)}
    style={{ "--ground": `${plan.ground}px`, "--land": `${plan.land}px`, "--mega": `${plan.mega}px`, "--unit": `${plan.unit}px`, "--word": `${plan.word}px`, "--title": `${plan.title}px`, "--small": `${plan.small}px`, "--side": `${plan.pad}px`, "--lines": plan.lines, "--dark": `${Math.round(plan.dark * 100)}%` } as CSSProperties}>
    <div className="gm-art" aria-hidden="true">{game.artwork && <div className="gm-picture" style={{ backgroundImage: `url("${game.artwork}")` }} />}</div><div className="gm-shade" aria-hidden="true" />
    {digits > 0 && <div className="gm-number"><strong className="gm-mega">{fps}</strong><div className="gm-beside"><span className="gm-unit">FPS</span>{plan.low === "beside" && low1 !== null && <Low value={low1} />}</div></div>}
    {plan.form === "scene" && <Horizon line={line} width={width || 285} height={plan.land} side={plan.pad} font={plan.small} floor={plan.axis ? plan.small * 1.4 : 5} plain={!plan.axis} short={width < 420} />}
    <div className="gm-name">
      {plan.above && <span className="gm-said"><Gamepad2 aria-hidden="true" />{t("Du spielst")}</span>}
      <h2 title={game.title}>{game.title}</h2>
      {plan.under && small[0] && <p><FitLabel options={small} /></p>}
    </div>
  </div>;
}

export function GameLibrary() {
  const favorites = useProfile().settings.games?.favorites ?? [], [stamp, setStamp] = useState(0), { games: all } = useLibrary(stamp), launchGame = useLaunch(), [starting, setStarting] = useState(""), [open, setOpen] = useState(false);
  useEffect(() => { const timer = setInterval(() => setStamp((n) => n + 1), 120_000); return () => clearInterval(timer); }, []);
  const games = all ? sortGames(all, "recent", favorites) : null;
  const launch = async (game: LibraryGame) => { setStarting(game.id); await launchGame(game); window.setTimeout(() => setStarting((current) => (current === game.id ? "" : current)), 5000); };
  const dialog = open && <GamesLibraryDialog onClose={() => setOpen(false)} />, said = (game: LibraryGame) => (starting === game.id ? t("Startet …") : undefined);
  if (games === null) return <Nothing icon={LoaderCircle} title={t("Spiele werden gesucht …")} />;
  if (!games.length) return <><Nothing icon={Gamepad2} title={t("Keine Spiele gefunden")} detail={t("Steam, Epic, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar und von Windows erkannte Spiele werden automatisch gelesen.")}
    action={() => setOpen(true)} actionLabel={t("Spiel selbst hinzufügen")} actionIcon={Plus} />{dialog}</>;
  return <div className="game-library" role="group" aria-label={t("Deine Spiele")}>
    <Shelf games={games} favorites={favorites} cover={(game) => <GameCover game={game} named />} said={said} label={(game) => `${t("{title} starten", { title: game.title })}, ${said(game) ?? playedText(game.lastPlayed) ?? game.source}`}
      onPick={(game) => void launch(game)} more="always" all={{ label: t("Bibliothek"), open: () => setOpen(true) }} />
    {dialog}
  </div>;
}
