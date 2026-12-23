// Lists and notes are written by hand, on the PC and on phones and tablets at the same time.
// - A list or note is the same one on the PC and on every device with pages of its own: the copy of a card keeps the ids of
//   what is in it, and what is done in one card is done in the others (sharingEntries).
// - No entry may be lost on the way. So only the card itself and a device's entry (devices/deviceEntries.ts) change what a card
//   says: whatever else writes a card – its settings, the layout editors, bringing it back – may hold a copy from before the
//   last entry (keepingEntries). And a card that is being written in takes what comes from elsewhere into its own copy
//   (useOwnCopy in featureHooks.ts).
import { limits, newId, type Checklist, type Note } from "./featureConfig";
import type { History } from "./profile";
import { modes, type Page, type Profile, type WidgetConfig } from "./types";

type Key = "lists" | "notes";
type Entry = Checklist | Note;
/** A checklist or notes card of the profile. `owner`: whose pages it is on, the PC's ("", all its views) or a device layout's. */
interface Card { owner: string; id: string; key: Key; config: WidgetConfig }
function cardsOf(profile: Profile): Card[] {
  const on = (owner: string, pages: readonly Page[] = []) => pages.flatMap((page) => page.widgets.flatMap(({ id, kind, config }): Card[] =>
    kind === "checklist" ? [{ owner, id, key: "lists", config }] : kind === "notes" ? [{ owner, id, key: "notes", config }] : []));
  return [...modes.flatMap((mode) => on("", profile.layouts[mode])), ...(profile.deviceLayouts ?? []).flatMap((layout) => on(layout.id, layout.pages))];
}
const copies = (cards: readonly Card[]) => cards.map((card) => ({ ...card, config: structuredClone(card.config) }));
const sameCard = (cards: readonly Card[], { id, key }: Card) => cards.find((card) => card.id === id && card.key === key);
/** Puts what a card says into `config` (nothing: it says nothing). */
function say(config: WidgetConfig, key: Key, entries: Entry[] | undefined) {
  if (entries) Object.assign(config, { [key]: structuredClone(entries) }); else delete config[key];
}

/* ---------- what else writes a card ---------- */

/** A change of anything but what is written in a card (DeckContext: `update` without `entries`): that stays as it is. A card
 * the change brings back says what it last said, as far as the history knows it. */
export function keepingEntries(change: (profile: Profile) => void, { past, present, future }: History<Profile>): (profile: Profile) => void {
  return (profile) => {
    const before = copies(cardsOf(profile));
    change(profile);
    for (const card of cardsOf(profile)) {
      let was = sameCard(before, card);
      for (const kept of was ? [] : [present, ...[...past].reverse(), ...future]) was ??= sameCard(cardsOf(kept), card);
      if (was) say(card.config, card.key, was.config[card.key]);
    }
  };
}
/** The settings of a card with what its lists and notes say now: a draft of them may be older. */
export function withEntriesOf(card: WidgetConfig, settings: WidgetConfig): WidgetConfig {
  if (!card.lists && !card.notes && !settings.lists && !settings.notes) return settings;
  const config = { ...settings };
  for (const key of ["lists", "notes"] as const) say(config, key, card[key]);
  return config;
}
/** For JSON.stringify, to compare how pages are arranged: leaves out what the lists and notes say. */
export const withoutEntries = (key: string, value: unknown) => key === "lists" || key === "notes" ? undefined : value;

/* ---------- a change of one card, done to another copy ---------- */

/** One list or note that was changed, is new (no `before`) or gone (no `after`). */
interface Step<T> { before?: T; after?: T }
const sameList = (a: Checklist, b: Checklist) => a.title === b.title && a.items.length === b.items.length
  && a.items.every((item, i) => item.id === b.items[i].id && item.text === b.items[i].text && item.done === b.items[i].done);
const sameNote = (a: Note, b: Note) => a.title === b.title && a.text === b.text;
const steps = <T extends Entry>(before: readonly T[], after: readonly T[], same: (a: T, b: T) => boolean): Step<T>[] => [
  ...before.map((was): Step<T> => ({ before: was, after: after.find((entry) => entry.id === was.id) })).filter((step) => !step.after || !same(step.before!, step.after)),
  ...after.filter((entry) => !before.some((was) => was.id === entry.id)).map((entry): Step<T> => ({ after: entry })),
];

/** New ones go to the end, as everywhere, while there is room. What says something else here than it did there stays, unless
 * `last`: the last change counts. */
function stepList(lists: Checklist[], { before, after }: Step<Checklist>, last = false) {
  const at = lists.findIndex((list) => list.id === (before ?? after)!.id), mine = lists[at];
  if (!before) { if (!mine && lists.length < limits.lists) lists.push(structuredClone(after!)); return; }
  if (!mine) return;
  const has = (list: Checklist | undefined, id: string) => !!list?.items.some((item) => item.id === id);
  // A list that is gone took its tasks with it; one that only this copy has stays, and the list with it.
  mine.items = mine.items.filter((item) => has(after, item.id) || !has(before, item.id));
  if (!after) { if (!mine.items.length) lists.splice(at, 1); return; }
  if (last ? after.title !== before.title : mine.title === before.title) mine.title = after.title;
  for (const item of after.items) {
    const was = before.items.find((i) => i.id === item.id), own = mine.items.find((i) => i.id === item.id);
    if (!was) { if (!own && mine.items.length < limits.items) mine.items.push({ ...item }); continue; }
    if (!own) continue;
    if (last ? item.text !== was.text : own.text === was.text) own.text = item.text;
    if (item.done !== was.done) own.done = item.done;
  }
  // Put in another order there: here as well, when both have the same tasks.
  const appended = [...before.items.filter((item) => has(after, item.id)), ...after.items.filter((item) => !has(before, item.id))];
  if (appended.some((item, i) => item.id !== after.items[i].id) && mine.items.length === after.items.length && mine.items.every((item) => has(after, item.id)))
    mine.items = after.items.map(({ id }) => mine.items.find((item) => item.id === id)!);
}
/** The same for a note: a text that says something else here is nowhere else, so it is neither replaced nor deleted. */
function stepNote(notes: Note[], { before, after }: Step<Note>) {
  const at = notes.findIndex((note) => note.id === (before ?? after)!.id), mine = notes[at];
  if (!before) { if (!mine && notes.length < limits.notes) notes.push({ ...after! }); return; }
  if (!mine) return;
  if (!after) { if (sameNote(mine, before)) notes.splice(at, 1); return; }
  const title = mine.title === before.title ? after.title : mine.title, text = mine.text === before.text ? after.text : mine.text;
  if (!sameNote(mine, { ...mine, title, text })) Object.assign(mine, { title, text }, after.updated === undefined ? {} : { updated: after.updated });
}
function merged<T extends Entry>(mine: T[], all: Step<T>[], step: (to: T[], one: Step<T>) => void): T[] {
  const next = structuredClone(mine);
  for (const one of all) step(next, one);
  return next;
}
/** A card's own copy (`mine`) with what changed in the profile (`before` → `after`), for useOwnCopy. What is being typed stays,
 * and what was typed here a moment ago and comes back changes nothing. */
export const mergeLists = (mine: Checklist[], before: Checklist[], after: Checklist[]) => merged(mine, steps(before, after, sameList), stepList);
export const mergeNotes = (mine: Note[], before: Note[], after: Note[]) => merged(mine, steps(before, after, sameNote), stepNote);

/* ---------- the same list or note on the PC and on the devices ---------- */

/** A change of what is written in a card (DeckContext: `update` with `entries`), done to the cards of every other owner that
 * show the same list or note as well. The first profile it is applied to is the one shown; what it did there is done to every
 * kept undo step, also to one from before that card was there: a phone's entry stays when its first own pages are taken back. */
export function sharingEntries(change: (profile: Profile) => void): (profile: Profile) => void {
  let done: { card: Card; before: Entry[]; after: Entry[] }[] | undefined;
  return (profile) => {
    const before = done ? [] : copies(cardsOf(profile));
    change(profile);
    const cards = cardsOf(profile);
    done ??= cards.flatMap((card) => {
      const had = sameCard(before, card), was = had?.config[card.key] ?? [], now = card.config[card.key] ?? [];
      return had && JSON.stringify(was) !== JSON.stringify(now) ? [{ card, before: was, after: now }] : [];
    });
    for (const one of done) for (const owner of new Set(cards.map((card) => card.owner))) {
      if (owner === one.card.owner) continue;
      const theirs = cards.flatMap((card) => card.owner === owner && card.key === one.card.key ? [card.config[card.key] ?? []] : []);
      if (one.card.key === "notes") share(one.before as Note[], one.after as Note[], theirs as Note[][], sameNote, stepNote);
      else share(one.before as Checklist[], one.after as Checklist[], theirs as Checklist[][], sameList, (lists, step) => stepList(lists, step, true));
    }
  };
}
/** `theirs`: what the cards of one other owner say. */
function share<T extends Entry>(before: T[], after: T[], theirs: T[][], same: (a: T, b: T) => boolean, step: (to: T[], one: Step<T>) => void) {
  const all = steps(before, after, same).map((one) => {
    const was = one.before, entry = (card: T[]) => card.find((e) => e.id === was?.id);
    // The cards that have it; a new one goes where another one of these is. Of several cards the ones that said just the same: a
    // copy on the PC that went its own way gets nothing.
    const having = theirs.filter((card) => was ? entry(card) : card.some((e) => before.some((b) => b.id === e.id)));
    const alike = having.filter((card) => was ? same(entry(card)!, was) : !steps(before, card, same).length);
    return { one, to: alike.length ? alike : having };
  });
  for (const { one, to } of all) for (const card of to) step(card, one);
}

/** The settings for a second card ("Duplizieren"): its lists and notes are its own from the start, so they get ids of their own.
 * With the old ones an entry from a phone would be made in both cards for as long as they say the same. */
export function withOwnEntries(config: WidgetConfig): WidgetConfig {
  const { lists, notes } = config;
  if (!lists && !notes) return config;
  return { ...config, ...(lists ? { lists: lists.map((list) => ({ ...list, id: newId() })) } : {}), ...(notes ? { notes: notes.map((note) => ({ ...note, id: newId() })) } : {}) };
}

/** Once, for a profile from before that (migration 11 in profile.ts): until then the copy on a device's own pages stayed as it was
 * on the day it was made, so it now says what the PC's card says. Where several cards of the PC say different things, nobody
 * knows which one it is a copy of, and it stays. */
export function alignDeviceEntries(profile: Profile) {
  const cards = cardsOf(profile);
  for (const { owner, key, config } of cards) {
    if (!owner) continue;
    const from = cards.filter((card) => !card.owner && card.key === key && card.config[key]?.some((entry) => config[key]?.some((own) => own.id === entry.id)));
    if (new Set(from.map((card) => JSON.stringify(card.config[key]))).size === 1) say(config, key, from[0].config[key]);
  }
}
