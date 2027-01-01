// Games: the game card (what you play, otherwise your library) and the cover it shares with the library dialog.
import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { Gamepad2, LoaderCircle } from "lucide-react";
import { call } from "../bridge";
import { useDeckActions, useProfile, useSnapshotOf } from "../DeckContext";
import { useLibrary } from "../GamesLibrary";
import { sortGames } from "../gameLibrary";
import { playedText } from "../gamePlayed";
import { coverCache, coverShapes } from "../artworkCache";
import { t } from "../i18n";
import { inCard, lazyPart } from "../lazyPart";
import { notOnPhone } from "../notOnPhone";
import { emWidth } from "../textWidth";
import { hostRole } from "../transport";
import type { Game } from "../types";
import { DeviceLaunchContext } from "../widgetContext";
import { useControlStyleInfo } from "./direct/controlStyle";
import { useDeviceStart } from "./deviceStart";
import { Nothing } from "./Nothing";

// A phone or tablet shows the card its own way at every size: the covers with a sheet of all games, and the game being played
// with how it runs. Loaded only there.
const GamesDirect = lazyPart(() => import("./GamesDirect").then((m) => m.GamesDirect), inCard);
/** The PC's card: the game on its horizon, or the games to start. */
const PanelGames = lazyPart(notOnPhone("gaming/PanelGames.tsx", () => import("../gaming/PanelGames").then((m) => m.PanelGames)), inCard);
const GamePlaying = lazyPart(() => import("./GamesDirect").then((m) => m.GamePlaying), inCard);

/** What the panel's tiles need in a card (CSS px at --font-scale 1; widgets/direct/README.md). */
export const gameNormalSize = { width: 150, height: 210, asked: true } as const;

export type LibraryGame = { id: string; title: string; source: string; lastPlayed?: number | null };
/** `named`: it stands without its name beside it, so a game without a cover has it on its plate. */
export interface CoverProps { game: LibraryGame; named?: boolean }
// Covers are loaded lazily per game and kept for the session (see artworkCache.ts; the backend caches them on disk).
// The widget and the library dialog share one request per game; without a cover the tile shows the initials. (A phone or
// tablet asks its own way: deviceCovers.tsx.)
export function GameCover({ game, named }: CoverProps) {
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
  return <CoverPicture game={game} src={src} named={named} onBroken={() => setSrc(null)} />;
}
/** A cover as it looks (`src` undefined: not known yet, null: there is none). Without one: the program's own symbol, never larger than it is, on a
 * quiet ground of its colour (the PC adds it to the address: GameLibrary.cs SymbolArt), and the game's name or its initials. */
export function CoverPicture({ ref, game, src, named, onShown, onBroken }: CoverProps & { ref?: Ref<HTMLSpanElement>; src: string | null | undefined; onShown?: () => void; onBroken: () => void }) {
  const icon = !!src && /^data:image\/png|\.png(?:[?#]|$)/i.test(src), none = icon || src === null, plate = none && named, ground = icon && /[?&]c=([0-9a-f]{6})\b/.exec(src)?.[1];
  // (The longest word of the name has room in one line.)
  const word = useMemo(() => plate ? Math.max(3, ...game.title.split(/\s+/).map(emWidth(650, 16))) : 0, [plate, game.title]);
  useEffect(() => { if (word) coverShapes.plate(game.id, Math.ceil(word * 13 + 14)); }, [word, game.id]);
  return <span ref={ref} className={`game-cover ${icon ? "is-icon" : ""} ${src === undefined ? "loading" : ""}`} data-plate={plate || undefined}
    style={none ? { ...(ground && { "--tint": `#${ground}` }), ...(plate && { "--word": word.toFixed(2) }) } as CSSProperties : undefined}>
    {src && <img key={src} src={src} alt="" draggable={false}
      onLoad={({ currentTarget: image }) => {
        onShown?.();
        if (icon) { image.style.setProperty("--own", `${Math.round(image.naturalWidth / (window.devicePixelRatio || 1))}px`); return; }
        image.dataset.format = image.naturalWidth > image.naturalHeight * 1.25 ? "wide"
          : image.naturalWidth >= image.naturalHeight * .85 ? "square" : "poster";
        if (image.naturalHeight) coverShapes.tell(game.id, image.naturalWidth / image.naturalHeight);
      }} onError={onBroken} />}
    {plate ? <strong className="game-plate">{game.title}</strong> : !src && <span className="game-initials">{game.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
  </span>;
}
/** The library on a phone or tablet: it only shows and starts games, editing it stays on the PC. A game starts with the tier Launch, over USB or
 * Wi-Fi (R44; the gate says so through DeviceLaunchContext; the host checks it again). */
function DeviceLibrary() {
  const profile = useProfile(), [stamp, setStamp] = useState(0), { games: all } = useLibrary(stamp), [starting, setStarting] = useState("");
  useEffect(() => { const timer = setInterval(() => setStamp((n) => n + 1), 120_000); return () => clearInterval(timer); }, []);
  const favorites = profile.settings.games?.favorites ?? [], games = all ? sortGames(all, "recent", favorites) : null, startable = useContext(DeviceLaunchContext), { refused, notice, start } = useDeviceStart();
  const launch = async (game: LibraryGame) => {
    setStarting(game.id);
    await start(game.id, game.title, () => call("games.launch", { id: game.id }), "games.launch");
    window.setTimeout(() => setStarting((current) => (current === game.id ? "" : current)), 5000);
  };
  const root = useRef<HTMLDivElement>(null);
  useControlStyleInfo("game", root, gameNormalSize);
  const note = (game: LibraryGame) => refused.get(game.id) ?? (starting === game.id ? t("Startet …") : playedText(game.lastPlayed) ?? game.source);
  if (games === null) return <Nothing icon={LoaderCircle} title={t("Spiele werden gesucht …")} />;
  if (!games.length) return <Nothing icon={Gamepad2} title={t("Keine Spiele gefunden")} detail={t("Steam, Epic, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar und von Windows erkannte Spiele werden automatisch gelesen.")} />;
  return <div ref={root} className="games-direct">
    <GamesDirect games={games} favorites={favorites} note={note} starting={starting} refused={refused} onStart={startable ? (game) => void launch(game) : undefined} />
    <span className="sr-only" role="status">{notice}</span>
  </div>;
}
export function GameWidget() {
  const { game } = useSnapshotOf("game");
  if (hostRole() === "panel") return <PanelGames game={game} />;
  return game ? <DeviceGameNow game={game} /> : <DeviceLibrary />;
}
function DeviceGameNow({ game }: { game: Game }) {
  const root = useRef<HTMLDivElement>(null);
  const { size } = useControlStyleInfo("game", root, gameNormalSize);
  return <div ref={root} className="game-playing"><GamePlaying game={game} size={size} /></div>;
}
