// Every game of the library in a sheet of a phone or tablet, with its cover, its name and when it was played: the one place there that scrolls. The
// Gaming page and the games card open the same one.
import type { ReactNode, RefObject } from "react";
import { LayoutGrid } from "lucide-react";
import type { LibraryEntry } from "../gameLibrary";
import { t } from "../i18n";
import type { Friend } from "../SteamFriends";
import { CardCover } from "../widgets/deviceCovers";
import { WidgetSheet } from "../widgets/sheet/WidgetSheet";
import { playing } from "./Parts";
import "../locales/en-gaming";
import "./gamesSheet.css";

export function GamesSheet({ games, friends, note, label, onPick, returnFocus, onClose, children }: { games: readonly LibraryEntry[]; friends?: readonly Friend[]; note: (game: LibraryEntry) => string; label: (game: LibraryEntry) => string; onPick: (game: LibraryEntry) => void; returnFocus: RefObject<HTMLElement | null>; onClose: () => void; children?: ReactNode }) {
  return <WidgetSheet className="gm-sheet" title={t("Alle Spiele")} subtitle={t("{n} Spiele", { n: games.length })} icon={<LayoutGrid size={20} />} returnFocus={returnFocus} onClose={onClose}>
    {children}
    <ul className="gm-games">{games.map((game) => { const who = playing(friends, game.title)[0]; return <li key={game.id}><button type="button" aria-label={label(game)} onClick={() => onPick(game)}>
      <span className="gm-thumb"><CardCover game={game} /></span><span><strong>{game.title}</strong><small>{who ? t("{name} spielt", { name: who.name }) : note(game)}</small></span></button></li>; })}</ul>
  </WidgetSheet>;
}
