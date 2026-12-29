// Everything a button of an own widget can do beyond its ready-made ones: what the shelf of the shortcuts has (shortcuts/deeds.ts), as
// things of this shelf. It lies in groups, and the search finds all of it.
import "../../locales/en-editors";
import "../../locales/en-shortcut-editor";
import { doing } from "../../actions/asking";
import { fromAction } from "../../actions/fromAction";
import { t } from "../../i18n";
import type { ShelfBoard, ShelfThing } from "../Shelf";
import { appsBoard, deedBoards, type Deed, type DeedArea } from "../shortcuts/deeds";
import { ProgramPicture } from "../shortcuts/ProgramPicture";
import { deedAreas } from "../shortcuts/shelfParts";
import { signNameOf } from "../signs";
import type { Thing } from "./things";

const thingOf = (deed: Deed): Thing => ({
  id: `deed:${deed.id}`, area: "buttons", board: "", name: deed.name, words: deed.words, also: deed.also, meant: deed.meant, later: deed.later, icon: deed.icon, line: deed.line, sign: signNameOf(deed.icon), asks: deed.asks, deed,
  ...(deed.program || deed.game ? { picture: <ProgramPicture id={deed.program ?? `game:${deed.game}`} icon={deed.icon} /> } : {}),
  // For the shelf and for the hand; what is taken gets a shortcut of its own (ownEntry.ts).
  make: () => ({ type: "button", label: deed.name.slice(0, 60), sign: signNameOf(deed.icon) ?? "app", action: { kind: "shortcut", id: "" } }),
});
/** What `things` do not do yet. */
export function moreThings(deeds: readonly Deed[], things: readonly Thing[]): Thing[] {
  const there = new Set(things.flatMap((thing) => { const { action } = thing.make(), step = action && fromAction(action); return step ? [doing(step)] : []; }));
  return deeds.filter((deed) => !deed.several && !deed.shortcut && deed.id !== "pick:url" && (deed.asks || deed.steps || (deed.make().type !== "wait" && !there.has(doing(deed.make()))))).map(thingOf);
}

const folderId = "more:";
/** The group a tile opens; undefined: it is no such tile. */
export const folderOf = (tile: string) => (tile.startsWith(folderId) ? (tile.slice(folderId.length) as DeedArea) : undefined);
export const foldersOf = (things: readonly Thing[]) => deedAreas().filter(({ id }) => things.some(({ deed }) => deed?.area === id));
export const foldersBoard = (folders: ReturnType<typeof foldersOf>): ShelfBoard<ShelfThing & { opens: true }> => ({ title: t("Apps, Tasten und mehr"), things: folders.map(({ id, name, icon }) => ({ id: folderId + id, name, icon, opens: true })) });
export function boardsIn(things: readonly Thing[], folder: DeedArea): ShelfBoard<Thing>[] {
  const own = new Map(things.flatMap((thing) => (thing.deed ? [[thing.deed, thing] as const] : [])));
  return deedBoards([...own.keys()], folder).map(({ id, title, things: deeds }) => ({ id, title, things: deeds.map((deed) => own.get(deed)!), ...(id === appsBoard ? { first: 40 } : deeds.length > 24 ? { first: 18 } : {}) }));
}
