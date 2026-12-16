// Steam friends (optional, own Steam Web API key): who is online and what they play. Quick actions use Steam's own
// links (profile, chat); nothing is sent on anyone's behalf. On a phone or tablet (data area "Steam-Freunde", lane L8c)
// the card asks with its widget's id only, opens Steam's windows on the PC only with the tier "Programme starten" (the
// gate says so through DeviceLaunchContext; the host checks it again) and never edits the favourites or the setup.
import { useContext, useEffect, useRef, useState } from "react";
import { BookOpen, Gamepad2, LoaderCircle, MessageCircle, Star, TriangleAlert, UserRound, Users } from "lucide-react";
import { useDeckActions } from "./DeckContext";
import { Empty } from "./widgets";
import type { Widget } from "./types";
import { useElementSize, useWidgetEdit } from "./featureHooks";
import { locale, t } from "./i18n";
import { startPolling } from "./polling";
import { hostRole } from "./transport";
import { DeviceLaunchContext, useWidgetArgs } from "./widgetContext";
import { useLinkState } from "./remote/useLink";
import { lazyPart } from "./lazyPart";
import { useControlStyle } from "./widgets/direct/controlStyle";

export type Friend = { id: string; name: string; state: "online" | "busy" | "away" | "snooze" | "offline"; game?: string | null; gameId?: string | null; lastOnline?: number | null; visible: boolean; avatar?: string | null };
export type FriendsResult = { ready: boolean; error?: string | null; friends: Friend[]; at?: number; stale?: string; partial?: boolean };
/** Old or incomplete data stays visible but marked: Steam not reachable (with the time of the list), or parts of the
 * list missing. Online states from then are never shown as current. */
export function friendsNote(data: Pick<FriendsResult, "stale" | "partial" | "at">): string | null {
  const parts: string[] = [];
  if (data.stale) parts.push(t(data.stale) + (data.at ? " " + t("Stand {time}", { time: new Date(data.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" }) }) : ""));
  if (data.partial) parts.push(t("Nicht alle Freunde konnten geladen werden."));
  return parts.length ? parts.join(" · ") : null;
}

export function useFriends(active = true) {
  const { run } = useDeckActions();
  // A device names its widget (the host takes the rest from the saved profile) and reloads quietly in the background.
  const args = useWidgetArgs();
  const [data, setData] = useState<FriendsResult | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const load = () => void (hostRole() === "panel" ? run("steam.friends") : run("steam.friends", args({}), { quiet: true }))
      .then((r) => { if (live && r) setData(r); });
    const stop = startPolling(load, 60_000);
    return () => { live = false; stop(); };
  }, [active, run, args]);
  return data;
}
/** Whether this page may open Steam's windows on the PC: always on the panel; on a phone, a tablet and in the preview
 * only with the tier "Programme starten" (RemoteGate's DeviceLaunchContext) and the data area games, which the host's
 * "steam.open" needs as well (data areas not known yet: the host decides). Without them the card stays, only without
 * Steam's buttons. */
function useMayOpenSteam() {
  const launch = useContext(DeviceLaunchContext);
  const scopes = useLinkState()?.scopes;
  return hostRole() === "panel" || (launch && (!scopes || scopes.includes("games")));
}
export const stateLabel = (f: Friend) => f.game ? t("Spielt {game}", { game: f.game }) : ({ online: t("Online"), busy: t("Beschäftigt"), away: t("Abwesend"), snooze: t("Abwesend"), offline: t("Offline") } as Record<string, string>)[f.state];
const rank = (f: Friend) => f.game ? 0 : f.state === "online" || f.state === "busy" ? 1 : f.state === "away" || f.state === "snooze" ? 2 : 3;
export const openSettings = (section: string) => window.dispatchEvent(new CustomEvent("emberdeck:open-settings", { detail: section }));

function Avatar({ friend }: { friend: Friend }) {
  return <span className={`friend-avatar state-${friend.game ? "ingame" : friend.state}`}>
    {friend.avatar ? <img src={friend.avatar} alt="" draggable={false} /> : <UserRound size={20} />}
  </span>;
}
export const FriendAvatar = Avatar;
/** What the friends list needs in a card on a device (CSS px at text size 1, widgets/direct/README.md). A first value, to
 * be measured with the phone fit bench. */
export const friendsNormalSize = { width: 260, height: 200 } as const;
/** The direct controls on a phone or tablet (widgets/listDirect.tsx, lane L9l): loaded only where a card uses them. */
const FriendsDirect = lazyPart(() => import("./widgets/listDirect").then((m) => m.FriendsDirect));

export function FriendRow({ friend, favorite, onFavorite, narrow = false }: { friend: Friend; favorite: boolean; onFavorite?: () => void; narrow?: boolean }) {
  const { run } = useDeckActions();
  const mayOpen = useMayOpenSteam();
  const text = <span className="friend-text"><strong>{friend.name}</strong><small className={friend.game ? "ingame" : ""}>{friend.game && <Gamepad2 size={13} />}{stateLabel(friend)}</small></span>;
  // Narrow, tall cards: the whole row opens the profile (no room for three 44 px buttons next to the name).
  if (narrow) return mayOpen ? <button className={`friend-row narrow ${friend.state === "offline" && !friend.game ? "offline" : ""}`}
    aria-label={`${t("Steam-Profil von {name} öffnen", { name: friend.name })}. ${stateLabel(friend)}`} onClick={() => void run("steam.open", { action: "profile", id: friend.id })}>
    <Avatar friend={friend} />{text}
  </button> : <div className={`friend-row narrow ${friend.state === "offline" && !friend.game ? "offline" : ""}`}><Avatar friend={friend} />{text}</div>;
  return <div className={`friend-row ${friend.state === "offline" && !friend.game ? "offline" : ""}`}>
    <Avatar friend={friend} />
    {text}
    {onFavorite && <button className={`icon-button small ${favorite ? "active" : ""}`} aria-pressed={favorite} aria-label={favorite ? t("{name} nicht mehr als Favorit", { name: friend.name }) : t("{name} als Favorit", { name: friend.name })} onClick={onFavorite}><Star size={16} fill={favorite ? "currentColor" : "none"} /></button>}
    {mayOpen && <button className="icon-button small" aria-label={t("Chat mit {name} in Steam öffnen", { name: friend.name })} onClick={() => void run("steam.open", { action: "chat", id: friend.id })}><MessageCircle size={17} /></button>}
    {mayOpen && <button className="icon-button small" aria-label={t("Steam-Profil von {name} öffnen", { name: friend.name })} onClick={() => void run("steam.open", { action: "profile", id: friend.id })}><UserRound size={17} /></button>}
  </div>;
}

export function FriendsWidget({ widget }: { widget: Widget }) {
  const data = useFriends();
  const edit = useWidgetEdit(widget.id);
  const root = useRef<HTMLDivElement>(null);
  const size = useElementSize(root);
  // On a phone or tablet whose card is too small: every friend a button with the details, "+N" (lane L9l).
  const direct = useControlStyle("friends", root, friendsNormalSize) === "direct";
  const favorites = widget.config.friendFavorites ?? [];
  const filter = widget.config.friendsFilter ?? "online";
  if (!data) return <div ref={root} className="friends-widget"><Empty icon={LoaderCircle} title={t("Steam-Freunde werden geladen …")} /></div>;
  // A phone, a tablet and the preview look only: the favourites and Steam's setup stay with the PC.
  const panel = hostRole() === "panel";
  if (!data.ready) return <div ref={root} className="friends-widget">
    <Empty icon={Users} title={t("Steam-Freunde nicht verfügbar")} detail={data.error ? t(data.error) : undefined} />
    {panel && <button className="primary-button setup-cta" onClick={() => openSettings("integrations")}><BookOpen size={18} />{t("Anleitung und Einrichtung")}</button>}
  </div>;
  const toggle = (id: string) => edit((c) => {
    const next = (c.friendFavorites ?? []).includes(id) ? (c.friendFavorites ?? []).filter((x) => x !== id) : [...(c.friendFavorites ?? []), id].slice(0, 50);
    c.friendFavorites = next.length ? next : undefined;
  });
  const shown = data.friends.filter((f) => favorites.includes(f.id) || (filter === "all" ? true : filter === "playing" ? !!f.game : f.state !== "offline" || !!f.game))
    .sort((a, b) => Number(favorites.includes(b.id)) - Number(favorites.includes(a.id)) || rank(a) - rank(b) || a.name.localeCompare(b.name));
  const playing = data.friends.filter((f) => f.game).length, online = data.friends.filter((f) => f.state !== "offline" || f.game).length;
  const narrow = size.width > 0 && size.width < 230 && size.height >= 200;
  const note = friendsNote(data);
  const noteLine = note && <small className={`friends-note ${data.stale ? "stale" : ""}`} role="status"><TriangleAlert size={13} />{note}</small>;
  const small = !narrow && size.width > 0 && (size.width < 230 || size.height < 150);
  if (direct && shown.length) return <div ref={root} className="friends-widget">
    <span className="friends-summary">{t("{online} online · {playing} im Spiel", { online, playing })}</span>
    {noteLine}
    <FriendsDirect friends={shown} />
  </div>;
  if (narrow) return <div ref={root} className="friends-widget">
    <span className="friends-summary">{t("{online} online · {playing} im Spiel", { online, playing })}</span>
    {noteLine}
    {shown.length ? <div className="friend-list">{shown.map((f) => <FriendRow key={f.id} friend={f} favorite={favorites.includes(f.id)} narrow />)}</div>
      : <p className="muted">{filter === "playing" ? t("Gerade spielt niemand.") : t("Gerade ist niemand online.")}</p>}
  </div>;
  if (small) return <div ref={root} className={`friends-widget small ${data.stale ? "stale" : ""}`} title={note ?? undefined}>
    <span className="friends-count"><strong>{online}</strong><small>{t("online")}</small>{playing > 0 && <><strong>{playing}</strong><small>{t("im Spiel")}</small></>}</span>
    <div className="friends-strip">{shown.slice(0, 8).map((f) => <span key={f.id} title={`${f.name}: ${stateLabel(f)}`}><Avatar friend={f} /></span>)}</div>
  </div>;
  return <div ref={root} className="friends-widget">
    <span className="friends-summary">{t("{online} online · {playing} im Spiel", { online, playing })}</span>
    {noteLine}
    {shown.length ? <div className="friend-list">{shown.map((f) => <FriendRow key={f.id} friend={f} favorite={favorites.includes(f.id)} onFavorite={panel ? () => toggle(f.id) : undefined} />)}</div>
      : <p className="muted">{filter === "playing" ? t("Gerade spielt niemand.") : t("Gerade ist niemand online.")}</p>}
  </div>;
}
