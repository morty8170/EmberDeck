// Games: the game card (what you play, otherwise your library) and the cover it shares with the library dialog.
import { useContext, useEffect, useRef, useState, type Ref } from "react";
import { Gamepad2, LayoutGrid, LoaderCircle, Plus, Star } from "lucide-react";
import { call } from "../bridge";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { GamesLibraryDialog, useLaunch, useLibrary } from "../GamesLibrary";
import { sortGames } from "../gameLibrary";
import { coverCache } from "../artworkCache";
import { locale, t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { hostRole } from "../transport";
import type { Game } from "../types";
import { DeviceLaunchContext } from "../widgetContext";
import { useControlStyleInfo } from "./direct/controlStyle";
import { useDeviceStart } from "./deviceStart";
import { Nothing } from "./Nothing";
import { useFitEntries } from "./panelRoom";

// A phone or tablet shows the card its own way at every size: pictures with their names, and the game being played with
// how it runs. Loaded only there.
const GamesDirect = lazyPart(() => import("./GamesDirect").then((m) => m.GamesDirect), inCard);
const GamePlaying = lazyPart(() => import("./GamesDirect").then((m) => m.GamePlaying), inCard);

/** What the panel's tiles need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const gameNormalSize = { width: 150, height: 210, asked: true } as const;

export type LibraryGame = { id: string; title: string; source: string; lastPlayed?: number | null };
const playedAgo = (seconds: number) => {
  const days = Math.floor((Date.now() / 1000 - seconds) / 86_400);
  return days <= 0 ? t("Heute gespielt") : days === 1 ? t("Gestern gespielt") : days < 30 ? t("Vor {days} Tagen", { days: days }) : new Date(seconds * 1000).toLocaleDateString(locale(), { month: "short", year: "numeric" });
};
/** `onPlain` hears whether a game has a cover of its own (2 : 3): a device's card then writes its name on the plate. */
export interface CoverProps { game: LibraryGame; onPlain?: (id: string, plain: boolean) => void }
// Covers are loaded lazily per game and kept for the session (see artworkCache.ts; the backend caches them on disk).
// The widget and the library dialog share one request per game; without a cover the tile shows the initials. (A phone or
// tablet asks its own way: deviceCovers.tsx.)
export function GameCover({ game, onPlain }: CoverProps) {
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
  return <CoverPicture game={game} src={src} onPlain={onPlain} onBroken={() => setSrc(null)} />;
}
/** A cover as it looks: its picture, else the initials of the game (`src` undefined: not known yet, null: there is none). */
export function CoverPicture({ ref, game, src, onPlain, onShown, onBroken }: CoverProps & { ref?: Ref<HTMLSpanElement>; src: string | null | undefined; onShown?: () => void; onBroken: () => void }) {
  // A program icon instead of a cover (PNG, as address or data URI) is shown smaller.
  const icon = !!src && /^data:image\/png|\.png(?:[?#]|$)/i.test(src), none = icon || src !== undefined && !src;
  useEffect(() => { if (none) onPlain?.(game.id, true); }, [none, game.id, onPlain]);
  return <span ref={ref} className={`game-cover ${icon ? "is-icon" : ""} ${src === undefined ? "loading" : ""}`}>
    {src ? <img key={src} src={src} alt="" draggable={false}
      onLoad={({ currentTarget: image }) => {
        onShown?.();
        if (icon) return;
        image.dataset.format = image.naturalWidth > image.naturalHeight * 1.25 ? "wide"
          : image.naturalWidth >= image.naturalHeight * .85 ? "square" : "poster";
        onPlain?.(game.id, image.dataset.format !== "poster");
      }} onError={onBroken} /> :
      <span className="game-initials">{game.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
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
  const startable = useContext(DeviceLaunchContext);
  const { refused, notice, start } = useDeviceStart();
  const launch = async (game: LibraryGame) => {
    setStarting(game.id);
    if (device) await start(game.id, game.title, () => call("games.launch", { id: game.id }), "games.launch"); else await launchGame(game);
    window.setTimeout(() => setStarting((current) => (current === game.id ? "" : current)), 5000);
  };
  const dialog = open && !device && <GamesLibraryDialog onClose={() => setOpen(false)} />;
  const root = useRef<HTMLDivElement>(null), rows = useFitEntries();
  const { size } = useControlStyleInfo("game", root, gameNormalSize);
  const note = (game: LibraryGame) => refused.get(game.id) ?? (starting === game.id ? t("Startet …") : game.lastPlayed ? playedAgo(game.lastPlayed) : game.source);
  if (games === null) return <Nothing icon={LoaderCircle} title={t("Spiele werden gesucht …")} />;
  if (!games.length) return <><Nothing icon={Gamepad2} title={t("Keine Spiele gefunden")} detail={t("Steam, Epic, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar und von Windows erkannte Spiele werden automatisch gelesen.")}
    action={() => setOpen(true)} actionLabel={t("Spiel selbst hinzufügen")} actionIcon={Plus} />{dialog}</>;
  if (device) return <div ref={root} className="games-direct">
    <GamesDirect games={games} favorites={favorites} note={note} starting={starting} refused={refused} size={size} onStart={startable ? (game) => void launch(game) : undefined} />
    <span className="sr-only" role="status">{notice}</span>
  </div>;
  return <div ref={root} className="game-library">
    <div className="game-library-head"><span title={t("Deine Spiele")}>{t("Deine Spiele")}</span><small>{games.length}</small>
      <button className="text-button game-library-all" onClick={() => setOpen(true)}><LayoutGrid size={15} />{t("Bibliothek")}</button></div>
    <div ref={rows} className="game-grid">
      {games.map((game) => <button key={game.id} className={`game-tile ${starting === game.id ? "starting" : ""} ${favorites.includes(game.id) ? "favorite" : ""}`} onClick={() => void launch(game)} aria-label={t("{title} starten", { title: game.title })}>
        <GameCover game={game} />
        <span className="game-tile-title">{favorites.includes(game.id) && <Star size={12} fill="currentColor" />}{game.title}</span>
        <small>{note(game)}</small>
      </button>)}
    </div>
    {dialog}
  </div>;
}
export function GameWidget() {
  const snapshot = useSnapshotOf("game");
  const game = snapshot.game;
  if (!game) return <GameLibrary />;
  return hostRole() === "panel" ? <GameNow game={game} /> : <DeviceGameNow game={game} />;
}
function DeviceGameNow({ game }: { game: Game }) {
  const root = useRef<HTMLDivElement>(null);
  const { size } = useControlStyleInfo("game", root, gameNormalSize);
  return <div ref={root} className="game-playing"><GamePlaying game={game} size={size} /></div>;
}
function GameNow({ game }: { game: Game }) {
  return <div className="game-card">
    {game?.artwork && <img className="game-art" src={game.artwork} alt={game.title}/>}
    <div className="game-caption"><span><Gamepad2 size={19}/>{game ? t("Du spielst") : "Gaming"}</span>
      <h2 title={game?.title}>{game?.title || t("Bereit für dein Spiel")}</h2><p>{game ? game.source : t("Spiele aus Steam und Epic werden automatisch erkannt.")}</p></div>
  </div>;
}
