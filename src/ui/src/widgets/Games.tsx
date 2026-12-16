// Games: the game card (what you play, otherwise your library) and the cover it shares with the library dialog.
import { useContext, useEffect, useId, useRef, useState } from "react";
import { Gamepad2, LayoutGrid, LoaderCircle, Plus, Star } from "lucide-react";
import { call } from "../bridge";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { GamesLibraryDialog, useLaunch, useLibrary } from "../GamesLibrary";
import { sortGames } from "../gameLibrary";
import { coverCache } from "../artworkCache";
import { locale, t } from "../i18n";
import { hostRole } from "../transport";
import type { Game } from "../types";
import { DeviceLaunchContext } from "../widgetContext";
import { Empty } from "./Basics";
import { useControlStyle } from "./direct/controlStyle";
import { useDeviceStart } from "./deviceStart";
// On a phone or tablet with direct controls (widgets/infoDirect.tsx): the library as whole rows with "+N", the game being
// played opens its details with a tap.
import { GameOpen, GamesDirect } from "./infoDirectParts";

/** What the library's tiles need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const gameNormalSize = { width: 300, height: 220 } as const;

export type LibraryGame = { id: string; title: string; source: string; lastPlayed?: number | null };
const playedAgo = (seconds: number) => {
  const days = Math.floor((Date.now() / 1000 - seconds) / 86_400);
  return days <= 0 ? t("Heute gespielt") : days === 1 ? t("Gestern gespielt") : days < 30 ? t("Vor {days} Tagen", { days: days }) : new Date(seconds * 1000).toLocaleDateString(locale(), { month: "short", year: "numeric" });
};
// Covers are loaded lazily per game and kept for the session (see artworkCache.ts; the backend caches them on disk).
// The widget and the library dialog share one request per game; without a cover the tile shows the initials.
export function GameCover({ game }: { game: LibraryGame }) {
  const { run } = useDeckActions();
  const [src, setSrc] = useState(coverCache.get(game.id));
  const generation = coverCache.generation;
  useEffect(() => {
    if (coverCache.has(game.id)) { setSrc(coverCache.get(game.id)); return; }
    let live = true;
    void coverCache.load(game.id, () => run("games.cover", { id: game.id }, { quiet: true })).then((value) => {
      if (live) setSrc(value);
    });
    return () => { live = false; };
  }, [game.id, run, generation]);
  // A program icon instead of a cover (PNG, as address or data URI) is shown smaller.
  const icon = !!src && /^data:image\/png|\.png(\?|$)/.test(src);
  return <span className={`game-cover ${icon ? "is-icon" : ""} ${src === undefined ? "loading" : ""}`}>
    {src ? <img src={src} alt="" draggable={false} /> : <span className="game-initials">{game.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
  </span>;
}
export function GameLibrary() {
  const profile = useProfile();
  const [stamp, setStamp] = useState(0);
  const { games: all } = useLibrary(stamp);
  const launchGame = useLaunch();
  const [starting, setStarting] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => { const timer = setInterval(() => setStamp((n) => n + 1), 120_000); return () => clearInterval(timer); }, []);
  const favorites = profile.settings.games?.favorites ?? [];
  const games = all ? sortGames(all, "recent", favorites) : null;
  // A phone or the preview only shows the library: editing it stays on the PC, and a game starts from a device only with
  // the tier Launch, over USB or Wi-Fi (R44; the gate says so through DeviceLaunchContext; the host checks it again).
  const device = hostRole() !== "panel";
  const startable = useContext(DeviceLaunchContext) || !device;
  const { refused, notice, start } = useDeviceStart();
  const noteId = useId();
  const launch = async (game: LibraryGame) => {
    setStarting(game.id);
    if (device) await start(game.id, game.title, () => call("games.launch", { id: game.id }), "games.launch"); else await launchGame(game);
    window.setTimeout(() => setStarting((current) => (current === game.id ? "" : current)), 5000);
  };
  const dialog = open && !device && <GamesLibraryDialog onClose={() => setOpen(false)} />;
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("game", root, gameNormalSize) === "direct";
  const note = (game: LibraryGame) => refused.get(game.id) ?? (starting === game.id ? t("Startet …") : game.lastPlayed ? playedAgo(game.lastPlayed) : game.source);
  if (games === null) return <Empty icon={LoaderCircle} title={t("Spiele werden gesucht …")} />;
  if (!games.length) return <><Empty icon={Gamepad2} title={t("Keine Spiele gefunden")} detail={t("Steam, Epic, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar und von Windows erkannte Spiele werden automatisch gelesen.")} />
    {!device && <button className="text-button library-open-empty" onClick={() => setOpen(true)}><Plus size={15} />{t("Spiel selbst hinzufügen")}</button>}{dialog}</>;
  const tile = (game: LibraryGame, index: number) => <>
    <GameCover game={game} />
    <span className="game-tile-title">{favorites.includes(game.id) && <Star size={12} fill="currentColor" />}{game.title}</span>
    <small id={`${noteId}-${index}`}>{note(game)}</small>
  </>;
  if (direct) return <div ref={root} className="game-library info-direct">
    <div className="game-library-head"><span>{t("Deine Spiele")}</span><small>{games.length}</small></div>
    <GamesDirect games={games} note={note} onStart={startable ? (game) => void launch(game) : undefined} />
    {device && <span className="sr-only" role="status">{notice}</span>}
  </div>;
  return <div ref={root} className="game-library">
    <div className="game-library-head"><span>{t("Deine Spiele")}</span><small>{games.length}</small>
      {!device && <button className="text-button game-library-all" onClick={() => setOpen(true)}><LayoutGrid size={15} />{t("Bibliothek")}</button>}</div>
    <div className="game-grid">
      {games.map((game, index) => !startable
        ? <div key={game.id} className={`game-tile ${favorites.includes(game.id) ? "favorite" : ""}`}>{tile(game, index)}</div>
        : <button key={game.id} className={`game-tile ${starting === game.id ? "starting" : ""} ${favorites.includes(game.id) ? "favorite" : ""}`} onClick={() => void launch(game)} aria-label={t("{title} starten", { title: game.title })}
          aria-describedby={refused.has(game.id) ? `${noteId}-${index}` : undefined}>
          {tile(game, index)}</button>)}
    </div>
    {device && <span className="sr-only" role="status">{notice}</span>}
    {dialog}
  </div>;
}
export function GameWidget() {
  const snapshot = useSnapshotOf("game");
  const game = snapshot.game;
  if (!game) return <GameLibrary />;
  return <GameNow game={game} />;
}
function GameNow({ game }: { game: Game }) {
  const root = useRef<HTMLDivElement>(null);
  const direct = useControlStyle("game", root, gameNormalSize) === "direct";
  return <div ref={root} className="game-card">
    {game?.artwork && <img className="game-art" src={game.artwork} alt={game.title}/>}
    <div className="game-caption"><span><Gamepad2 size={19}/>{game ? t("Du spielst") : "Gaming"}</span>
      <h2>{game?.title || t("Bereit für dein Spiel")}</h2><p>{game ? game.source : t("Spiele aus Steam und Epic werden automatisch erkannt.")}</p></div>
    {direct && <GameOpen game={game} />}
  </div>;
}
