// Steam friends on a phone or tablet: the shared list (direct/FitList.tsx) with a picture, the name and what a friend is
// doing: the game being played, with a sign where that costs none of the card's games a line, else the state in words. All
// pictures of a card are equally large, and smaller where that makes more words whole. Who plays comes first, then who is
// online; within each the favourites first, as the widget sorts them. On a card for one friend "+N" stands on the picture.
// A tap opens the friend's details; Steam's chat and profile open on the PC and need the right "Programme starten".
// Loaded only there (SteamFriends.tsx lazyPart), so the panel never loads it.
import { useContext, useRef, type CSSProperties } from "react";
import { Gamepad2, MessageCircle, TriangleAlert, UserRound, Users } from "lucide-react";
import { useDeckActions } from "../DeckContext";
import { locale, t } from "../i18n";
import { timeOfDay } from "../calendarTime";
import { FriendAvatar, friendsNote, rank, stateLabel, useMayOpenSteam, type Friend, type FriendsResult } from "../SteamFriends";
import { RefusalTextContext } from "../widgetContext";
import { useLetters } from "./cardLetters";
import type { CardSize } from "./direct/controlStyle";
import { DeviceEmpty } from "./direct/DeviceEmpty";
import { FitList, listFit, type DirectDetail, type FitCell, type FitEntry, type FitSpec, type FitSpecOf } from "./direct/FitList";
import { flow, lettersOf, type Measure } from "./direct/lines";
import "../locales/en-cards-play";
import "./friendsDirect.css";

/** A picture with two short lines beside it, rather one below the other than side by side; a place that is high and narrow
 * has them below. (`top`: "+N" stays on it.) */
export const friendSpec: FitSpec = { width: 120, height: () => 46, tight: () => 44, max: 128, ideal: 4, top: true };
export const friendForm = ({ width, height }: CardSize) => (height >= 120 && height > width * .8 ? "top" : "side");
/** The picture's side in a cell (CSS px at text size 1) at most: a part of its height, never more than the name can spare. */
export const faceSize = (cell: CardSize) => {
  const top = friendForm(cell) === "top";
  return Math.floor(Math.max(30, Math.min(cell.height * (top ? .5 : .74), cell.width * (top ? .6 : .3), top ? 128 : Math.min(88, cell.width * .42 - 22))));
};
/** A friend's words on the card: the name, and the game or the state. */
export interface FriendWords { name: string; rest: string; plays: boolean }
/** How the friends of a card stand in places of this size: the picture's side, and whether the gamepad stands before their
 * games. The picture gives way where more words are whole or take a line less, the gamepad where it costs one a line. */
export function friendLook(cell: FitCell, friends: readonly FriendWords[], em?: Measure): { face: number; sign: boolean } {
  const top = friendForm(cell) === "top", most = faceSize(cell), letters = em && lettersOf(1, em);
  const width = cell.width - (cell.alone ? 0 : 2 * Math.min(14, Math.max(8, cell.width * .055))), height = cell.height - (cell.alone ? 0 : 6);
  /** What a text loses in `has` lines: most when a word is wider than its line, else the part that is not seen. */
  const lost = ({ lines, long }: ReturnType<typeof flow>, has: number) => (long ? 2 : lines.length > has ? 2 - lines.slice(0, has).join("").length / lines.join("").length : 0);
  /** What it costs the words when the picture is `face` px large: what they lose, and lines after the first. */
  const cost = (face: number, sign: boolean) => friends.reduce((sum, { name, rest, plays }) => {
    const room = { width: width - (top ? 0 : face + 10), height: height - (top ? face + 8 : 0) };
    const first = flow(name, room.width / 14, letters), then = flow(sign && plays ? `OO${rest}` : rest, room.width / 12.9, letters);
    const named = Math.min(cell.alone ? 3 : 2, Math.floor(room.height / 17.5)), said = Math.min(2, Math.floor((room.height - Math.min(named, first.lines.length) * 17.5) / 16));
    return sum + 2 * lost(first, named) + lost(then, said) + .3 * (first.lines.length + then.lines.length - 2);
  }, 0) / (friends.length || 1);
  const [face] = [1, .92, .85, .78, .72, .66, .6].map((part) => Math.max(30, Math.floor(most * part)))
    .map((face) => [face, cost(face, false) + 1.2 * Math.log(most / face)]).reduce((best, next) => (next[1] < best[1] - .001 ? next : best));
  return { face, sign: friends.some(({ plays }) => plays) && cost(face, true) <= cost(face, false) };
}
/** The sign never stands alone on a line. */
function Game({ name, sign }: { name: string; sign: boolean }) {
  const first = /^[^\s-]*-*/.exec(name)![0];
  return sign ? <><span className="friend-game"><Gamepad2 aria-hidden="true" />{first}</span>{name.slice(first.length)}</> : name;
}

/** When someone who is offline was last seen. */
const seen = (f: Friend) => f.state === "offline" && !f.game && f.lastOnline
  ? t("Zuletzt online {time}", { time: `${new Date(f.lastOnline).toLocaleDateString(locale(), { weekday: "short" })}, ${timeOfDay(new Date(f.lastOnline).getTime())}` }) : "";

/** `friends`: the ones the widget shows, favourites first; `data`: Steam's whole answer. */
export function FriendsDirect({ friends, data, onlyPlaying }: { friends: readonly Friend[]; data: FriendsResult; onlyPlaying: boolean }) {
  const { run } = useDeckActions();
  const refusal = useContext(RefusalTextContext);
  const mayOpen = useMayOpenSteam();
  const root = useRef<HTMLDivElement>(null), { em } = useLetters(root);
  const sorted = [...friends].sort((a, b) => rank(a) - rank(b)), words = sorted.map((f): FriendWords => ({ name: f.name, rest: f.game || stateLabel(f), plays: !!f.game }));
  // The friends that are on the card say together how they stand ("52 signs").
  const spec: FitSpecOf = (box, text, title) => {
    const fit = listFit(box, words.length, friendSpec, text, title), scale = fit.scale ?? text, alone = fit.shown === 1 && fit.more !== "cell";
    const { face, sign } = friendLook({ width: (fit.width - (alone && fit.more === "beside" ? 54 : 0)) / scale, height: fit.height / scale, alone }, words.slice(0, fit.shown), em);
    return { ...friendSpec, look: `${face}${sign ? " signs" : ""}` };
  };
  const entries = sorted.map((f, i): FitEntry => ({
    key: f.id,
    label: `${t("Details zu {name}", { name: f.name })}. ${stateLabel(f)}`,
    className: f.state === "offline" && !f.game ? "offline" : undefined,
    content: (cell) => {
      const { face, sign } = cell.look ? { face: parseInt(cell.look), sign: cell.look.endsWith("signs") } : friendLook(cell, [words[i]], em);
      return <span className="friend-pick" data-form={friendForm(cell)} style={{ "--face": face } as CSSProperties}>
        <span className="friend-face"><FriendAvatar friend={f} />{cell.badge && <i aria-hidden="true">+{friends.length - 1}</i>}</span>
        <span className="fit-text">
          <strong data-text="">{f.name}</strong>
          <span className={`fit-rest ${f.game ? "ingame" : ""}`} data-text={cell.height >= 56 ? "2" : "1"}>{f.game ? <Game name={f.game} sign={sign} /> : stateLabel(f)}</span>
        </span>
      </span>;
    },
  }));
  const detail = (id: string): DirectDetail | null => {
    const f = friends.find((x) => x.id === id);
    if (!f) return null;
    const open = (action: "chat" | "profile") => void run("steam.open", { action, id: f.id });
    return { title: f.name, subtitle: [stateLabel(f), seen(f)].filter(Boolean).join(" · "), icon: <FriendAvatar friend={f} />,
      body: <div className="friend-facts">{mayOpen ? <>
        <button className="secondary-button" onClick={() => open("chat")}><MessageCircle size={18} />{t("Chat am PC öffnen")}</button>
        <button className="secondary-button" onClick={() => open("profile")}><UserRound size={18} />{t("Profil am PC öffnen")}</button>
      </> : <p>{refusal?.("steam.open") ?? t("Für dieses Gerät nicht freigegeben.")}</p>}</div> };
  };
  const online = data.friends.filter((f) => f.state !== "offline" || f.game).length, playing = data.friends.filter((f) => f.game).length;
  const counts = t("{online} online · {playing} im Spiel", { online, playing }), note = friendsNote(data);
  if (!friends.length) {
    const nobody = onlyPlaying ? t("Gerade spielt niemand.") : t("Gerade ist niemand online.");
    // An outage comes first: who is online now is not known.
    return note ? <DeviceEmpty icon={TriangleAlert} title={note} detail={nobody} /> : <DeviceEmpty icon={onlyPlaying ? Gamepad2 : Users} title={nobody} detail={onlyPlaying && online ? counts : undefined} />;
  }
  return <div ref={root} className="friends-list"><FitList kind="friends" entries={entries} spec={spec} title={t("Steam-Freunde")} icon={<Users size={20} />} detail={detail} count={counts}
    status={note ? { lines: [note], warn: true, short: [data.stale ? t("Stand {time}", { time: timeOfDay(data.at ?? 0) }) : t("Nicht alle geladen")] } : undefined} /></div>;
}
