// The editor of an own widget: at the right the widget itself, at the left the shelf with everything it can show or do, or
// the part that is open. Every tap counts at once and is saved by itself; "Rückgängig" goes back step by step, but never
// behind the moment the editor opened. What it stands on (the panel or a device) comes in from outside (`port`).
import "../locales/en-editors";
import "../locales/en-shortcut-editor";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Blocks, Clock, Gauge, LayoutTemplate, Monitor, Music, Trash2, ToggleRight, Wifi } from "lucide-react";
import { actionsOf } from "../actions/actionsOf";
import { ownWork, setEveryTime, withEveryTime } from "../actions/asking";
import { fromAction } from "../actions/fromAction";
import type { StepFields } from "../actions/stepCheck";
import { partsOf, useBlockData } from "../CustomWidget";
import { useDeckActions, useHistory, useProfile, useSnapshotOf } from "../DeckContext";
import { formatReading, readSource, sampleCustom, type Block, type Context, type CustomWidget, type WidgetTemplate } from "../custom";
import { useRemoveTemplate } from "../dialogs/removeTemplate";
import { useHaCatalog } from "../haInterest";
import { t } from "../i18n";
import { newId } from "../ids";
import { withUnit } from "../numberFormat";
import { openSettingsTab } from "../IntegrationGuide";
import { maxShortcuts } from "../shortcutCards";
import type { Profile, Shortcut, Widget, WidgetConfig } from "../types";
import { cardTextScale } from "../featureHooks";
import { checkWidgetImport, type WidgetImport } from "../widgetShare";
import { lastReadings } from "../widgets/recentReadings";
import { WidgetImportPreview } from "../WidgetImportPreview";
import { fileOf, readWidgetFile, takenOver, type WidgetFile } from "./widgetFile";
import { Begin } from "./Begin";
import { Bench, type CardFace } from "./Bench";
import { createCarry, type Carried } from "./carry";
import { keepStill } from "./hand";
import { NameInput, writeTyped } from "./controls";
import { EditorShell } from "./EditorShell";
import { ownSteps, type Kept } from "./ownSteps";
import { inOneRow, lineAt, type Box } from "./places";
import { Shelf, type Area, type ShelfBoard, type ShelfThing } from "./Shelf";
import { byKeyboard, calm, focusOn, focusPart, keepFocus, layerOf as layer, useWay } from "./way";
import { addPart, changePart, copyPart, maxParts, movePart, removePart, sameParts, sizesThatCount } from "./custom/customDoc";
import { boardsIn, folderOf, foldersBoard, foldersOf, moreThings } from "./custom/more";
import { asksEvery, buttonFor, entryFor, follow, ownEntry, putEntry, usesOf, type Does } from "./custom/ownEntry";
import { PartDetail, partName, thingOfAction, thingOfSource } from "./custom/PartDetail";
import { swapped, untouched, type SwapWhat } from "./custom/swap";
import { boardsOf, findThings, hasDiscord, hasHome, onShelf, sensorsBoard, thingsOf, type AreaId, type Thing } from "./custom/things";
import { Templates } from "./custom/Templates";
import { templateLimit, WidgetDetail } from "./custom/WidgetDetail";
import { readyMade } from "./custom/widgetDraft";
import { deedsOf, type Deed, type DeedArea } from "./shortcuts/deeds";
import { AskFor, asksHere, asksWindows, Chain, chosenPath, Programs } from "./shortcuts/shelfParts";
import { buttonOf, dressed, inRow, main, onlyLast, pause, say as sayStep, stepsOf, withStep, withSteps } from "./shortcuts/steps";
import { useKnown, type ReadState } from "./shortcuts/useKnown";
import { usePaint } from "./shortcuts/usePaint";
import { signNameOf } from "./signs";
import "./shortcuts/shortcuts.css";

export interface EditorPort {
  /** The widget as it is saved now. */
  widget: Widget;
  face: (shown: Widget) => CardFace;
  /** `along`: shortcuts of its buttons change in the same step; the profile is there for them. */
  write: (change: (config: WidgetConfig, profile?: Profile) => void, along?: boolean) => void;
  /** It still shows the PC's widget and gets one of its own with the first change: what is changed for it stays as it is there. */
  follows?: boolean;
  undo: () => void;
  redo: () => void;
  /** Its empty place in the dashboard: where it comes from and goes back to. */
  slot: () => HTMLElement | null;
  /** The steps where they are not in the app's own history: a typical phone nobody has paired yet. */
  steps?: Kept;
  /** Why some parts have no place on the card. */
  hiddenTitle: string;
  /** The card is a picture that comes a moment later (a device draws it): it cannot make room for what is in the hand, so a
   * line shows the place. */
  late?: boolean;
  /** Which sizes change something for a part on this card; without it as the PC arranges it. */
  sizes?: (custom: CustomWidget, ctx: Context, id: string, card: HTMLElement | null) => NonNullable<Block["size"]>[];
}
export interface WidgetEditorProps { port: EditorPort; from?: Element | null; onClose: () => void }

type Left = { view: "shelf"; instead?: { part: string; what: SwapWhat }; /** A button of several steps: its first one is chosen now. */ gathers?: true } | { view: "part"; id: string; /** What was just chosen for it on the shelf. */ back?: SwapWhat } | { view: "widget" };
/** A ready-made widget that only shows itself. `of`: the one on the shelf, whose parts have other ids. */
type Trial = { name: string; custom: CustomWidget; of: CustomWidget };
/** The way back to a widget: `steps` of the history while the editor is open, the widget itself once it is closed. */
interface Back { before: CustomWidget; after: CustomWidget; title: string; named?: string; steps: number }
/** A widget of the person's own that something else took the place of here, and what is said about it. `at`: the step that did it. */
interface Gone extends Omit<Back, "after" | "steps"> { text: string; at: number }
/** The one message of the editor, in the place of the sentence below the widget. `undo`: about a change that takes much with
 * it. It goes with the next change, so its "Rückgängig" always means the last one. */
interface Notice { text: string; undo?: Back }
/** Something for the shelf to ask about first, and the place it was dropped on. */
interface Asking { thing: Thing; index?: number }
const guestId = "guest", none: CustomWidget = { layout: "row", blocks: [] };
const areas = (): (Area & { id: AreaId | "templates" })[] => [{ id: "templates", name: t("Vorlagen"), icon: LayoutTemplate }, { id: "pc", name: t("PC"), icon: Monitor }, { id: "net", name: t("Internet"), icon: Wifi }, { id: "music", name: t("Musik"), icon: Music },
  { id: "time", name: t("Zeit"), icon: Clock }, { id: "buttons", name: t("Knöpfe"), icon: ToggleRight }];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const freshIds = (custom: CustomWidget): CustomWidget => ({ ...structuredClone(custom), blocks: custom.blocks.map((b) => ({ ...structuredClone(b), id: newId() })) });
/** What the shelf can offer on this PC. */
function useShop() {
  const snapshot = useSnapshotOf("sensors", "haStatus", "discord"), ha = useHaCatalog(), profile = useProfile(), audioProfiles = profile.settings.audioProfiles;
  // The names and kinds decide what is offered; the values come with the tiles.
  const key = JSON.stringify([snapshot.sensors.map((s) => [s.id, s.name, s.group, s.unit, s.kind, s.value === null]), snapshot.haStatus, !!snapshot.discord?.ready, ha.map((c) => [c.id, c.name]), profile.shortcuts.map((s) => [s.id, s.label, s.own, s.sign, !!s.icon]), audioProfiles]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => { const shop = { snapshot, shortcuts: profile.shortcuts, audioProfiles: audioProfiles ?? [], ha }; return { shop, things: thingsOf(shop), ready: readyMade(shop) }; }, [key]);
}

export function WidgetEditor({ port, from, onClose }: WidgetEditorProps) {
  const { widget } = port, { run, toast, fileDone } = useDeckActions(), profile = useProfile(), deck: Kept = useHistory(), history = port.steps ?? deck, { shop, things, ready } = useShop(), removeTemplate = useRemoveTemplate();
  const own = profile.settings.widgetTemplates ?? [], saved = widget.config.custom ?? none, title = widget.config.title ?? "";

  /* ---------- the widget and its steps ---------- */
  // One with content is never saved empty: until something is in it again, only the editor knows that it is empty. One that was empty when
  // its editor opened may be so again: that is a step like every other, and `blank` only keeps its arrangement.
  const [mayBeEmpty] = useState(!saved.blocks.length), [blank, setBlank] = useState<CustomWidget | null>(saved.blocks.length ? null : { ...none, layout: saved.layout }), [trial, setTrial] = useState<Trial | null>(null);
  /** It has content on the dashboard still. */
  const emptied = !!blank && saved.blocks.length > 0;
  const doc = blank ?? saved, base = trial?.custom ?? doc, latest = useRef(doc);
  useLayoutEffect(() => { latest.current = doc; });
  const [steps, setSteps] = useState({ history, back: 0, forth: 0 });
  if (steps.history !== history) setSteps({ ...ownSteps(steps.history, history, steps), history });
  const [changed, setChanged] = useState(false), [said, say] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    let timer = 0;
    // Not while the keyboard stands on its button.
    const wait = () => { timer = window.setTimeout(() => { if (document.querySelector(".we-notice")?.contains(document.activeElement)) wait(); else setNotice(null); }, notice.undo ? 12_000 : 7000); };
    wait();
    return () => window.clearTimeout(timer);
  }, [notice]);
  // Whether the profile took a change is known once it is drawn: it refuses what is too large (and says so itself). Only then it
  // is called saved, and said.
  const [importing, setImporting] = useState<{ file: WidgetFile; widget: WidgetImport; entries: Shortcut[] } | null>(null);
  const waiting = useRef<{ was: Widget; list: Profile["shortcuts"]; then?: () => void; /** So many steps are taken back as soon as it is there. */ back?: number } | null>(null), [, look] = useReducer((n: number) => n + 1, 0);
  /** The way back to them goes along with "Fertig", whatever was tapped since, but not once that step was taken back. `begun`: the
   * next one, from "Leer anfangen" until the first part is there. */
  const gone = useRef<Gone[]>([]), begun = useRef<Gone | null>(null), goneNow = () => (waiting.current ? gone.current : gone.current.filter(({ at }) => at <= steps.back)).at(-1) ?? null;
  const write = (change: (config: WidgetConfig) => void, then?: () => void, entries?: (profile: Profile) => void) => {
    // What was taken back is over once something else is done.
    if (!waiting.current) gone.current = gone.current.filter(({ at }) => at <= steps.back);
    waiting.current = { was: waiting.current?.was ?? widget, list: waiting.current?.list ?? profile.shortcuts, then };
    setNotice(null);
    if (entries) port.write((config, p) => { if (p) entries(p); change(config); }, true); else port.write(change);
    look();
  };
  const taken = useEffectEvent(() => {
    const made = waiting.current;
    waiting.current = null;
    if (!made) return;
    // In the profile now, or not taken by it. A typical phone nobody has paired is not part of the profile, and what stands on it could
    // still get there: its file goes on waiting.
    const refused = made.was === widget && made.list === profile.shortcuts;
    if (refused || !port.steps) arriving.current?.done();
    arriving.current = null;
    if (refused) {
      settled.current = null;
      if (blank) begun.current ??= gone.current.find(({ at }) => at > steps.back) ?? null;
      gone.current = gone.current.filter(({ at }) => at <= steps.back);
      return;
    }
    // In a full history the count stands still.
    for (const one of gone.current) one.at = Math.min(one.at, steps.back);
    setChanged(true);
    made.then?.();
    if (made.back) stepBack(made.back);
  });
  useLayoutEffect(() => { taken(); });
  /** The file whose widget is on its way into the profile. */
  const arriving = useRef<WidgetFile | null>(null), closed = useRef(false);
  const dropFiles = useEffectEvent(() => { closed.current = true; importing?.file.done(); arriving.current?.done(); });
  useEffect(() => { closed.current = false; return () => dropFiles(); }, []);
  /** Several changes right after one another each start from the one before. `then`: once it counts. */
  const put = (next: CustomWidget, then?: () => void, config?: (config: WidgetConfig) => void, entries?: (profile: Profile) => void) => {
    if (next === latest.current && !config && !entries) return;
    latest.current = next;
    const empty = !next.blocks.length;
    if (empty && (!mayBeEmpty || (!saved.blocks.length && !waiting.current))) { setNotice(null); setTrial(null); setBlank(next); then?.(); return; }
    write((c) => { if (empty) delete c.custom; else c.custom = structuredClone(next); config?.(c); }, () => { setTrial(null); setBlank(empty ? next : null); then?.(); }, entries);
    if (begun.current) { gone.current.push({ ...begun.current, at: steps.back + 1 }); begun.current = null; }
  };
  const flush = () => { (document.activeElement as HTMLElement | null)?.blur?.(); };
  /** `times`: what one message is about may be several steps. */
  const stepBack = (times: number) => {
    setNotice(null);
    if (trial) setTrial(null);
    else if (blank && saved.blocks.length) { begun.current = null; setBlank(null); say(t("Rückgängig gemacht")); }
    else if (steps.back) { setBlank(null); for (let i = 0; i < times; i++) port.undo(); say(t("Rückgängig gemacht")); }
  };
  const undo = (times = 1) => {
    keepFocus();
    // A colour or word that still waits is a step of its own, which there is once the profile took it.
    writeTyped();
    if (waiting.current) waiting.current.back = times; else stepBack(times);
  };
  const redo = () => { keepFocus(); setNotice(null); if (steps.forth && !emptied) { setBlank(null); port.redo(); say(t("Wiederholt")); } };
  const leaveTrial = () => { keepFocus(); setTrial(null); };

  /* ---------- the left side ---------- */
  const fresh = untouched(doc, [sampleCustom(), ...ready.map((r) => r.custom), ...own.map((o) => o.custom)]);
  const [left, setLeft] = useState<Left>({ view: "shelf" }), [area, setArea] = useState<AreaId | "templates">(fresh && doc.blocks.length ? "templates" : "pc"), [query, setQuery] = useState(""), [swapArea, setSwapArea] = useState<AreaId>("pc"), [asking, setAsking] = useState<Asking | null>(null);
  const [glow, setGlow] = useState<string | null>(null);
  const open = left.view === "part" ? doc.blocks.find((b) => b.id === left.id) : undefined, instead = left.view === "shelf" && left.instead && doc.blocks.some((b) => b.id === left.instead!.part) ? left.instead : undefined;
  const gathers = left.view === "shelf" && !instead ? left.gathers : undefined;
  const [folder, setFolder] = useState<DeedArea | null>(null), shelf = () => { setLeft({ view: "shelf" }); setAsking(null); };
  // Everything else a button can do is read once something of it can be seen. A phone nobody has paired is not part of the profile, where
  // the shortcut of such a button would lie.
  const [needed, need] = useState(false), wide = !port.steps, wants = wide && ((left.view === "shelf" && (!!query || area === "buttons" || (!!instead && instead.what !== "source"))) || (!!open && (!!ownEntry(open.action, profile.shortcuts) || !!ownEntry(open.longAction, profile.shortcuts))));
  if (wants && !needed) need(true);
  const { known, can, state: programs, read } = useKnown(needed), offered = useMemo(() => (needed ? [...things, ...moreThings(deedsOf(known, can), things)] : things), [needed, known, can, things]);
  useEffect(() => { if (wants) read(); }, [wants, read]);
  const full = base.blocks.length >= maxParts, nameOf = (block: Block) => partName(block, things);
  const fullText = () => t("Mehr als {n} Teile passen nicht. Entferne erst eins.", { n: maxParts });
  useEffect(() => { if (!glow) return; const timer = window.setTimeout(() => setGlow(null), 1600); return () => window.clearTimeout(timer); }, [glow]);

  /** The ready-made ones, for whoever looks at an empty widget. */
  const showReady = () => { setQuery(""); setFolder(null); setArea("templates"); shelf(); focusOn(".we-template"); };
  /** The profile as it is by now: a picture or a dialog of Windows takes its time, and something else may have changed meanwhile. */
  const newest = useRef(profile);
  useLayoutEffect(() => { newest.current = profile; });
  const shapes = useRef(new Map<string, Thing>());
  shapes.current = new Map(offered.map((thing) => [thing.id, thing]));
  /** The shortcut a button gets for what no ready-made action does. Null: the person chose nothing, or there is no room. */
  const entryOf = (deed: Deed, input?: string): Shortcut | null => {
    if (newest.current.shortcuts.length >= maxShortcuts) { setNotice({ text: noRoom() }); return null; }
    const id = newId();
    if (deed.steps) return { ...withSteps({ id, label: deed.name, type: "app", target: "" }, deed.steps()), sign: signNameOf(deed.icon), own: true };
    return { ...buttonOf(id, deed.make(input), known), own: true };
  };
  const paint = usePaint(known), paintEntry = (entry: Shortcut) => paint(entry.id, main(stepsOf(entry)));
  const noRoom = () => t("Mehr als {n} Knöpfe insgesamt gehen nicht. Lösche erst einen.", { n: maxShortcuts });
  /** The part a thing becomes. */
  const partOf = (thing: Thing, input?: string): { block: Block; entry?: Shortcut } | null => {
    if (thing.deed) { const entry = entryOf(thing.deed, input); return entry && { block: { id: newId(), ...buttonFor(entry) }, entry }; }
    return { block: { id: newId(), ...thing.make(input), ...(thing.asks === "image" ? { image: input } : {}) } };
  };
  /** What a dialog of Windows has to say first; null: the person chose nothing. */
  const fromDialog = async (thing: Thing): Promise<string | null> => {
    const answer = thing.asks === "image" ? await run("icon.pick", { size: 384 }) : await chosenPath(run, thing.asks as Exclude<typeof thing.asks, "image" | undefined>);
    return typeof answer === "string" && answer && !closed.current ? answer : null;
  }, inDialog = (thing: Thing) => thing.asks === "image" || asksWindows(thing.asks);
  /** Changes what a button does, as a shortcut of its own: one that another place has as well stays there as it is. */
  const changeEntry = (part: string, does: Does, make: (entry: Shortcut) => Shortcut, then?: () => void) => {
    const profile = newest.current, block = latest.current.blocks.find((b) => b.id === part), base = block && entryFor(block, does, profile.shortcuts);
    if (!base) return;
    const alone = profile.shortcuts.includes(base) && !port.follows && usesOf(profile, base.id) === 1, id = alone ? base.id : newId();
    if (!alone && profile.shortcuts.length >= maxShortcuts) { setNotice({ text: noRoom() }); return; }
    const made = (from: Shortcut): Shortcut => ({ ...make(structuredClone(from)), id, own: true }), now = made(base);
    put(changePart(latest.current, part, (b) => { b[does] = { kind: "shortcut", id }; if (does === "action") follow(b, base, now); }), () => { paintEntry(now); then?.(); }, undefined, (p) => putEntry(p, profile, made(p.shortcuts.find((one) => one.id === id) ?? base)));
  };
  const changeSteps = (part: string, does: Does, make: (steps: StepFields[]) => StepFields[], then?: () => void) =>
    changeEntry(part, does, (entry) => { const was = stepsOf(entry); return dressed(withSteps(entry, make(was)), was, known); }, then);
  const stepsAt = (part: string, does: Does) => { const block = latest.current.blocks.find((b) => b.id === part), entry = block && entryFor(block, does, newest.current.shortcuts); return entry ? stepsOf(entry) : []; };
  /** One more step for a button. */
  const more = (part: string, does: Does, step: StepFields) => {
    const next = withStep(stepsAt(part, does), step, known);
    if (typeof next === "string") { setNotice({ text: next }); return; }
    changeSteps(part, does, (list) => { const now = withStep(list, step, known); return typeof now === "string" ? list : now; }, () => { setGlow(part); say(t("Schritt {n}: {name}", { n: next.indexOf(step) + 1, name: sayStep(step, known).name })); });
  };
  /** What a change says when it also took the place of the person's own widget: one message, one way back to that. */
  const together = (over: Notice, text: string, after: CustomWidget): Notice => ({ text, undo: { ...over.undo!, after, steps: over.undo!.steps + 1 } });
  /** The first part after "Leer anfangen" is what replaces the widget from before. */
  const fromEmpty = (): Notice | null => (blank && begun.current ? { text: begun.current.text, undo: { ...begun.current, after: none, steps: 0 } } : null);
  const add = async (thing: Thing, index?: number, input?: string) => {
    if ((trial?.custom ?? latest.current).blocks.length >= maxParts) { setNotice({ text: fullText() }); return; }
    if (thing.deed?.several) { setQuery(""); setArea("buttons"); setFolder("apps"); setAsking(null); setLeft({ view: "shelf", gathers: true }); focusOn(".we-search input"); return; }
    if (thing.asks !== "image" && asksHere(thing.asks) && input === undefined) { setQuery(""); setArea("buttons"); setLeft({ view: "shelf", ...(gathers ? { gathers } : {}) }); setAsking({ thing, index }); return; }
    let answer = input;
    if (inDialog(thing)) { const chosen = await fromDialog(thing); if (chosen === null) return; answer = chosen; }
    // From here on nothing waits: the next tap finds what this one did.
    const made = partOf(thing, answer);
    if (!made) return;
    const { block, entry } = made, over = settle() ?? fromEmpty(), next = addPart(latest.current, block, index);
    if (next) put(next, () => { setGlow(block.id); if (entry) paintEntry(entry); if (gathers) setLeft({ view: "shelf", instead: { part: block.id, what: "action:next" } }); if (over) setNotice(together(over, t("{what}, „{name}“ hinzugefügt.", { what: over.text, name: nameOf(block) }), next)); say(t("„{name}“ hinzugefügt, Platz {n} von {all}", { name: nameOf(block), n: next.blocks.indexOf(block) + 1, all: next.blocks.length })); }, undefined, entry && ((p) => putEntry(p, newest.current, entry)));
  };
  const take = (id: string, input?: string, index?: number) => {
    const thing = shapes.current.get(id);
    if (!thing) return;
    if (!instead) { void add(thing, index, input); return; }
    if (thing.asks !== "image" && asksHere(thing.asks) && input === undefined) { setQuery(""); setAsking({ thing }); return; }
    void swapIn(thing, instead, input);
  };
  /** Something else in the place of what a part shows or does, of one step of that, or one more step. */
  const swapIn = async (thing: Thing, { part, what }: { part: string; what: SwapWhat }, answer?: string) => {
    let input = answer;
    if (inDialog(thing)) { const chosen = await fromDialog(thing); if (chosen === null) return; input = chosen; }
    const { does, step: at } = doesOf(what);
    if (does && at !== undefined) {
      const { action } = thing.make(input), alone = thing.deed ? thing.deed.make(input) : action && fromAction(action);
      if (!alone) return;
      const step = at === "next" || stepsAt(part, does).length > 1 ? inRow(alone) : alone;
      if (at === "next") more(part, does, step);
      else changeSteps(part, does, (list) => list.map((one, i) => (i === Number(at) ? step : one)), () => { say(thing.name); backTo(part, what); });
      return;
    }
    const entry = thing.deed ? entryOf(thing.deed, input) : undefined;
    if (entry === null) return;
    // "Jedes Mal fragen" belongs to the button and stays, whatever it does.
    const every = !!does && asksEvery(latest.current.blocks.find((b) => b.id === part)?.[does], newest.current.shortcuts);
    if (entry && every) setEveryTime(entry, true);
    put(changePart(latest.current, part, (block) => {
      const was = what === "source" ? thingOfSource(things, block.source) : what === "action" ? thingOfAction(things, block.action, block.type) : undefined;
      const next = swapped(block, was?.make(), entry ? buttonFor(entry) : thing.make(input), what), now = does && next[does];
      if (does && now && every && fromAction(now)) next[does] = withEveryTime(now, true);
      for (const key of Object.keys(block)) delete (block as unknown as Record<string, unknown>)[key];
      Object.assign(block, next);
    }), () => { say(thing.name); if (entry) paintEntry(entry); backTo(part, what); }, undefined, entry && ((p) => putEntry(p, newest.current, entry)));
  };
  /** From the shelf back to the part something was chosen for, where that stands. */
  const backTo = (part: string, what: SwapWhat) => { setAsking(null); setQuery(""); setFolder(null); setLeft({ view: "part", id: part, back: what }); focusOn(`[data-swap="${what}"]`); };
  /** Where the shelf was left: it is there again just so. */
  const shelfPlace = useRef({ key: "", top: 0 });
  const remove = (id: string, over?: Notice | null) => {
    const before = latest.current, i = before.blocks.findIndex((b) => b.id === id);
    if (i < 0) return;
    const name = nameOf(before.blocks[i]), text = over ? t("{what}, „{name}“ entfernt.", { what: over.text, name }) : t("„{name}“ entfernt.", { name }), after = removePart(before, id);
    put(after, () => {
      if (left.view === "part") shelf();
      setNotice(over ? together(over, text, after) : { text, undo: { before, after, title, steps: 1 } });
      say(text);
      focusPart((after.blocks[i] ?? after.blocks[i - 1])?.id);
    });
  };
  const move = (id: string, by: number, over?: Notice | null) => {
    const from = latest.current.blocks.findIndex((b) => b.id === id), next = movePart(latest.current, id, from + by), n = next.blocks.findIndex((b) => b.id === id);
    put(next, () => { if (over) setNotice(together(over, over.text, next)); say(t("Platz {n} von {all}", { n: n + 1, all: next.blocks.length })); });
  };
  const openPart = (id: string) => { settle(); setAsking(null); setNotice((now) => (now?.undo ? now : null)); setLeft({ view: "part", id }); focusOn(".we-left .we-name input, .we-left .we-detail > footer button:not(:disabled)"); };

  /* ---------- ready-made ones, files ---------- */
  const names = new Set([...ready, ...own].map(({ name }) => name));
  const isBuilt = (custom: CustomWidget) => custom.blocks.length > 0 && !untouched(custom, [sampleCustom(), ...ready.map((r) => r.custom), ...own.map((o) => o.custom)]);
  /** The next change takes the place of `before`. One after the other: the way leads back to the first one. */
  const replace = (before: CustomWidget, text: string, named?: string) => {
    const was = begun.current ?? goneNow(), first = was && !sameParts(before, was.before) ? was : null;
    if (first || isBuilt(before)) begun.current = { before: first?.before ?? before, title: first?.title ?? title, named: named ?? first?.named, text, at: 0 };
  };
  const apply = ({ name, custom: next }: Pick<Trial, "name" | "custom">, entries: Shortcut[] = []): Notice => {
    const before = latest.current, text = t("Vorlage „{name}“ übernommen", { name });
    // A name the person gave stays; one that came with a template goes with it.
    const named = !title.trim() || names.has(title) ? name.slice(0, 60) : undefined, notice: Notice = { text, undo: { before, after: next, title, named, steps: 1 } }, built = isBuilt(before);
    replace(before, text, named);
    put(next, () => { say(text); if (built) setNotice(notice); focusPart(next.blocks[0]?.id); }, named === undefined ? undefined : (config) => { config.title = named; }, entries.length ? (p) => { p.shortcuts.push(...structuredClone(entries)); } : undefined);
    return notice;
  };
  /** What shows at the right is what counts: whoever goes on with a template that only shows itself, or presses "Fertig", has taken
   * it. "Zurück", Escape and "Rückgängig" leave it. */
  const settled = useRef<Trial | null>(null), settle = (): Notice | null => { if (!trial || settled.current === trial) return null; settled.current = trial; return apply(trial); };
  const chooseTemplate = ({ name, custom }: { name: string; custom: CustomWidget }) => {
    if (trial?.of === custom) { settle(); return; }
    const shown: Trial = { name, custom: freshIds(custom), of: custom };
    if (fresh) apply(shown); else { setNotice(null); setTrial(shown); say(`${t("So sähe es aus.")} ${t("Es gilt, sobald du weitermachst. „Zurück“ lässt alles, wie es war.")}`); }
  };
  const load = async () => {
    const file = await readWidgetFile(run, fileDone);
    if (!file) return;
    if (closed.current) { file.done(); return; }
    const checked = checkWidgetImport(file.data, { shortcuts: profile.shortcuts, audioProfiles: profile.settings.audioProfiles ?? [] });
    if (!checked.ok) { file.done(); setNotice({ text: t(checked.reason) }); return; }
    // The preview shows the marks, so it says what asks.
    const { custom, entries } = takenOver(checked.widget, ownWork(profile.shortcuts, actionsOf(profile)));
    setImporting({ file, entries, widget: { ...checked.widget, custom, actions: checked.widget.actions.map((one) => { const block = custom.blocks.find(({ id }) => id === one.block.id) ?? one.block, action = one.long ? block.longAction : block.action; return { ...one, block, ...(one.shortcut && action?.kind === "shortcut" ? { shortcut: entries.find(({ id }) => id === action.id) } : {}) }; }) } });
  };
  const { update } = useDeckActions();
  const keep = () => {
    const name = title.trim() || t("Mein Widget"), known = own.find((template) => sameParts(template.custom, latest.current));
    if (known) { setNotice({ text: t("Das ist schon deine Vorlage „{name}“.", { name: known.name }) }); return; }
    update((p) => { const list = p.settings.widgetTemplates ?? []; if (list.length < templateLimit) p.settings.widgetTemplates = [...list, { id: newId(), name: name.slice(0, 60), custom: structuredClone(latest.current) }]; }, { history: false });
    setNotice({ text: t("„{name}“ ist jetzt eine Vorlage.", { name }) });
  };
  const saveFile = async () => {
    const name = title.trim() || "Widget", file = fileOf(name, latest.current, profile.shortcuts, new Map(shop.ha.map((one) => [one.id, one.name])));
    if ("error" in file) { setNotice({ text: t(file.error) }); return; }
    if (!await run("json.export", { kind: "widget", name, data: file.data })) return;
    const said = [file.emptied && t("Programme, Ordner und Adressen deiner Knöpfe fehlen in der Datei: Sie gehören zu deinem PC."), file.shortened > 0 && t("Webadressen gekürzt: {n} (ohne Parameter, Anker und Anmeldedaten).", { n: file.shortened })].filter(Boolean);
    if (said.length) setNotice({ text: [t("Gesichert."), ...said].join(" ") });
  };

  /* ---------- something in the hand ---------- */
  const bench = useRef<{ boxes: readonly Box[]; card: HTMLElement | null }>({ boxes: [], card: null }), ghost = useRef<HTMLDivElement>(null);
  const inWindow = (id: string): DOMRect | null => { const { boxes, card } = bench.current, box = boxes.find((b) => b.id === id), own = card?.getBoundingClientRect(); return box && own ? new DOMRect(own.left + box.x, own.top + box.y, box.w, box.h) : null; };
  const ports = {
    layer, ghost: () => ghost.current, bench: () => layer()?.querySelector(".we-right")?.getBoundingClientRect() ?? null, bin: () => layer()?.querySelector(".we-bin")?.getBoundingClientRect() ?? null, reduced: calm,
    boxes: () => { const own = bench.current.card?.getBoundingClientRect(); return own ? (trial?.custom ?? latest.current).blocks.flatMap((b) => { const box = bench.current.boxes.find((one) => one.id === b.id); return box ? [{ ...box, x: own.left + box.x, y: own.top + box.y }] : []; }) : []; },
    // Places are counted among the parts that show; the ones a rule hides keep theirs.
    drop: ({ what, part }: { what: Thing | null; part: string | null }, index: number) => {
      const place = realPlace(trial?.custom ?? latest.current, part, index);
      if (!part) { if (what) void add(what, place); return; }
      // Taken over already when it was lifted (liftPart).
      const next = movePart(latest.current, part, place), over = lifted.current;
      if (next !== latest.current) put(next, () => { if (over) setNotice(together(over, over.text, next)); });
    },
    remove: ({ part }: { part: string | null }) => { if (part) remove(part, lifted.current); },
    landing: ({ part }: { part: string | null }) => inWindow(part ?? guestId),
  };
  /** What a lifted part of a ready-made widget took the place of. */
  const lifted = useRef<Notice | null>(null);
  const latestPorts = useRef(ports);
  useLayoutEffect(() => { latestPorts.current = ports; });
  /** `index` among the parts drawn now, as a place among all others. */
  const realPlace = (custom: CustomWidget, part: string | null, index: number) => {
    const others = custom.blocks.filter((b) => b.id !== part), shown = others.filter((b) => bench.current.boxes.some((box) => box.id === b.id)), next = shown[index];
    return next ? others.indexOf(next) : others.length;
  };
  const [carry] = useState(() => createCarry<Thing | null>(() => latestPorts.current));
  const held: Carried<Thing | null> | null = useSyncExternalStore(carry.subscribe, carry.get);
  useEffect(() => { const still = keepStill(document.querySelector<HTMLElement>(".we-layer")!, () => !!carry.get()); return () => { still(); carry.cancel(); }; }, [carry]);
  const picture = (Icon: Thing["icon"], name: string): ReactNode => <span className="we-ghost-tile"><Icon size={26} aria-hidden="true" /><span>{name}</span></span>;
  const liftThing = (event: PointerEvent, id: string, tile: HTMLElement) => { if (!instead) carry.press(event, tile, () => { const thing = shapes.current.get(id); return thing ? { what: thing, part: null, picture: picture(thing.icon, thing.name) } : null; }, () => take(id), true); };
  const liftPart = (event: PointerEvent, id: string, _surface: HTMLElement, tap: () => void) => { carry.press(event, null, () => { lifted.current = settle(); const block = latest.current.blocks.find((b) => b.id === id); return block ? { what: null, part: id, picture: picture((thingOfSource(things, block.source) ?? thingOfAction(things, block.action))?.icon ?? Blocks, nameOf(block)) } : null; }, tap); };

  /* ---------- what the card shows now ---------- */
  const lands = held && held.index !== null && (held.part || base.blocks.length < maxParts) ? held.index : null;
  let custom = base;
  if (held && lands !== null && !port.late) {
    const place = realPlace(base, held.part, lands);
    if (held.part) custom = movePart(base, held.part, place);
    else if (held.what) custom = addPart(base, { id: guestId, ...held.what.make() }, place) ?? base;
  }
  const guest = held && lands !== null && !port.late ? held.part ?? guestId : null, empty = !custom.blocks.length, drawn = bench.current.boxes;
  /** Where it would land, unless it lies there already. */
  const line = held && lands !== null && port.late && drawn.findIndex((box) => box.id === held.part) !== lands ? lineAt(drawn.filter((box) => box.id !== held.part), lands, held.part ? inOneRow(drawn) : undefined) : null;
  const shown: Widget = { ...widget, config: { ...widget.config, custom: empty ? undefined : custom, ...(trial && (!title.trim() || names.has(title)) ? { title: trial.name } : {}) } };
  const face = port.face(shown);

  /* ---------- out of the dashboard and back ---------- */
  const { leaving, leave } = useWay({ id: widget.id, from, slot: port.slot, onClose });
  const done = () => {
    // Once is enough, whatever is going on: a drag ends, what was typed is written.
    if (leaving.current) return;
    leaving.current = true;
    carry.cancel();
    flush();
    writeTyped();
    // One message goes along, and still leads back once the editor is gone: about a widget of the person's own that was replaced
    // here, unless it is back; else the last one.
    const lately = settle() ?? (waiting.current ? null : notice), lost = goneNow(), now = latest.current;
    const last = lost && now.blocks.length && !sameParts(now, lost.before) ? { text: lost.text, undo: { ...lost, after: now, steps: 0 } } : lately;
    if (blank && !trial) { if (emptied) toast(t("Ohne Inhalt geht es nicht. Dein Widget ist wie vorher.")); }
    else if (last?.undo) toast(last.text, { label: t("Rückgängig"), run: () => putBack(last.undo!) });
    leave();
  };
  /** Unless the widget was changed meanwhile; then it says so. What it takes away can come again: nobody loses anything here. */
  const putBack = ({ before, after, title: was, named }: Back) => {
    let done = false;
    port.write((c) => { if (!same(c.custom, after)) return; done = true; c.custom = structuredClone(before); if (named !== undefined && (c.title ?? "") === named) { if (was) c.title = was; else delete c.title; } });
    window.setTimeout(() => {
      if (done) toast(t("Rückgängig gemacht"), { label: t("Wiederholen"), run: () => putBack({ before: after, after: before, title: named ?? was, named: named === undefined ? undefined : was, steps: 0 }) });
      else toast(t("Das Widget wurde seitdem schon wieder geändert."));
    });
  };
  const onEscape = () => {
    if (carry.cancel()) return true;
    if (asking) { setAsking(null); return true; }
    if (query) { setQuery(""); return true; }
    if (trial) { leaveTrial(); return true; }
    if (gathers) { setFolder("several"); shelf(); return true; }
    if (folder && left.view === "shelf") { setFolder(null); return true; }
    if (instead) { backTo(instead.part, instead.what); return true; }
    if (left.view !== "shelf") { const part = left.view === "part" ? left.id : undefined; shelf(); focusPart(part); return true; }
    return false;
  };

  const [plain, setPlain] = useState<readonly string[]>([]);
  const partRoom = () => {
    const cw = bench.current.card?.querySelector<HTMLElement>(".cw"), scale = cw ? cardTextScale(cw) || 1 : 1;
    return { width: (cw?.clientWidth ?? 0) / scale, height: (cw?.clientHeight ?? 0) / scale, target: (window.matchMedia?.("(any-pointer: coarse)").matches ? 44 : 32) / scale };
  };
  const sizesOf = (id: string) => (ctx: Context) => { if (port.sizes) return port.sizes(doc, ctx, id, bench.current.card); const all = partsOf(doc, ctx, id); return sizesThatCount(all.map(({ part }) => part), doc, partRoom(), all.findIndex((one) => one.id === id)); };
  return <EditorShell icon={Blocks} title={t("Eigenes Widget")} card={face} changed={changed || emptied || !!trial} saves={changed && !emptied} canUndo={!!trial || emptied || steps.back > 0} canRedo={steps.forth > 0 && !emptied} onUndo={() => undo()} onRedo={redo} onDone={done} onEscape={onEscape} said={said}
    settings={{ label: t("Ganzes Widget einstellen"), open: left.view === "widget", onToggle: () => { if (left.view === "widget") shelf(); else { settle(); setLeft({ view: "widget" }); } } }}
    left={(places, head) => <>
      {left.view === "widget" ? <WidgetDetail custom={doc} empty={!doc.blocks.length} templates={own.length} onBack={shelf} onKeep={keep} onExport={() => void saveFile()}
        onLayout={(layout, columns) => { const { columns: _old, ...rest } = latest.current; put({ ...rest, layout, ...(layout === "grid" ? { columns: columns ?? 2 } : {}) }); }} />
        : open ? <PartDetail key={open.id} block={open} custom={doc} things={things} sizesOf={sizesOf(open.id)} plain={plain.includes(open.id)} full={full} across={drawn.length > 1 ? inOneRow(drawn) : doc.layout !== "column"} curve={lastReadings<Record<string, number[]>>(`custom ${widget.id}`)?.[open.id]} back={left.view === "part" ? left.back : undefined} onBack={() => { shelf(); focusPart(open.id); }} onRemove={() => remove(open.id)} onMove={(by) => move(open.id, by)}
          change={(change) => put(changePart(latest.current, open.id, (block) => { const next = change(structuredClone(block)); for (const key of Object.keys(block)) delete (block as unknown as Record<string, unknown>)[key]; Object.assign(block, next); }))}
          onCopy={() => { const made = copyPart(latest.current, open.id); if (!made) { setNotice({ text: fullText() }); return; } put(made.doc, () => { setGlow(made.id); setLeft({ view: "part", id: made.id }); say(t("Kopiert")); focusOn(".we-left .we-name input, .we-left .we-detail > footer button:not(:disabled)"); }); }}
          onPicture={() => void run("icon.pick", { size: 384 }).then((image) => { if (typeof image === "string" && image) put(changePart(latest.current, open.id, (block) => { block.image = image; })); })}
          more={wide ? { known, change: (does, make) => changeEntry(open.id, does, make), steps: (does, make, then) => changeSteps(open.id, does, make, then) } : undefined}
          onSwap={(what) => { setQuery(""); setFolder(null); setSwapArea(doesOf(what).does ? "buttons" : thingOfSource(things, open.source)?.area ?? "pc"); setLeft({ view: "shelf", instead: { part: open.id, what } }); }} />
        : <CustomShelf places={places} head={head} things={offered} folder={folder} onFolder={setFolder} programs={programs} onAgain={() => read(true)} area={instead ? swapArea : area} place={shelfPlace} onArea={(next) => { setFolder(null); if (instead) setSwapArea(next as AreaId); else setArea(next as AreaId); setAsking(null); }} query={query} onQuery={setQuery} full={full && !instead} onTake={take} onLift={liftThing} focusSearch={byKeyboard()}
          talks={hasDiscord(shop)} home={hasHome(shop)} asking={asking?.thing} onAnswer={(input) => { const { thing, index } = asking!; setAsking(null); take(thing.id, input, index); }} onNoAnswer={() => setAsking(null)}
          instead={instead && { what: instead.what, toggles: doc.blocks.find((b) => b.id === instead.part)?.type === "toggle", title: insteadTitle(instead.what, nameOf(doc.blocks.find((b) => b.id === instead.part)!)), onBack: () => backTo(instead.part, instead.what) }}
          gathers={gathers && (() => { setFolder("several"); shelf(); })}
          strip={gathers ? <Chain steps={[]} names={[]} onOpen={() => undefined} /> : instead && doesOf(instead.what).step === "next" && (() => { const { part, what } = instead, does = doesOf(what).does!, list = stepsAt(part, does);
            return <Chain steps={list} names={list.map((step) => sayStep(step, known).name)} onOpen={(i) => backTo(part, list.length > 1 ? `${does}:${i}` : does)} onPause={list.length && !onlyLast(list.at(-1)!) ? () => more(part, does, pause()) : undefined} onDone={() => backTo(part, what)} />; })()}
          templates={<Templates own={own} ready={ready} shape={face.width / face.height} onTake={chooseTemplate} onFile={() => void load()} onDelete={(template: WidgetTemplate) => removeTemplate(template)}
            onEmpty={() => { const before = latest.current; replace(before, t("Neu angefangen")); setTrial(null); setArea("pc"); focusOn("[data-tile]"); if (before.blocks.length) put({ ...none }, () => { setNotice({ text: t("Leer. Tippe an, was du sehen willst."), undo: { before, after: none, title, steps: 1 } }); say(t("Leer. Tippe an, was du sehen willst.")); }); }} />} />}
      {/* The one place that removes something, always the same. */}
      {held?.part && <div className="we-bin" data-over={held.bin || undefined}><Trash2 size={22} aria-hidden="true" />{t("Hier loslassen zum Entfernen")}</div>}
    </>}
    right={(places) => <Bench face={face} parts={custom.blocks.map((block) => ({ id: block.id, name: nameOf(block) }))} selected={trial ? null : open?.id ?? instead?.part ?? null} fresh={glow} guest={guest} line={line} boxesRef={bench} hiddenTitle={port.hiddenTitle}
      onTap={openPart} onLift={liftPart} onMove={(part, by) => move(part, by, settle())} onRemove={(part) => remove(part, settle())} onPlain={setPlain}
      above={trial ? <div className="we-title we-trial"><p>{t("So sähe es aus.")}</p><button type="button" className="we-quiet" onClick={leaveTrial}>{t("Zurück")}</button><button type="button" className="we-quiet we-yes" onClick={settle}>{t("Übernehmen")}</button></div>
        : <div className="we-title"><span aria-hidden="true">{t("Name")}</span><NameInput label={t("Name des Widgets")} value={title} maxLength={60} placeholder={t("Eigenes Widget")} onWrite={(text) => write((config) => { if (text.trim()) config.title = text; else delete config.title; })} /></div>}
      empty={empty && <Begin icon={Gauge} ask={t("Was willst du sehen?")} say={places.upright ? t("Tippe unten an, was du sehen willst.") : t("Tippe links an, was du sehen willst.")} upright={places.upright} there={t("Es steht hier")} change={t("Antippen ändert es")} />}
      below={!held && notice ? <div className="we-foot we-notice"><span>{notice.text}</span>{notice.undo && <button type="button" className="we-link" onClick={() => undo(notice.undo!.steps)}>{t("Rückgängig")}</button>}</div>
        : !places.flat && (empty && !emptied && !held ? <p className="we-foot we-lead">{area !== "templates" && <>{t("Keine Idee?")}<button type="button" className="we-link" onClick={showReady}>{t("Fertige ansehen")}</button></>}</p> : <p className="we-foot we-lead">{held ? (held.bin ? t("Loslassen entfernt es.") : lands !== null ? t("Loslassen legt es hier ab.") : t("Zieh es auf dein Widget.")) : trial ? t("Es gilt, sobald du weitermachst. „Zurück“ lässt alles, wie es war.") : full && left.view === "shelf" && !instead && area !== "templates" ? fullText() : empty ? t("Dein Widget auf dem Dashboard bleibt so lange wie vorher.") : open || instead ? t("Zieh die Teile, um sie zu sortieren.") : places.upright ? t("Unten antippen fügt hinzu. Ein Teil antippen ändert es.") : t("Links antippen fügt hinzu. Ein Teil antippen ändert es.")}</p>)} />}>
    {held && createPortal(<div ref={ghost} className="we-ghost" aria-hidden="true">{held.picture}</div>, layer() ?? document.body)}
    {importing && <WidgetImportPreview widget={importing.widget} onCancel={() => { setImporting(null); importing.file.done(); }} onLoad={() => {
      const { file, widget: loaded, entries } = importing;
      setImporting(null);
      // A phone nobody has paired has no place for what the buttons do.
      if (profile.shortcuts.length + entries.length > maxShortcuts) { file.done(); setNotice({ text: noRoom() }); return; }
      arriving.current = file;
      apply({ name: loaded.name, custom: freshIds(loaded.custom) }, wide ? entries : []);
    }} />}
  </EditorShell>;
}

/** What a tap or a long press does, and which of its steps. */
function doesOf(what: SwapWhat): { does?: Does; step?: string } { const [does, step] = what.split(":"); return does === "action" || does === "longAction" ? { does, step } : {}; }
const insteadTitle = (what: SwapWhat, name: string) => (doesOf(what).step === "next" ? t("Was kommt nach „{name}“?", { name }) : doesOf(what).step !== undefined ? t("Was soll er stattdessen tun?") : what === "longAction" ? t("Lang drücken auf „{name}“", { name }) : what === "action" ? t("Was soll „{name}“ tun?", { name }) : t("Anderer Wert für „{name}“", { name }));

/** The shelf filled for an own widget. It asks the host only for what its area shows (useBlockData), and only while it is
 * there. */
function CustomShelf({ things, area, query, instead, gathers, templates, talks, home, asking, onAnswer, onNoAnswer, folder, onFolder, programs, onAgain, ...shelf }: Omit<Parameters<typeof Shelf<Thing>>[0], "areas" | "boards" | "placeholder" | "lineOf" | "before" | "nothing" | "instead" | "adds"> & {
  things: readonly Thing[]; area: AreaId | "templates"; instead?: { what: SwapWhat; /** For a switch. */ toggles: boolean; title: string; onBack: () => void }; /** The first of several steps is chosen: the way back from that. */ gathers?: () => void; templates: ReactNode; talks: boolean; home: boolean; asking?: Thing; /** The open group of everything else a button can do. */ folder: DeedArea | null; onFolder: (folder: DeedArea | null) => void; programs: ReadState; onAgain: () => void; onAnswer: (input: string) => void; onNoAnswer: () => void;
}) {
  const { does, step } = instead ? doesOf(instead.what) : {}, acts = !!does || !!gathers, stepping = step !== undefined || !!gathers;
  // A step is one thing: neither a whole shortcut nor several in a row.
  const shown = onShelf(things, acts && (stepping || !instead!.toggles)), fits = instead || gathers ? shown.filter((thing) => { const made = thing.make(); if (thing.deed?.several) return false; if (stepping && (thing.deed ? thing.deed.steps : made.action?.kind === "shortcut")) return false; return acts ? !!made.action : !!made.source && made.type !== "button" && (made.type !== "toggle" || made.source.kind === "ha") && !(instead!.what.startsWith("var:") && made.source.kind === "formula"); }) : shown;
  const offered = areas().filter(({ id }) => (instead || gathers ? id !== "templates" && fits.some((thing) => thing.area === id) : true)), now = offered.some(({ id }) => id === area) ? area : offered[0]?.id ?? "pc";
  const found = query ? findThings(fits, query) : [];
  const groups = now === "buttons" ? foldersOf(fits) : [], inside = query ? undefined : groups.find(({ id }) => id === folder);
  const boards: ShelfBoard<Thing>[] = inside ? boardsIn(fits, inside.id) : query ? (found.length ? [{ title: t("Gefunden"), things: found, first: 24 }] : []) : now === "templates" ? [] : boardsOf(fits, now).map((board) => (board.title === sensorsBoard() ? { ...board, first: 8 } : board));
  if (!query && !inside && !instead && !gathers && now === "buttons" && boards.length && (!home || !talks)) boards[boards.length - 1] = { ...boards.at(-1)!, note: <p className="we-hint">{!home && !talks ? t("Mit Home Assistant oder Discord kommen hier mehr Knöpfe dazu. Beides ist freiwillig.") : home ? t("Mit Discord kommen hier mehr Knöpfe dazu. Das ist freiwillig.") : t("Mit Home Assistant kommen hier mehr Knöpfe dazu. Das ist freiwillig.")}{" "}
    <button type="button" className="we-link" onClick={() => openSettingsTab("integrations")}>{t("Einrichten")}</button></p> };
  const visible = boards.flatMap((board) => board.things.slice(0, board.first ?? board.things.length)), { ctx } = useBlockData({ layout: "row", blocks: visible.flatMap((thing) => { const made = thing.make(); return made.source ? [{ ...made, id: thing.id, type: "value" as const }] : []; }) });
  const lineOf = (thing: Thing) => {
    const made = thing.make();
    if (made.type === "button" || made.type === "text" || made.type === "image") return thing.line;
    if (made.source?.kind === "formula") return undefined;
    const reading = readSource(made.source, ctx), text = reading.text === null && reading.value === null ? t("kein Wert") : made.type === "toggle" ? (reading.value === 1 ? t("An") : t("Aus")) : withUnit(formatReading(made, reading), reading.value !== null && !reading.textual ? made.unit : undefined);
    return thing.line ? `${text} · ${thing.line}` : text;
  };
  const url = things.find((thing) => thing.asks === "url");
  const folders = groups.length && !inside && !query ? [foldersBoard(groups)] : [];
  return <Shelf<ShelfThing> {...shelf} areas={offered} area={now} query={query} boards={asking ? [] : [...folders, ...boards]} lineOf={(thing) => (folderOf(thing.id) ? undefined : lineOf(thing as Thing))} instead={inside && !gathers ? { title: inside.name, onBack: () => onFolder(null) } : gathers ? { title: t("Mehreres nacheinander"), onBack: () => (inside ? onFolder(null) : gathers()) } : instead} adds={!instead}
    onTake={(id) => { const opens = folderOf(id); if (opens) onFolder(opens); else shelf.onTake(id); }} onLift={(event, id, tile) => { if (!folderOf(id)) shelf.onLift(event, id, tile); }} placeholder={acts ? t("Was soll der Knopf tun?") : t("Was willst du sehen?")}
    before={asking ? <AskFor ask={asking.asks === "image" ? undefined : asking.asks} onAnswer={onAnswer} onBack={onNoAnswer} /> : inside?.id === "apps" ? <Programs state={programs} onAgain={onAgain} /> : now === "templates" && templates}
    nothing={<><p>{t("Versuch ein anderes Wort, oder nimm eins davon:")}</p><div className="we-starts">{!instead || !acts ? <button type="button" className="we-quiet" onClick={() => { shelf.onQuery(""); shelf.onArea("pc"); }}>{t("Alle Messwerte zeigen")}</button> : null}
      {url && (!instead || acts) && <button type="button" className="we-quiet" onClick={() => { shelf.onQuery(""); shelf.onTake(url.id); }}>{t("Webseite öffnen")}</button>}</div></>} />;
}
