// Who sits in the voice channels one is not in ("discord.members"): asked while they are on the screen and at once when the own call
// changes. Discord has no other way to tell than one question per channel, so one asker serves all places that show some, and never names
// more than twelve channels in ten seconds. Where there are more they take turns: the ones one sees and those with people come
// three times as often, and no other one is forgotten. null: not known – Discord does not tell about a channel, or its turn has not
// come yet. Then nobody may say it is empty, its row offers to join instead. Pictures are large, so they are asked for only with a
// channel not seen before and while somebody has none yet. What nothing shows any more is forgotten after a minute (docs/PRIVACY.md).
import { useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import { useDeckActions } from "../DeckContext";
import { usePageVisible } from "../featureHooks";
import { locale, t } from "../i18n";
import type { DiscordPerson, DiscordRoom, DiscordState } from "../types";
import "../locales/en-discord37";

export type Sitting = DiscordRoom;
/** By channel; missing: nobody has answered at all yet. */
export type Rooms = Readonly<Record<string, Sitting | null>>;
/** How often a channel is asked for while it shows (ms) and how many channels may be named in that time; how many of these spans a channel
 * never asked for counts as waited; how often a picture that did not come is asked for again; how long an answer nothing shows is kept (ms). */
const ASK_MS = 10_000, MOST = 12, NEVER = 6, PICTURES = 3, KEEP_MS = 60_000;

/** Whose turn it is, `seats` at most, the one that waited longest first. `first`: the ones one sees and those with people, whose waiting
 * counts three times. */
export function turnOf(ids: readonly string[], seats: number, { now, asked, first }: { now: number; asked: ReadonlyMap<string, number>; first: ReadonlySet<string> }): string[] {
  const rank = ids.map((id, i) => ({ id, i, front: Number(first.has(id)), waited: asked.has(id) ? Math.max(1, (now - asked.get(id)!) / ASK_MS) : NEVER }));
  const worth = ({ front, waited }: (typeof rank)[number]) => waited * (front ? 3 : 1);
  return rank.sort((a, b) => worth(b) - worth(a) || b.front - a.front || a.i - b.i).slice(0, seats).map(({ id }) => id);
}

/* ---------------- the one who asks ---------------- */

type Run = ReturnType<typeof useDeckActions>["run"];
/** Something that shows channels: which, and which of them one sees right now (a long list). */
interface Place { ids: readonly string[]; run: Run; seen: () => readonly string[] }
/** The last answers, so a page that comes back within a minute does not start empty. The ids are Discord's or a session's handles. */
let state: { rooms: Rooms; answered: boolean } = { rooms: {}, answered: false };
const places = new Set<Place>(), asked = new Map<string, number>(), hurry = new Set<string>(), pictures = new Map<string, { src?: string; asked: number; seen: number }>(), listeners = new Set<() => void>();
/** How many channels were named when, in the last ten seconds. */
let spent: { at: number; n: number }[] = [], timer = 0, leaving = 0, waiting = false, planned = false, life = 0;

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = () => state;
const tell = (next: typeof state) => { state = next; for (const listener of listeners) listener(); };
/** Nothing has shown channels for a minute: who sat where is gone. (What was named in the last ten seconds still counts.) */
function forget() {
  life++; window.clearTimeout(timer); window.clearTimeout(leaving);
  asked.clear(); hurry.clear(); pictures.clear();
  waiting = false;
  tell({ rooms: {}, answered: false });
}
/** Without the channels that nothing shows any more and nobody asked for in the last minute: another server's, or the handles of an
 * earlier session on a phone. */
function current(rooms: Rooms): Rooms {
  const now = Date.now(), shown = new Set([...places].flatMap(({ ids }) => ids)), stays = (id: string) => shown.has(id) || now - (asked.get(id) ?? -Infinity) < KEEP_MS;
  const kept = Object.fromEntries(Object.entries(rooms).filter(([id]) => stays(id))), here = new Set(Object.values(kept).flatMap((room) => room?.people.map(({ id }) => id) ?? []));
  for (const id of asked.keys()) if (!stays(id)) { asked.delete(id); hurry.delete(id); }
  for (const [id, { seen }] of pictures) if (!here.has(id) && now - seen >= KEEP_MS) pictures.delete(id);
  return kept;
}
/** Tests only: nobody of one test sits in the next. */
export function forgetSittingForTests() { places.clear(); spent = []; planned = false; forget(); }
/** Tests only: how many channels and pictures are kept. */
export const keptForTests = () => [Object.keys(state.rooms).length, pictures.size];

const withPicture = (person: DiscordPerson): DiscordPerson => { const src = person.avatarData ?? pictures.get(person.id)?.src; return src ? { ...person, avatarData: src } : person; };
const lacksPicture = ({ id }: DiscordPerson) => { const kept = pictures.get(id); return !kept?.src && (kept?.asked ?? 0) < PICTURES; };

/** Soon, once for all that changes together. */
function plan() { if (planned) return; planned = true; queueMicrotask(() => { planned = false; void ask(); }); }
async function ask(): Promise<void> {
  window.clearTimeout(timer);
  if (waiting || !places.size) return;
  const now = Date.now(), shown = [...places], ids = [...new Set(shown.flatMap((place) => place.ids))], due = ids.filter((id) => hurry.has(id) || now - (asked.get(id) ?? -Infinity) >= ASK_MS);
  spent = spent.filter(({ at }) => now - at < ASK_MS);
  const seats = MOST - spent.reduce((sum, { n }) => sum + n, 0);
  if (!due.length || seats <= 0) {
    const next = due.length ? spent[0].at : Math.min(...ids.map((id) => asked.get(id) ?? now));
    timer = window.setTimeout(() => void ask(), Math.max(0, next + ASK_MS - now));
    return;
  }
  const { rooms } = state, turn = turnOf(due, seats, { now, asked, first: new Set([...shown.flatMap(({ seen }) => seen()), ...ids.filter((id) => rooms[id]?.count)]) });
  const wanted = turn.some((id) => !(id in rooms) || rooms[id]?.people.some(lacksPicture)), mine = life;
  for (const id of turn) { asked.set(id, now); hurry.delete(id); }
  spent.push({ at: now, n: turn.length });
  waiting = true;
  // No answer at all: what was known still stands, and the next turn asks again.
  const answer = (await shown[0].run("discord.members", { ids: turn, pictures: wanted }, { quiet: true }).catch(() => undefined))?.channels;
  if (mine !== life) return;
  waiting = false;
  if (answer) for (const [id, room] of Object.entries(answer)) for (const person of room?.people ?? []) {
    const known = pictures.get(person.id);
    pictures.set(person.id, { src: person.avatarData ?? known?.src, asked: (known?.asked ?? 0) + Number(wanted), seen: Date.now() });
    if (!wanted && lacksPicture(person)) hurry.add(id);
  }
  tell({ rooms: current({ ...state.rooms, ...answer }), answered: true });
  void ask();
}

/** `ids`: the channels that may show, the most wanted first. `call`: the own one – who comes into it has left another channel, so that is
 * looked at soon, and nobody stands in two of them meanwhile. `seen`: the ones one sees right now, for a list that scrolls. */
export function useSitting(ids: readonly string[], call?: Pick<NonNullable<DiscordState["voice"]>, "id" | "voice_states"> | null, seen?: RefObject<() => readonly string[]>): Rooms {
  const { run } = useDeckActions(), visible = usePageVisible(), { rooms, answered } = useSyncExternalStore(subscribe, read), wanted = ids.join(" ");
  const mine = [call?.id ?? "", ...(call?.voice_states ?? []).map(({ user }) => user.id)].join(" "), before = useRef(mine);
  useEffect(() => {
    if (!visible || !wanted) return;
    const place: Place = { ids: wanted.split(" "), run, seen: () => seen?.current() ?? [] };
    places.add(place);
    window.clearTimeout(leaving);
    plan();
    return () => { places.delete(place); if (!places.size) { window.clearTimeout(leaving); leaving = window.setTimeout(forget, KEEP_MS); } };
  }, [run, visible, wanted, seen]);
  useEffect(() => {
    if (before.current === mine || !wanted) return;
    before.current = mine;
    for (const id of wanted.split(" ")) hurry.add(id);
    plan();
  }, [mine, wanted]);
  return useMemo(() => {
    const [own, ...here] = mine.split(" "), taken = new Set(here);
    return Object.fromEntries((wanted ? wanted.split(" ") : []).flatMap((id): [string, Sitting | null][] => {
      const room = rooms[id];
      if (!room) return room === null || answered ? [[id, null]] : [];
      const people = id === own ? room.people : room.people.filter((person) => !taken.has(person.id));
      return [[id, { count: room.count - (room.people.length - people.length), people: people.map(withPicture) }]];
    }));
  }, [rooms, answered, wanted, mine]);
}

/** "Alex, Robin und Sam", "Bea, Charlie, Jules und 2 mehr", or that nobody is there. */
export function whoSits({ people, count }: Sitting, most = 3): string {
  if (!count) return t("Gerade niemand da");
  const names = people.slice(0, count > most + 1 ? most : most + 1).map((one) => one.name), more = count - names.length;
  return new Intl.ListFormat(locale(), { type: "conjunction" }).format(more > 0 ? [...names, t("{n} mehr", { n: more })] : names);
}
