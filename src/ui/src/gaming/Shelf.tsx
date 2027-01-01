// Games to start as their covers alone, the same on every games card and on the Gaming page, on the PC, a phone and a tablet: whole pictures of one
// height side by side (shelfPlan.ts says where), a favourite with its star, a friend who plays it with their face. A cover says its name itself; it
// stays the button's spoken name and its tooltip, and a game without a cover has it on its plate (widgets/Games.tsx CoverPicture). The last
// tile leads to all games, where every name can be read.
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { LayoutGrid, Star } from "lucide-react";
import { coverShapes } from "../artworkCache";
import { initials } from "../discord/people";
import { useElementSize } from "../featureHooks";
import type { LibraryEntry } from "../gameLibrary";
import { t } from "../i18n";
import type { Friend } from "../SteamFriends";
import { shelf, type ShelfAsk, type ShelfTile } from "./shelfPlan";
import "./shelf.css";

/** Who stands beside the covers hears how high they are together (px). */
export const ShelfHeight = createContext<((high: number) => void) | undefined>(undefined);

const place = ({ x, y, width, height }: ShelfTile): CSSProperties => ({ left: x, top: y, width, height, "--r": `${Math.min(14, height * .075).toFixed(1)}px` }) as CSSProperties;

export interface ShelfProps {
  games: readonly LibraryEntry[]; favorites?: readonly string[];
  cover: (game: LibraryEntry) => ReactNode;
  /** What a tap does, in words, and what else is known of the game: the button's name. */
  label: (game: LibraryEntry) => string; onPick: (game: LibraryEntry) => void;
  /** Stands on the cover: "Startet …", why it was refused. */
  said?: (game: LibraryEntry) => string | undefined;
  /** The friend who plays it now. */
  friend?: (game: LibraryEntry) => Friend | undefined;
  more: ShelfAsk["more"]; align?: ShelfAsk["align"];
  /** The last tile: its name, its words below the sign (else how many more there are). */
  all?: { label: string; words?: string; open: (from: HTMLButtonElement) => void };
}
export function Shelf({ games, favorites = [], cover, label, onPick, said, friend, more, align, all }: ShelfProps) {
  const root = useRef<HTMLDivElement>(null), { width, height } = useElementSize(root), [ready, setReady] = useState(false);
  // (Before its size is known it would ask for covers it does not show.)
  useLayoutEffect(() => setReady(true), []);
  useSyncExternalStore(coverShapes.subscribe, coverShapes.changes);
  const known = games.map((game) => `${coverShapes.get(game.id) ?? 0}/${coverShapes.need(game.id) ?? 0}`).join(" ");
  const { tiles, shown, tile } = useMemo(() => {
    const each = known ? known.split(" ").map((one) => one.split("/").map(Number)) : [];
    return shelf({ width: width || 640, height: height || 200, shapes: each.map(([shape]) => shape), needs: each.map(([, need]) => need), more: all ? more : "never", align });
  }, [width, height, known, more, align, !!all]); // eslint-disable-line react-hooks/exhaustive-deps
  const rest = games.length - shown, tell = useContext(ShelfHeight), placed = tile ? [...tiles, tile] : tiles, high = placed.length ? Math.max(...placed.map((one) => one.y + one.height)) - Math.min(...placed.map(({ y }) => y)) : 0;
  useLayoutEffect(() => { if (ready) tell?.(high); }, [tell, ready, high]);
  return <div ref={root} className="gm-shelf">
    {ready && tiles.map((at, i) => {
      const game = games[i], words = said?.(game), who = friend?.(game);
      return <button key={game.id} type="button" className="gm-cover" style={place(at)} data-said={words ? "" : undefined} title={game.title} aria-label={label(game)} onClick={() => onPick(game)}>
        {cover(game)}
        {favorites.includes(game.id) && <Star className="gm-star" fill="currentColor" aria-hidden="true" />}
        {who && <span className="gm-friend">{who.avatar ? <img src={who.avatar} alt="" draggable={false} /> : initials(who.name)}</span>}
        {words && <span className="gm-told">{words}</span>}
      </button>;
    })}
    {ready && tile && all && <button type="button" className="gm-all" style={place(tile)} aria-haspopup="dialog" aria-label={rest ? `${all.label}, ${t("{n} weitere anzeigen", { n: rest })}` : all.label} onClick={(event) => all.open(event.currentTarget)}>
      {(all.words || !rest || tile.height >= 84) && <LayoutGrid aria-hidden="true" />}{all.words ? <span>{all.words}</span> : rest > 0 && <strong>+{rest}</strong>}</button>}
  </div>;
}
